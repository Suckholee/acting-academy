const {createSign}=require('node:crypto');
const {ARTICLE_PATH}=require('../src/analytics/article-model.cjs');
const SITE='https://www.kactstar.com/';
function createSearchReader({fetcher=fetch,now=()=>new Date(),credentials=()=>process.env.GSC_SERVICE_ACCOUNT_JSON,site=()=>process.env.GSC_SITE_URL||SITE}={}){
 let cachedToken=null;
 async function accessToken(){
  if(cachedToken&&cachedToken.until>now().getTime()+60000)return cachedToken.value;
  const account=JSON.parse(credentials());
  if(typeof account.client_email!=='string'||typeof account.private_key!=='string')throw Error('invalid_credentials');
  const iat=Math.floor(now().getTime()/1000),encode=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
  const unsigned=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss:account.client_email,scope:'https://www.googleapis.com/auth/webmasters.readonly',aud:'https://oauth2.googleapis.com/token',iat,exp:iat+3600});
  const assertion=unsigned+'.'+createSign('RSA-SHA256').update(unsigned).sign(account.private_key,'base64url');
  const response=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('token_failed');const data=await response.json();
  if(!data.access_token||!Number.isFinite(data.expires_in))throw Error('token_failed');
  cachedToken={value:data.access_token,until:now().getTime()+data.expires_in*1000};return cachedToken.value;
 }
 async function query(from,through,path){
  const property=site();if(![SITE,'sc-domain:kactstar.com','https://kactstar.com/'].includes(property))throw Error('invalid_property');
  const body={startDate:from,endDate:through,type:'web',dataState:'all',dimensions:path?['query']:['page'],rowLimit:path?20:25000,dimensionFilterGroups:[{filters:[{dimension:'page',operator:'includingRegex',expression:path?'^https://(www\\.)?kactstar\\.com'+path+'$':'^https://(www\\.)?kactstar\\.com/journal/[a-f0-9-]+$'}]}]};
  const response=await fetcher('https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(property)+'/searchAnalytics/query',{method:'POST',headers:{Authorization:'Bearer '+await accessToken(),'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  if(!response.ok){const error=Error('search_failed');error.status=response.status;throw error;}
  const data=await response.json();if(data.rows!==undefined&&!Array.isArray(data.rows))throw Error('invalid_search');
  const rows=[];
  for(const row of data.rows||[]){
   if(!Array.isArray(row.keys)||row.keys.length!==1||typeof row.keys[0]!=='string'||!['clicks','impressions','ctr','position'].every(key=>Number.isFinite(row[key])&&row[key]>=0))throw Error('invalid_search');
   if(!Number.isSafeInteger(row.clicks)||!Number.isSafeInteger(row.impressions)||row.ctr>1)throw Error('invalid_search');
   if(path){rows.push({query:row.keys[0].slice(0,500),clicks:row.clicks,impressions:row.impressions,ctr:row.ctr,position:row.position});continue;}
   const url=new URL(row.keys[0]);if(!['www.kactstar.com','kactstar.com'].includes(url.hostname)||!ARTICLE_PATH.test(url.pathname))continue;
   rows.push({path:url.pathname,clicks:row.clicks,impressions:row.impressions,ctr:row.ctr,position:row.position});
  }
  return {status:'connected',from,through,timezone:'America/Los_Angeles',rows,truncated:rows.length===body.rowLimit,incompleteFrom:data.metadata?.first_incomplete_date||null,updatedAt:now().toISOString()};
 }
 return async(from,through,path)=>{
  if(!credentials())return {status:'not_connected',rows:[],message:'Google 검색 통계 자동 연결을 준비하고 있습니다. Search Console 읽기 권한을 연결하면 실제 노출·클릭·검색어가 표시됩니다.'};
  try{return await query(from,through,path);}catch(error){return {status:error.status===403?'permission_required':'unavailable',rows:[],message:error.status===403?'Google 검색 통계를 읽을 권한이 아직 연결되지 않았습니다.':'Google 검색 통계를 불러오지 못했습니다. 방문·읽기 통계는 별도로 확인할 수 있습니다.'};}
 };
}
module.exports={createSearchReader};
