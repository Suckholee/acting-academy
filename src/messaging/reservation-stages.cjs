const stages=[
 {id:'invite',title:'예약 링크 안내',templateId:'reservation-invite',description:'아직 시간을 예약하지 않은 신청자에게 개인 링크를 안내합니다.'},
 {id:'confirmed',title:'일자 확정 안내',templateId:'reservation-confirmed',description:'예약한 일정이 시작되기 전인 신청자에게 확정 날짜와 시간을 안내합니다.'},
 {id:'reminder',title:'하루 전 안내',templateId:'reservation-reminder',description:'한국 시간으로 내일 오디션을 예약한 신청자만 대상으로 표시합니다.'},
 {id:'thanks',title:'오디션 후 감사',templateId:'reservation-thanks',description:'예약 시간이 종료된 신청자를 표시합니다. 실제 참석 여부를 확인한 뒤 선택해주세요.'}
];
const stageById=id=>stages.find(s=>s.id===id);
const dateKey=value=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
const clock=value=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value));
function scheduleValues(slot){return slot?{reservationDate:dateKey(slot.starts_at),reservationTime:clock(slot.starts_at)+'~'+clock(slot.ends_at),reservationDateTime:dateKey(slot.starts_at)+' '+clock(slot.starts_at)+'~'+clock(slot.ends_at)+' (한국 시간)'}:{};}
function stageEligible(stage,slot,now=Date.now()){
 if(stage==='invite')return !slot;
 if(!slot||!slot.enabled)return false;
 if(stage==='confirmed')return Date.parse(slot.starts_at)>now;
 if(stage==='reminder')return dateKey(slot.starts_at)===dateKey(now+86400000);
 if(stage==='thanks')return Date.parse(slot.ends_at)<=now;
 return false;
}
module.exports={stages,stageById,dateKey,scheduleValues,stageEligible};
