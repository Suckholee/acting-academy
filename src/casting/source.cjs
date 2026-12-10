const {SOURCES, browserSource}=require('../analytics/attribution.cjs');
const {PLATFORMS}=require('../analytics/source-model.cjs');

const channels=[...PLATFORMS.filter(platform=>platform.key!=='internal'),{key:'filmmakers',name:'필름메이커스'}];
const labels=new Map(channels.map(({key,name})=>[key,name]));
labels.set('direct','직접 방문·출처 없음');
labels.set('other','기타 외부 경로');
labels.set('unknown','출처 확인 불가');

function normalizeCastingSource(value){
 return SOURCES.includes(value)||value==='filmmakers'?value:'unknown';
}

function castingSourceLabel(value){
 if(value==='gmail')return 'Gmail 신청';
 return value===undefined?'기존 접수 · 미수집':labels.get(normalizeCastingSource(value));
}

function getCastingSource(){
 const params=new URLSearchParams(location.search);
 const hint=(params.get('utm_source')||params.get('source')||'').trim().toLowerCase();
 const tagged=labels.has(hint)&&channels.some(({key})=>key===hint);
 if(tagged)return hint;
 try{
  const host=new URL(document.referrer).hostname.toLowerCase();
  if(host==='filmmakers.co.kr'||host.endsWith('.filmmakers.co.kr'))return 'filmmakers';
 }catch{/* Browsers may omit the referrer. */}
 return browserSource();
}

module.exports={channels,normalizeCastingSource,castingSourceLabel,getCastingSource};
