const {dateKey,stageEligible}=require('../messaging/reservation-stages.cjs');

const milestones=[
 ['1차 신청','1차 신청'],
 ['1차 문자','1차 문자 · 예약 링크 안내'],
 ['시간표 확정','시간표 확정'],
 ['2차 문자','2차 문자 · 일자 확정 안내'],
 ['3차 문자','3차 문자 · 하루 전 안내']
];

function rosterProgress(guest,slot,now=Date.now()){
 const held=Boolean(guest.intake_held);
 const firstSms=guest.invitation_status==='confirmed';
 const phoneReady=/^01[016789]\d{7,8}$/.test(guest.phone);
 const confirmed=guest.stage_confirmations||{};
 const stop=held?'보류':guest.revoked?'중지':!phoneReady?'번호 확인':'';
 const laterSms=stage=>{
  if(confirmed[stage])return '완료';
  if(stop)return stop;
  if(!slot)return '예약 전';
  if(!slot.enabled)return '중지';
  if(stageEligible(stage,slot,now))return '대기';
  if(stage==='reminder'&&dateKey(slot.starts_at)>dateKey(now+86400000))return '예정';
  return '미발송';
 };
 return [
  held?'보류':'완료',
  firstSms?'완료':stop||(slot?'미발송':'대기'),
  slot?'완료':'미확정',
  laterSms('confirmed'),
  laterSms('reminder')
 ];
}

module.exports={milestones,rosterProgress};
