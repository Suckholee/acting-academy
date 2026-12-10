// Conservative extraction: unclear free-form mail stays in the review queue.
function decode(data){try{return Buffer.from(data||'','base64url').toString('utf8');}catch{return '';}}
function parts(payload){if(!payload)return [];return [payload,...(payload.parts||[]).flatMap(parts)];}
function parseMail(message){
 const header=name=>(message.payload?.headers||[]).find(h=>h.name.toLowerCase()===name.toLowerCase())?.value||'';
 const subject=header('Subject'),sender=header('From');
 const list=parts(message.payload),plain=list.filter(p=>p.mimeType==='text/plain'&&!p.filename).map(p=>decode(p.body?.data)).join('\n');
 const html=list.filter(p=>p.mimeType==='text/html'&&!p.filename).map(p=>decode(p.body?.data)).join('\n');
 const text=(plain||html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<br\s*\/?\s*>|<\/(?:p|div|tr)>/gi,'\n').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&')).slice(0,12000);
 const names=[...text.matchAll(/(?:^|\n)\s*(?:이름|성명|지원자명|지원자 이름|배우명|name)\s*[:：]\s*([^\n\r,;/]+)/gi)].map(m=>m[1].trim());
 const phones=[...new Set([...text.matchAll(/(?<!\d)(?:01[016789][ -]?\d{3,4}[ -]?\d{4}|\+82[ -]?10[ -]?\d{4}[ -]?\d{4})(?!\d)/g)].map(m=>m[0].replace(/[ -]/g,'').replace(/^\+8210/,'010')))];
 const emails=[...new Set([...text.matchAll(/(?:^|\n)\s*(?:이메일|email|e-mail)\s*[:：]\s*([^\s<>]+@[^\s<>]+\.[^\s<>]+)/gi)].map(m=>m[1].toLowerCase()))];
 const fromEmail=sender.match(/<?([^\s<>]+@[^\s<>]+\.[^\s<>]+)>?/)?.[1]?.toLowerCase()||'';
 const uniqueNames=[...new Set(names)];
 const reason=[];
 if(uniqueNames.length!==1)reason.push('이름 확인 필요');
 if(phones.length!==1)reason.push(phones.length?'휴대전화가 여러 개입니다.':'휴대전화 없음');
 if(emails.length>1)reason.push('이메일이 여러 개입니다.');
 if(/^(?:re|fw|fwd)\s*:/i.test(subject)||/전달된 메시지|Forwarded message|Original Message|On .+wrote:|^>/im.test(text))reason.push('답장·전달 메일의 신청자 확인 필요');
 const name=uniqueNames[0]||'';const email=emails.length===1?emails[0]:fromEmail;if(email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))reason.push('이메일 확인 필요');if(name&&!/^[가-힣a-zA-Z][가-힣a-zA-Z .'-]{0,79}$/.test(name))reason.push('이름 형식 확인 필요');
 if(!plain&&list.some(p=>p.body?.attachmentId&&!p.filename))reason.push('메일 본문 별도 확인 필요');
 return {subject:subject.slice(0,500),sender:sender.slice(0,500),excerpt:text,received_at:new Date(Number(message.internalDate)||Date.now()).toISOString(),candidate:{...(message.threadId?{threadId:message.threadId}:{}),name:name.slice(0,80),phone:phones.length===1?phones[0]:'',email:email.slice(0,254)},reason:reason.join(' · ')};
}
module.exports={parseMail};
