const {languages}=require('../i18n/locale.cjs');
const {novemberEvent,decemberEvent,januaryEvent}=require('../events/schedule.cjs');

function publicPaths(path){
 return ['',...languages.map(language=>'/'+language)].flatMap(prefix=>{
  const url=prefix+path;
  return [url,url+'.html',url+'/'];
 });
}

// First production deployments of dwell collection, confirmed from deployment history.
const FORM_PAGES=[
 {id:'application',sectionId:'application',label:'수강 상담',paths:publicPaths('/apply'),enabledAt:'2026-10-29T06:26:06.165Z'},
 {id:'event_application',sectionId:'event_application',label:'11/7 무료 특강',paths:publicPaths('/events/'+novemberEvent.id),enabledAt:'2026-10-29T06:31:58.006Z',event:novemberEvent},
 {id:'december_event_application',sectionId:'event_application',label:'12/11·12 무료 특강',paths:publicPaths('/events/'+decemberEvent.id),event:decemberEvent},
 {id:'january_event_application',sectionId:'event_application',label:'1/11·12 무료 특강',paths:publicPaths('/events/'+januaryEvent.id),event:januaryEvent},
];
const COLLECTION_ENABLED_AT='2026-10-29T06:06:55.354Z';
module.exports={FORM_PAGES,COLLECTION_ENABLED_AT};
