const {evidence,dedupe}=require('./roster-details.cjs');
function phone(value){
 let v=String(value??'').trim().replace(/[\s().-]/g,'');
 if(/^\+82/.test(v))v='0'+v.slice(3).replace(/^0/,'');
 else if(/^82(?:10|11|16|17|18|19)/.test(v))v='0'+v.slice(2);
 if(/^1[016789]\d{7,8}$/.test(v))v='0'+v;
 return /^01[016789]\d{7,8}$/.test(v)?v:'';
}
const nameKey=value=>String(value||'').normalize('NFKC').replace(/\s/g,'').toLowerCase();
function normalizeRow(row,index){
 const name=String(row.name||'').normalize('NFC').trim(),email=String(row.email||'').trim().toLowerCase();
 const refs=Array.isArray(row.sources)?row.sources:[];
 return {roster_evidence:evidence(row),name,phone:phone(row.phone),email,application_id:row.application_id||null,sources:refs.map(s=>String(s).trim()).filter(Boolean),row:index+1,
  issue:!name||name.length>80?'이름 확인 필요':!phone(row.phone)?'휴대전화 확인 필요':email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?'이메일 확인 필요':email.length>254?'이메일 확인 필요':''};
}
// Group before inserting: a conflicting name must not claim the same phone first.
function planImport(input,existing=[]){
 const rows=input.map(normalizeRow),review=[],ready=[],groups=new Map(),emailPhones=new Map();
 for(const r of rows){if(r.email){const set=emailPhones.get(r.email)||new Set();if(r.phone)set.add(r.phone);emailPhones.set(r.email,set);}if(!r.phone){review.push(r);continue;}const group=groups.get(r.phone)||[];group.push(r);groups.set(r.phone,group);}
 for(const g of existing){if(g.email){const email=g.email.toLowerCase(),set=emailPhones.get(email)||new Set();set.add(phone(g.phone)||g.phone);emailPhones.set(email,set);}}
 let duplicates=0,alreadyRegistered=0;
 for(const [number,group] of groups){
  const matches=existing.filter(g=>phone(g.phone)===number),names=new Set([...group,...matches].map(r=>nameKey(r.name)));
  const issue=names.size>1?'같은 휴대전화에 서로 다른 이름':(group.find(r=>r.issue)?.issue||(group.some(r=>r.email&&emailPhones.get(r.email)?.size>1)?'같은 이메일에 서로 다른 휴대전화':''));
  if(issue){review.push(...group.map(r=>({...r,issue})));continue;}
  const primary=group.find(r=>r.application_id)||group[0],sources=[...new Set(group.flatMap(r=>r.sources))];
  ready.push({...primary,roster_evidence:dedupe(group.flatMap(r=>r.roster_evidence)),sources,email:primary.email||group.find(r=>r.email)?.email||'',existing_id:matches[0]?.id||null});duplicates+=group.length-1;if(matches.length)alreadyRegistered++;
 }
 return {inputCount:rows.length,ready,review,duplicates,alreadyRegistered};
}
function parseTable(text){
 const delimiter=text.split('\n')[0].includes('\t')?'\t':',';let rows=[],row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(c===delimiter&&!quoted){row.push(cell);cell='';}else if(c==='\n'&&!quoted){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell='';}else cell+=c;}
 if(quoted)throw Error('닫히지 않은 따옴표가 있습니다.');if(cell||row.length){row.push(cell.replace(/\r$/,''));rows.push(row);}rows=rows.filter(r=>r.some(v=>v.trim()));
 const headers=(rows.shift()||[]).map(v=>v.replace(/^\uFEFF/,'').trim()),find=names=>headers.findIndex(h=>names.includes(h));
 const ni=find(['이름','성명','name']),pi=find(['전화번호','휴대전화','휴대폰','연락처','phone']),ei=find(['이메일','email']),si=find(['출처','유입경로','sources']);
 const gi=find(['성별','gender']),pci=find(['개인정보 수집 이용 동의','개인정보 수집·이용 동의','개인정보 동의','privacyConsent']),cci=find(['상담동의','상담 동의','학원 상담 동의','학원상담 신청','consultationConsent']);
 if(ni<0||pi<0)throw Error('첫 줄에 이름과 전화번호 열이 필요합니다.');
 return rows.map((r,i)=>({gender:gi<0?null:r[gi],privacyConsent:pci<0?null:r[pci],consultationConsent:cci<0?null:r[cci],name:r[ni]||'',phone:r[pi]||'',email:ei<0?'':r[ei]||'',sources:[si<0?'명단 붙여넣기':r[si]||'명단 붙여넣기'].map(s=>s+' · 행 '+(i+2))}));
}
function rosterAge({birth_date,birth_year},currentYear){
 const birthYear=birth_date?.slice(0,4)||birth_year;
 if(!/^\d{4}$/.test(birthYear||''))return '';
 const age=currentYear-Number(birthYear);
 return age>=0?age+'세':'';
}
module.exports={phone,nameKey,normalizeRow,planImport,parseTable,rosterAge};
