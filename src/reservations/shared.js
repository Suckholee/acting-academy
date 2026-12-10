export function el(tag,text,attrs={}){const node=document.createElement(tag);if(text!==undefined&&text!==null)node.textContent=text;for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);return node;}
export function button(parent,text,action,attrs={}){const b=el('button',text,{type:'button',...attrs});b.onclick=action;parent.append(b);return b;}
export function field(parent,label,type='text',value='',attrs={}){const box=el('label',label),input=el(type==='textarea'?'textarea':'input',null,type==='textarea'?attrs:{type,...attrs});input.value=value;box.append(input);parent.append(box);return input;}
export async function request(url,body,onResponse){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{
  const response=await fetch(url,{credentials:'same-origin',cache:'no-store',signal:controller.signal,...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  onResponse?.(response);
  let data;try{data=await response.json();}catch{throw Object.assign(Error('서버 응답을 확인하지 못했습니다. 잠시 후 다시 확인해주세요.'),{status:response.status});}
  if(!response.ok)throw Object.assign(Error(data.error||'요청을 완료하지 못했습니다.'),{status:response.status,retryAfter:Number(response.headers.get('Retry-After'))||0});return data;
 }catch(e){if(e.name==='AbortError')throw Error('연결이 지연되고 있습니다. 예약 현황을 다시 확인해주세요.');throw e;}finally{clearTimeout(timer);}
}
const dayFormatter=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const timeFormatter=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false});
export const day=value=>dayFormatter.format(new Date(value));
export const time=value=>timeFormatter.format(new Date(value));
export const when=slot=>`${day(slot.starts_at)} ${time(slot.starts_at)}–${time(slot.ends_at)}`;
export const stamp=(date,time)=>new Date(date+'T'+time+':00+09:00').toISOString();
export function dialog(title){const d=el('dialog',null,{'aria-label':title}),h=el('h2',title);d.append(h);d.addEventListener('close',()=>d.remove());document.body.append(d);d.showModal();return d;}
export function status(parent,message=''){const p=el('p',message,{role:'status','aria-live':'polite',class:'reservation-status'});parent.append(p);return p;}
