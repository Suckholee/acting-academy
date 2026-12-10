// Accept video URLs only; never embed arbitrary applicant-supplied hosts.
function youtubeEmbedUrl(value){
 try{
  const url=new URL(value);
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return null;
  const host=url.hostname.toLowerCase(),parts=url.pathname.split('/').filter(Boolean);
  let id;
  if(host==='youtu.be')id=parts.length===1?parts[0]:null;
  else if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','www.youtube-nocookie.com','youtube-nocookie.com'].includes(host)){
   if(url.pathname==='/watch')id=url.searchParams.get('v');
   else if(['embed','shorts','live'].includes(parts[0])&&parts.length===2)id=parts[1];
  }
  if(!/^[A-Za-z0-9_-]{11}$/.test(id||''))return null;
  return 'https://www.youtube-nocookie.com/embed/'+id+'?playsinline=1&rel=0';
 }catch{return null;}
}
module.exports={youtubeEmbedUrl};
