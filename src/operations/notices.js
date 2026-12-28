import {el} from './ui.js';
import {publishedNotices, resultNames, enhanceNotice} from './audition-results.js';
if(!new URLSearchParams(location.search).has('admin')&&!location.pathname.startsWith('/admin')){
 let timer,activePopup=null;const closed=new Set();const banner=el('aside',null,{class:'ops-notice-banner','aria-label':'아카데미 공지'});banner.hidden=true;document.body.prepend(banner);
 let displayed = null;
 function fill(parent,record){parent.append(el('h2',record.values['h2-1']));if(record.notice?.image)parent.append(el('img',null,{src:record.notice.image,alt:record.values['h2-1']}));parent.append(el('p',record.values['p-2']));if(record.notice?.link)parent.append(el('a','자세히 보기',{href:record.notice.link}));}
 function popupKey(record){return JSON.stringify([record.id,record.values,record.notice]);}
 function removePopup(){if(activePopup){activePopup.close();activePopup.remove();activePopup=null;}}
 async function update(){clearTimeout(timer);try{const response=await fetch('/api/site-content?public=1',{credentials:'omit',cache:'no-store'});if(!response.ok)throw Error('unavailable');const data=await response.json(),items=publishedNotices(data.pages||{});
  const announcement=document.querySelector('.home-announcement-link');
  if (announcement) announcement.style.display=items.some(resultNames) ? '' : 'none';
  banner.replaceChildren();const banners=items.filter(r=>r.notice?.placement==='banner');for(const r of banners){const section=el('section');fill(section,r);banner.append(section);}banner.hidden=!banners.length;
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());const popup=items.find(r=>{if(r.notice?.placement!=='popup'||closed.has(popupKey(r)))return false;try{return localStorage.getItem('kjt-scheduled-popup-'+popupKey(r))!==day;}catch{return true;}});
  if(activePopup&&activePopup.dataset.key!==(popup&&popupKey(popup)))removePopup();
  if(popup&&!activePopup&&!document.querySelector('dialog[open],[aria-modal="true"]')){const dialog=el('dialog',null,{class:'ops-notice-popup','aria-label':popup.values['h2-1']});dialog.dataset.key=popupKey(popup);fill(dialog,popup);const dismiss=el('button','닫기',{type:'button'}),today=el('button','오늘 하루 보지 않기',{type:'button'});dismiss.onclick=()=>dialog.close();today.onclick=()=>{try{localStorage.setItem('kjt-scheduled-popup-'+popupKey(popup),day);}catch{}dialog.close();};dialog.append(today,dismiss);dialog.addEventListener('close',()=>{closed.add(dialog.dataset.key);dialog.remove();if(activePopup===dialog)activePopup=null;});document.body.append(dialog);activePopup=dialog;dialog.showModal();}
  // Refresh the public notice list too; it must not keep expired content on an open tab.
  const list=document.querySelector('.notice-list');
  if (list) {
    const version=JSON.stringify(items);
    // Retain focus and search results on periodic checks of an unchanged roster.
    if (version!==displayed || (items.some(resultNames) && !list.querySelector('.round-results'))) {
      const cards=items.map(r=>{
        const article=el('article',null,{class:'notice-card','data-collection':'notices-1'});
        fill(article,r);
        article.querySelector('h2').after(el('p',r.values['p-1'],{class:'notice-date'}));
        enhanceNotice(article,r);
        return article;
      });
      list.replaceChildren(...cards);
      if (displayed===null && location.hash==='#first-round') list.querySelector('#first-round')?.scrollIntoView({block:'start'});
      displayed=version;
    }
    const empty=document.querySelector('.notice-empty');
    if(empty){empty.hidden=items.length>0;empty.textContent='등록된 공지사항이 없습니다.';}
  }
  const boundary=Date.parse(data.nextNoticeChange||'');timer=setTimeout(update,Number.isFinite(boundary)?Math.max(50,Math.min(60000,boundary-Date.now()+50)):60000);
 }catch{displayed=null;banner.hidden=true;banner.replaceChildren();removePopup();const list=document.querySelector('.notice-list');if(list){list.replaceChildren();const empty=document.querySelector('.notice-empty');if(empty){empty.hidden=false;empty.textContent='공지사항을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.';}}timer=setTimeout(update,30000);}}
 // The public page editor may finish its initial collection render after this script.
 if (document.querySelector('.notice-list')) document.addEventListener('kjt-collection-change',()=>{
   if (displayed!==null && !document.querySelector('.notice-list .round-results')) {displayed=null;update();}
 });
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)update();});update();
}
