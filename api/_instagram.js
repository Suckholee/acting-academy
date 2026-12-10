const store=require('./_cms-store');
const ACCOUNT='kactstar',TTL=5*60*1000,REFRESH_AFTER=7*86400000;
const FIELDS='id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children.limit(100){id,media_type,media_url,thumbnail_url}';
function repository(db=store){return {
 async get(){return (await db.request('/rest/v1/academy_instagram_sync?account=eq.kactstar&select=*'))?.[0]||null;},
 async save(row){return db.request('/rest/v1/academy_instagram_sync?on_conflict=account',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:JSON.stringify({account:ACCOUNT,...row})});},
 async patch(row){return db.request('/rest/v1/academy_instagram_sync?account=eq.kactstar',{method:'PATCH',body:JSON.stringify(row)});},
 async claim(force=false){return db.request('/rest/v1/rpc/claim_instagram_sync',{method:'POST',body:JSON.stringify({p_force:force})});}
};}
function imageURL(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&['cdninstagram.com','fbcdn.net'].some(host=>u.hostname===host||u.hostname.endsWith('.'+host))?u.href:null;}catch{return null;}
}
function permalink(value){try{const u=new URL(value);return u.protocol==='https:'&&['www.instagram.com','instagram.com'].includes(u.hostname)&&!u.username&&!u.password&&/^\/(?:kactstar\/)?(?:p|reel|tv)\/[\w-]+\/?$/.test(u.pathname)?u.origin+u.pathname:null;}catch{return null;}}
function normalize(row){
 const link=permalink(row.permalink);
 if(!/^\d+$/.test(String(row.id))||!link||!Number.isFinite(Date.parse(row.timestamp)))throw Error('invalid_media');
 const children=row.media_type==='CAROUSEL_ALBUM'?row.children?.data:[row];
 if(!Array.isArray(children)||!children.length||row.children?.paging?.next)throw Error('incomplete_media');
 const media=children.map(child=>{const url=imageURL(child.media_url);if(!url||!['IMAGE','VIDEO'].includes(child.media_type))throw Error('invalid_media');return {type:child.media_type,url,poster:imageURL(child.thumbnail_url)};});
 return {id:String(row.id),caption:typeof row.caption==='string'?row.caption:'',permalink:link,timestamp:row.timestamp,mediaType:row.media_type,media};
}
function client({fetcher=fetch}={}){
 async function request(path,token,params={}){
  const url=new URL(path,'https://graph.instagram.com');
  for(const[k,v]of Object.entries(params))url.searchParams.set(k,v);
  const response=await fetcher(url.href,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('instagram_request_failed');
  const data=await response.json();if(data.error)throw Error('instagram_request_failed');return data;
 }
 return {
  async identity(token){const row=await request('/me',token,{fields:'user_id,username'});if(row.username!==ACCOUNT||!/^\d+$/.test(String(row.user_id||row.id)))throw Error('wrong_instagram_account');return {id:String(row.user_id||row.id),username:row.username};},
  async media(userId,token){
   if(!/^\d+$/.test(userId))throw Error('invalid_account');
   const posts=[];let after;
   for(let page=0;page<10;page++){
    const data=await request('/'+userId+'/media',token,{fields:FIELDS,limit:'100',...(after?{after}:{})});
    if(!Array.isArray(data.data))throw Error('invalid_media');
    posts.push(...data.data.map(normalize));
    if(!data.paging?.next)return [...new Map(posts.map(post=>[post.id,post])).values()].sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp));
    after=data.paging.cursors?.after;if(!after)throw Error('incomplete_media');
   }
   throw Error('media_limit_reached');
  },
  async refresh(token){
   // The refresh endpoint requires the token as a parameter. Never log this URL.
   const url=new URL('https://graph.instagram.com/refresh_access_token');url.searchParams.set('grant_type','ig_refresh_token');url.searchParams.set('access_token',token);
   const response=await fetcher(url.href,{signal:AbortSignal.timeout(12000)});
   if(!response.ok)throw Error('token_refresh_failed');const data=await response.json();
   if(typeof data.access_token!=='string'||!Number.isFinite(data.expires_in)||data.expires_in<=0)throw Error('token_refresh_failed');
   return {token:data.access_token,expiresIn:data.expires_in};
  }
 };
}
function createService({repo=repository(),graph=client(),now=()=>Date.now()}={}){
 function publicResult(row,stale=false){return {account:ACCOUNT,profile:'https://www.instagram.com/kactstar/',posts:row.posts||[],syncedAt:row.synced_at,stale};}
 async function sync(force=false){
  let row=await repo.get();if(!row)throw Error('instagram_not_connected');
  if(!force&&row.synced_at&&now()-Date.parse(row.synced_at)<TTL)return publicResult(row);
  if(!await repo.claim(force)){if(row.synced_at)return publicResult(row,true);throw Error('sync_in_progress');}
  try{
   const identity=await graph.identity(row.access_token);if(identity.id!==row.user_id||identity.username!==ACCOUNT)throw Error('wrong_instagram_account');
   if(now()-Date.parse(row.refreshed_at)>REFRESH_AFTER){
    const fresh=await graph.refresh(row.access_token);
    const changes={access_token:fresh.token,refreshed_at:new Date(now()).toISOString(),token_expires_at:new Date(now()+fresh.expiresIn*1000).toISOString()};
    await repo.patch(changes);row={...row,...changes};
   }
   const posts=await graph.media(row.user_id,row.access_token);
   const update={posts,synced_at:new Date(now()).toISOString(),lease_until:null,last_error:null};
   await repo.patch(update);return publicResult({...row,...update});
  }catch{
   await repo.patch({lease_until:new Date(now()+TTL).toISOString(),last_error:'sync_failed'}).catch(()=>{});
   if(row.synced_at)return publicResult(row,true);
   throw Error('instagram_sync_failed');
  }
 }
 async function connect(token){
  if(typeof token!=='string'||token.length<30||token.length>4096||/\s/.test(token))throw Error('invalid_token');
  const identity=await graph.identity(token);
  if(identity.username!==ACCOUNT)throw Error('wrong_instagram_account');
  const posts=await graph.media(identity.id,token),at=new Date(now()).toISOString();
  await repo.save({user_id:identity.id,access_token:token,refreshed_at:at,token_expires_at:null,posts,synced_at:at,lease_until:null,last_error:null});
  return {account:ACCOUNT,postCount:posts.length,syncedAt:at};
 }
 async function status(){const row=await repo.get();return row?{connected:true,account:ACCOUNT,postCount:row.posts?.length||0,syncedAt:row.synced_at,refreshedAt:row.refreshed_at,expiresAt:row.token_expires_at,lastError:row.last_error}:{connected:false,account:ACCOUNT};}
 return {sync,connect,status};
}
module.exports={ACCOUNT,TTL,normalize,imageURL,permalink,repository,client,createService};
