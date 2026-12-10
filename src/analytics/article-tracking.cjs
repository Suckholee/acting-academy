const {ARTICLE_PATH}=require('./article-model.cjs');

function createArticleClock({send,now=()=>performance.now()}){
 let last=now(),active=false,total=0,remainder=0,opened=false;
 const sent=new Set();
 const emit=name=>{try{send(name);}catch{}};
 const once=name=>{if(!sent.has(name)){sent.add(name);emit(name);}};
 function flush(final=false){for(const seconds of final?[10,5,1]:[10])while(remainder>=seconds*1000){emit('article_time_'+seconds+'s');remainder-=seconds*1000;}}
 return {
  sample(eligible,depth=0){
   const at=now(),delta=at-last;
   // A suspended tab or a sleeping device must not create reading time.
   if(active&&delta>=0&&delta<=2000){total+=delta;remainder+=delta;flush();}
   if(active&&!eligible)flush(true);
   last=at;active=eligible;
   if(eligible){opened=true;once('article_open');for(const level of [25,50,75,100])if(depth>=level)once('article_depth_'+level);}
   if(opened)for(const seconds of [30,60])if(total>=seconds*1000)once('article_read_'+seconds+'s');
  },
  consult(){if(opened)once('article_consult');},
  stop(){this.sample(false);flush(true);},
 };
}

function startArticleTracking(send,{doc=document,win=window,now=()=>performance.now()}={}){
 if(!ARTICLE_PATH.test(new URL(win.location.href).pathname)||typeof doc.querySelector!=='function'||typeof win.addEventListener!=='function')return null;
 const body=doc.querySelector('[data-article-reading]');if(!body)return null;
 const clock=createArticleClock({send,now});let lastActivity=now();
 function tick(){
  const rect=body.getBoundingClientRect();
  const visible=rect.width>0&&rect.bottom>0&&rect.top<win.innerHeight;
  const blocked=Array.from(doc.querySelectorAll('dialog[open],[aria-modal="true"]')).some(n=>!n.hidden&&n.getClientRects().length);
  const active=!doc.hidden&&!blocked&&visible&&now()-lastActivity<60000;
  const depth=rect.height>0?Math.max(0,Math.min(100,(win.innerHeight-rect.top)/rect.height*100)):0;
  clock.sample(active,depth);
 }
 const activity=()=>{lastActivity=now();};
 const visibility=()=>{if(doc.hidden)clock.stop();else{activity();tick();}};
 const stop=()=>clock.stop();
 const resume=()=>{activity();tick();};
 const click=event=>{if(doc.hidden)return;const a=event.target?.closest?.('a');if(!a)return;try{const u=new URL(a.href,win.location.href);if(u.origin===new URL(win.location.href).origin&&u.pathname==='/apply'){clock.consult();clock.stop();}}catch{}};
 const events=['pointerdown','keydown','touchstart','wheel','scroll'];
 for(const event of events)win.addEventListener(event,activity,{passive:true});
 doc.addEventListener('visibilitychange',visibility);doc.addEventListener('click',click);
 win.addEventListener('pagehide',stop);win.addEventListener('pageshow',resume);
 tick();const timer=win.setInterval(tick,1000);
 return()=>{clock.stop();win.clearInterval(timer);for(const event of events)win.removeEventListener(event,activity);doc.removeEventListener('visibilitychange',visibility);doc.removeEventListener('click',click);win.removeEventListener('pagehide',stop);win.removeEventListener('pageshow',resume);};
}
module.exports={createArticleClock,startArticleTracking};
