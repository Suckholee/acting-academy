function buildSchedule({from,to,start='10:00',end='19:00',lunchStart='12:00',lunchEnd='13:00',capacity=5,interval=15}){
 const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
 const minutes=v=>/^\d{2}:\d{2}$/.test(v)&&Number(v.slice(0,2))<24&&Number(v.slice(3))<60?Number(v.slice(0,2))*60+Number(v.slice(3)):NaN;
 if(!date(from)||!date(to)||to<from||Date.parse(to)-Date.parse(from)>30*86400000)throw Error('날짜 범위는 1~31일로 입력해주세요.');
 const a=minutes(start),b=minutes(end),ls=minutes(lunchStart),le=minutes(lunchEnd);
 if(![15,20].includes(interval)||![a,b,ls,le].every(Number.isFinite)||a>=b||ls>=le||!Number.isInteger(capacity)||capacity<1||capacity>1000)throw Error('시간과 정원을 확인해주세요.');
 const result=[],stamp=(day,m)=>new Date(day+'T'+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')+':00+09:00').toISOString();
 for(let d=Date.parse(from+'T00:00:00Z');d<=Date.parse(to+'T00:00:00Z');d+=86400000){const day=new Date(d).toISOString().slice(0,10);for(let m=a;m+interval<=b;m+=interval){if(m<le&&m+interval>ls)continue;result.push({starts_at:stamp(day,m),ends_at:stamp(day,m+interval),capacity,enabled:true});}}
 if(!result.length||result.length>300)throw Error('1~300개의 시간대가 필요합니다.');return result;
}
module.exports={buildSchedule};
