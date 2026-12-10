const templates = [
 {id:'casting-receipt',source:'casting',title:'접수 확인',description:'지원서가 잘 접수되었음을 안내해요.',text:'[김정태 배우아카데미]\n{이름}님, {공고명} 지원서가 접수되었습니다. 검토 후 오디션 일정을 별도로 안내드리겠습니다. 감사합니다.'},
 {id:'casting-schedule',source:'casting',title:'오디션 일정 안내',description:'확정한 날짜·시간·장소를 알려주세요.',text:'[김정태 배우아카데미]\n{이름}님, {공고명} 오디션 안내드립니다.\n일시: [날짜와 시간 입력]\n장소: {장소}\n참석 가능 여부를 이 번호로 회신해주세요.'},
 {id:'casting-material',source:'casting',title:'추가 자료 요청',description:'필요한 프로필이나 영상을 요청해요.',text:'[김정태 배우아카데미]\n{이름}님, {공고명} 지원 자료 확인 중 추가 자료가 필요하여 연락드립니다.\n요청 자료: [자료 입력]\n제출 방법·기한: [제출 방법과 기한 입력]\n궁금한 점은 이 번호로 문의해주세요.'},
 {id:'consultation-receipt',source:'consultation',title:'상담 접수 안내',description:'상담 신청 확인과 다음 절차를 안내해요.',text:'[김정태 배우아카데미]\n{이름}님, 상담 신청이 접수되었습니다. 희망하신 {과정}에 대해 담당자가 순차적으로 연락드리겠습니다. 통화 가능한 시간을 회신해주시면 참고하겠습니다.'},
 {id:'consultation-call',source:'consultation',title:'부재중 · 재연락',description:'통화가 닿지 않은 신청자에게 보내요.',text:'[김정태 배우아카데미]\n{이름}님, 신청하신 상담 안내를 위해 연락드렸으나 연결되지 않아 문자를 남깁니다. 편하신 통화 시간을 이 번호로 회신해주세요. 감사합니다.'},
 {id:'consultation-visit',source:'consultation',title:'방문 상담 안내',description:'저장된 상담 예약 시간을 불러와요.',text:'[김정태 배우아카데미]\n{이름}님, 방문 상담 안내드립니다.\n예약 일시: {상담일시}\n장소: [상담 장소 입력]\n일정 변경이 필요하시면 이 번호로 미리 알려주세요.'},
 {id:'reservation-invite',source:'reservation',title:'개인 예약 링크 안내',description:'프로젝트별 개인 예약 링크를 안내해요.',text:'[김정태 배우아카데미]\n{이름}님, {공고명} 오디션 시간을 예약해주세요.\n{예약안내}\n시간대별 선착순으로 마감됩니다.\n{예약링크}\n본인 전용 링크입니다. 다른 분께 전달하지 말아주세요.'},
 {id:'reservation-confirmed',source:'reservation',title:'일자 확정 안내',description:'신청자별 확정 일시와 개인 링크를 안내해요.',text:'[김정태 배우아카데미]\n{이름}님, {공고명} 오디션 시간 예약이 완료되었습니다.\n일시: {예약일시}\n장소: {장소}\n예약 확인·변경: {예약링크}\n본인 전용 링크이므로 다른 사람에게 공유하지 마세요.'},
 {id:'reservation-reminder',source:'reservation',title:'하루 전 안내',description:'내일 예약한 신청자에게 준비 안내를 보내요.',text:'[김정태 배우아카데미]\n{이름}님, 내일 {공고명} 오디션이 예정되어 있습니다.\n일시: {예약일시}\n장소: {장소}\n예약 확인·변경: {예약링크}\n안내된 시간에 맞춰 방문해주세요. 내일 뵙겠습니다.'},
 {id:'reservation-thanks',source:'reservation',title:'오디션 후 감사',description:'참석 여부를 확인한 뒤 감사 인사를 보내요.',text:'[김정태 배우아카데미]\n{이름}님, {공고명} 오디션에 함께해주셔서 감사합니다.\n{예약날짜} 소중한 시간 내어 준비해주신 만큼 수고 많으셨습니다.\n앞으로의 활동도 응원하겠습니다. 감사합니다.'},
 {id:'custom',source:'all',title:'직접 작성',description:'필요한 안내를 자유롭게 작성해요.',text:'[김정태 배우아카데미]\n{이름}님, 안녕하세요.\n'}
];
const normalizePhone = value => String(value||'').replace(/[\s-]/g,'');
const mobile = value => /^01[016789]\d{7,8}$/.test(value);
const uuid = value => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value||'');
function renderMessage(text,person){
 const values={'이름':person.name,'개인코드':person.reservationCode,'예약일시':person.reservationDateTime,'예약날짜':person.reservationDate,'예약시간':person.reservationTime,'공고명':person.title,'과정':person.course,'상담일시':person.appointment,'장소':person.location,'예약링크':person.reservationLink,'예약안내':person.reservationNotice||'예약 페이지에서 접수 상태와 시간을 확인해주세요.'};
 return text.replace(/\{([^{}]+)\}/g,(_,key)=>{if(!Object.hasOwn(values,key)||!values[key])throw Error(`${person.name}: ${key} 정보를 먼저 입력해주세요.`);return values[key];}).trim();
}
function prepare(text,people){
 if(typeof text!=='string'||text.trim().length<10||text.length>1000)throw Error('문자는 10~1,000자로 입력해주세요.');
 if(/\[[^\]\n]*입력[^\]\n]*\]/.test(text))throw Error('대괄호로 표시된 날짜·장소·자료 내용을 먼저 입력해주세요.');
 const seen=new Set(),jobs=[],duplicates=[];
 for(const person of people){
  if(!person.eligible||!mobile(person.phone))throw Error(`${person.name}: 현재 발송할 수 없는 대상입니다. 명단을 새로고침해주세요.`);
  const key=person.source==='reservation'
   ? JSON.stringify([person.projectId, person.name.trim().normalize('NFC'), person.phone])
   : person.phone;
  if(seen.has(key)){duplicates.push(person.name);continue;}
  seen.add(key);
  const message=renderMessage(text,person);
  if(message.length>1200)throw Error('개인별 문자가 너무 깁니다. 내용을 줄여주세요.');
  jobs.push({source:person.source,recipientId:person.id,name:person.name,phone:person.phone,message,...(person.source==='reservation'?{reservationCode:person.reservationCode,projectId:person.projectId,reservationHash:person.reservationHash,invitationConfirmed:!!person.invitationConfirmed,messageStage:person.messageStage||'invite',messageContext:person.messageContext||person.reservationHash,messageConfirmed:!!person.messageConfirmed}:{})});
 }
 return {jobs,duplicates};
}
module.exports={templates,normalizePhone,mobile,uuid,renderMessage,prepare};
