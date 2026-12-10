const SERVICES={ 'chatgpt.com':'chatgpt', 'gemini.google.com':'gemini' };
function aiEntrySource(href,referrer=''){
 try{
  const url=new URL(href),tag=SERVICES[url.searchParams.get('utm_source')?.toLowerCase()];
  let host='';try{host=new URL(referrer).hostname.toLowerCase();}catch{}
  const match=domain=>host===domain||host.endsWith('.'+domain);
  const source=match('chatgpt.com')||match('chat.openai.com')?'chatgpt':match('gemini.google.com')?'gemini':null;
  // A referrer already appears in the standard traffic report. Count only
  // additional tag-only arrivals here, without storing arbitrary tag values.
  return source?null:tag||null;
 }catch{return null;}
}
function trackAIEntry(track,href,referrer){const source=aiEntrySource(href,referrer);if(source)track('ai_tag_entry',{source});}
module.exports={aiEntrySource,trackAIEntry};
