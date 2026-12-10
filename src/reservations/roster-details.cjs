function gender(value){return ({남:'남성',남자:'남성',남성:'남성',여:'여성',여자:'여성',여성:'여성',기타:'기타'})[String(value??'').trim()]||null;}
function consent(value){
 if(typeof value==='boolean')return value;
 const text=String(value??'').trim();
 if(['동의','동의함','예','네','O','o','Y','y','true','TRUE'].includes(text))return true;
 if(['미동의','동의 안함','비동의','아니오','아니요','X','x','N','n','false','FALSE'].includes(text))return false;
 return null;
}
function evidence(row){
 const sources=Array.isArray(row.sources)?row.sources.filter(s=>typeof s==='string'):[];
 const item={source:sources.join(' / ').slice(0,2000)||'외부 명단',gender:gender(row.gender),privacyConsent:consent(row.privacyConsent),consultationConsent:consent(row.consultationConsent)};
 const existing=Array.isArray(row.roster_evidence)?row.roster_evidence:[];
 return dedupe([...existing,...(item.gender!==null||item.privacyConsent!==null||item.consultationConsent!==null?[item]:[])]);
}
function dedupe(items){
 const values=items.map(item=>({source:typeof item?.source==='string'?item.source.slice(0,2000):'외부 명단',gender:gender(item?.gender),privacyConsent:consent(item?.privacyConsent),consultationConsent:consent(item?.consultationConsent)}));
 return [...new Map(values.map(v=>[JSON.stringify(v),v])).values()];
}
function resolve(items,key,explicit){
 // A live website response includes a current choice, including an explicit refusal.
 if(explicit!==undefined&&explicit!==null)return explicit;
 const values=[...new Set(items.map(e=>e[key]).filter(v=>v!==null&&v!==undefined))];
 return values.length===1?values[0]:values.length>1?'conflict':null;
}
function rosterDetails(guest){
 const items=dedupe(guest.roster_evidence||[]),a=guest.application;
 const explicitConsent=key=>a?.source==='gmail'&&a.privacy_consent!==true?null:typeof a?.[key]==='boolean'?a[key]:null;
 return {gender:resolve(items,'gender',gender(a?.gender)),privacy_consent:resolve(items,'privacyConsent',explicitConsent('privacy_consent')),consultation_consent:resolve(items,'consultationConsent',explicitConsent('consultation_consent'))};
}
const consentLabel=value=>value===true?'동의':value===false?'미동의':value==='conflict'?'확인 필요':'미확인';
const genderLabel=value=>['남성','여성','기타'].includes(value)?value:value==='conflict'?'확인 필요':'미확인';
function sourceLabel(guest){
 const sources=guest.sources||[],labels=new Set();
 for(const source of sources){if(/castik|캐스틱/i.test(source))labels.add('캐스틱');if(/홈페이지|website/i.test(source)&&!((guest.application_source??guest.applied_at_source)==='gmail'&&source==='홈페이지 · '+guest.application_id))labels.add('홈페이지');if(/gmail|mail\.google|메일|email/i.test(source))labels.add('Gmail·이메일');if(/필름메이커스|filmmakers/i.test(source))labels.add('필름메이커스');}
 if(guest.source==='casting'&&!labels.size)labels.add('공고 지원');
 if(guest.applied_at_source==='gmail')labels.add('Gmail·이메일');
 if(guest.source==='email')labels.add('Gmail·이메일');
 if(guest.source==='consultation')labels.add('홈페이지 상담');
 return [...labels].join(' / ')||'직접 등록';
}
module.exports={gender,consent,evidence,dedupe,rosterDetails,consentLabel,genderLabel,sourceLabel};
