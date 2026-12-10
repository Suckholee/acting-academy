function safeLink(value) {
 if(typeof value!=='string'||value.length>2048||/[\s\\]/.test(value))return false;
 if(!value)return true;
 try{const u=new URL(value,'https://academy.invalid');return !u.username&&!u.password&&(value.startsWith('/')&&!value.startsWith('//')||value.startsWith('https://')&&u.protocol==='https:');}catch{return false;}
}
const instant=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
function validSchedule(value){
 return value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>['start','end','placement','image','link'].includes(k))&&
 ['notice','banner','popup'].includes(value.placement)&&safeLink(value.link)&&typeof value.image==='string'&&value.image.length<=2048&&(!value.image||safeLink(value.image))&&
 (value.start===''||instant(value.start))&&(value.end===''||instant(value.end))&&(!value.start||!value.end||Date.parse(value.start)<Date.parse(value.end));
}
function noticeState(record,now=Date.now()){
 if(!record.visible)return '비공개';
 if(record.notice?.start&&Date.parse(record.notice.start)>now)return '예약';
 if(record.notice?.end&&Date.parse(record.notice.end)<=now)return '종료';
 return '게시 중';
}
const isPublished=(record,now=Date.now())=>noticeState(record,now)==='게시 중';
function nextNoticeChange(pages,now=Date.now()){
 const times=Object.entries(pages).filter(([key])=>key.startsWith('/collections/notices-')).flatMap(([,entries])=>entries.flatMap(entry=>{
  try{const record=JSON.parse(entry.value);return record.visible&&record.notice?[record.notice.start,record.notice.end].filter(Boolean).map(Date.parse):[];}catch{return [];}
 })).filter(time=>Number.isFinite(time)&&time>now);
 return times.length?new Date(Math.min(...times)).toISOString():null;
}
function fromKorea(value){if(!value)return '';if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return null;const time=Date.parse(value+':00+09:00');if(!Number.isFinite(time))return null;const iso=new Date(time).toISOString();return toKorea(iso)===value?iso:null;}
function toKorea(value){return value?new Date(Date.parse(value)+9*3600000).toISOString().slice(0,16):'';}
module.exports={safeLink,validSchedule,noticeState,isPublished,nextNoticeChange,fromKorea,toKorea};
