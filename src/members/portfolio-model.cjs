const {videoSource}=require('../published-editor/video-model.cjs');

const MAX_PHOTOS=8;
const PHOTO_BYTES=600*1024;
const DOCUMENT_BYTES=2*1024*1024;
const MAX_VIDEOS=20;
const categories=['영화','드라마/시리즈','연극/뮤지컬','광고','음악','행사','기타'];
const fields={name:60,gender:30,birthYear:4,height:5,weight:5,region:60,agency:80,nationality:60,languages:120,skills:200,bio:3000,education:1000,social:2048};

function httpsLink(value){
  if(typeof value!=='string'||value.length>2048||/[\s\\]/.test(value)||!/^https:\/\//i.test(value))return false;
  try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password;}catch{return false;}
}

function portfolioVideo(value){
  if(!httpsLink(value))return null;
  const url=new URL(value);
  if(['instagram.com','www.instagram.com','m.instagram.com'].includes(url.hostname)){
    const match=url.pathname.match(/^\/(reel|p|tv)\/([A-Za-z0-9_-]{1,64})\/?$/);
    if(url.port||!match)return null;
    return {kind:'instagram',src:'https://www.instagram.com/'+match[1]+'/'+match[2]+'/'};
  }
  return videoSource(value);
}

function portfolioData(value){
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const result={};
  for(const [key,max] of Object.entries(fields)){
    if(typeof value[key]!=='string'||value[key].length>max)return null;
    result[key]=value[key].trim();
  }
  const year=s=>/^(19|20)\d{2}$/.test(s);
  const measure=s=>/^\d{1,3}(\.\d)?$/.test(s)&&Number(s)>0;
  if(!result.name||(result.birthYear&&!year(result.birthYear))||
    (result.height&&!measure(result.height))||(result.weight&&!measure(result.weight))||
    (result.social&&!httpsLink(result.social)))return null;
  if(!Array.isArray(value.credits)||value.credits.length>30||!Array.isArray(value.videos)||value.videos.length>MAX_VIDEOS)return null;
  if(!validSlot(value.coverSlot))return null;
  result.coverSlot=value.coverSlot;
  result.credits=[];
  for(const credit of value.credits){
    if(!credit||!categories.includes(credit.category))return null;
    const row={category:credit.category};
    for(const [key,max] of Object.entries({title:120,role:100,period:40,description:500})){
      if(typeof credit[key]!=='string'||credit[key].length>max)return null;
      row[key]=credit[key].trim();
    }
    if(!row.title)return null;
    result.credits.push(row);
  }
  result.videos=[];
  const instagramPosts=new Set();
  for(const video of value.videos){
    if(!video||typeof video.title!=='string'||!video.title.trim()||video.title.length>100||
      !portfolioVideo(video.url))return null;
    const source=portfolioVideo(video.url);
    if(source.kind==='instagram'){
      const id=new URL(source.src).pathname.split('/')[2];
      if(instagramPosts.has(id))return null;
      instagramPosts.add(id);
    }
    result.videos.push({title:video.title.trim(),url:source.kind==='instagram'?source.src:video.url});
  }
  return result;
}

function emptyPortfolio(name=''){
  return {...Object.fromEntries(Object.keys(fields).map(key=>[key,''])),name,coverSlot:0,credits:[],videos:[]};
}

function validSlot(slot){return Number.isInteger(slot)&&slot>=0&&slot<=MAX_PHOTOS;}
module.exports={fields,categories,MAX_PHOTOS,MAX_VIDEOS,PHOTO_BYTES,DOCUMENT_BYTES,emptyPortfolio,portfolioData,portfolioVideo,validSlot};
