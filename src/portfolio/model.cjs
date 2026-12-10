const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const {videoSource,validVideo}=require('../published-editor/video-model.cjs');
const {safeLink}=require('../published-editor/notice-schedule.cjs');
const keys=(obj,names)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(key=>names.includes(key));
const text=(value,max)=>typeof value==='string'&&value.length<=max;
const image=value=>text(value,2048)&&(!value||safeLink(value));
const date=value=>value===''||typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
function validPortfolio(data){
 if(!keys(data,['profiles','works'])||!Array.isArray(data.profiles)||!Array.isArray(data.works)||data.profiles.length>100||data.works.length>200)return false;
 const ids=new Set();
 for(const p of data.profiles){if(!keys(p,['id','name','bio','photo','visible','consent'])||!UUID.test(p.id||'')||ids.has(p.id)||!text(p.name,80)||!text(p.bio,4000)||!image(p.photo)||typeof p.visible!=='boolean'||typeof p.consent!=='boolean'||p.visible&&(!p.name.trim()||!p.consent))return false;ids.add(p.id);}
 const works=new Set();
 for(const w of data.works){if(!keys(w,['id','title','description','date','course','type','video','poster','photos','participants','visible','consent'])||!UUID.test(w.id||'')||works.has(w.id)||!text(w.title,150)||!text(w.description,6000)||!text(w.course,100)||!date(w.date)||!['individual','group'].includes(w.type)||!validVideo(w.video)||!image(w.poster)||!Array.isArray(w.photos)||w.photos.length>12||!w.photos.every(image)||!Array.isArray(w.participants)||w.participants.length>100||typeof w.visible!=='boolean'||typeof w.consent!=='boolean'||w.visible&&(!w.title.trim()||!w.consent||!w.participants.length)||w.type==='individual'&&w.participants.length>1)return false;
  const people=new Set();for(const p of w.participants){if(!keys(p,['profileId','role','notes'])||!ids.has(p.profileId)||people.has(p.profileId)||!text(p.role,100)||!text(p.notes,1000))return false;people.add(p.profileId);}works.add(w.id);
 }
 return JSON.stringify(data).length<=800000;
}
function publicPortfolio(data){const profiles=data.profiles.filter(p=>p.visible&&p.consent).map(({consent,...p})=>p),ids=new Set(profiles.map(p=>p.id));return {profiles,works:data.works.filter(w=>w.visible&&w.consent).map(({consent,...w})=>({...w,participants:w.participants.filter(p=>ids.has(p.profileId))}))};}
module.exports={validPortfolio,publicPortfolio,videoSource};
