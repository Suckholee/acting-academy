const purposes=['취미·입문','배우 준비','오디션 준비','아직 잘 모르겠어요'];
const regions=['서울','경기·인천','강원','충청','전라','경상','제주·기타'];
const birthDateToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function validBirthDate(value){
 if(value===null||value===undefined||value==='')return true;
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'1900-01-01'||value>birthDateToday())return false;
 const date=new Date(value+'T00:00:00Z');
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
module.exports={purposes,regions,birthDateToday,validBirthDate};
