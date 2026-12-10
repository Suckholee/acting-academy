import {el,button,checkbox} from '../operations/ui.js';

export function portfolioChoice(schedule){
  const box=el('section',null,{class:'consultation-opt-in casting-member-portfolio-choice',hidden:''});
  const heading=el('h3','회원 포트폴리오 제출 (선택)');
  const status=el('p','저장된 포트폴리오를 확인하고 있습니다…',{role:'status'});
  const option=el('div',null,{hidden:''});
  const include=checkbox(option,'내 포트폴리오를 이 오디션 지원서에 함께 제출합니다.');
  const edit=el('a','내 포트폴리오 열기 ↗',{href:'/account#portfolio',target:'_blank',rel:'noopener noreferrer'});
  box.append(heading,status,option,edit);
  schedule.append(box);
  return {
    get included(){return !option.hidden&&include.checked;},
    async load(token){
      box.hidden=false;
      try{
        const access=await token();
        const response=await fetch('/api/member-portfolio',{headers:{Authorization:'Bearer '+access},credentials:'same-origin'});
        if(!response.ok)throw Error();
        const {document,revision}=await response.json();
        if(!revision){
          status.textContent='마이페이지에서 포트폴리오를 저장하면 함께 제출할 수 있습니다.';
          return;
        }
        status.textContent=document.name+'님의 저장된 배우 정보, 경력, 사진, 영상 링크와 문서가 함께 제출됩니다. 제출 시점의 사본을 이 공고의 담당 관리자가 지원서 보유기간 동안 열람할 수 있습니다.';
        option.hidden=false;
      }catch{
        status.textContent='내 포트폴리오를 불러오지 못했습니다. 포트폴리오 없이 지원할 수 있습니다.';
      }
    }
  };
}

const profileFields={
  gender:'성별',birthYear:'출생연도',height:'키 (cm)',weight:'몸무게 (kg)',region:'활동 지역',agency:'소속사',
  nationality:'국적',languages:'언어',skills:'특기'
};

function external(label,href){
  return el('a',label,{href,target:'_blank',rel:'noopener noreferrer'});
}

export function applicantPortfolio(root,application,dialog){
  if(application.profile.memberPortfolio!==true)return;
  const panel=el('details',null,{class:'casting-member-portfolio'});
  const summary=el('summary','제출한 회원 포트폴리오');
  const content=el('div',null,{class:'casting-member-portfolio-content'});
  panel.append(summary,content);
  root.append(panel);
  const controller=new AbortController();
  const photoUrls=new Map();
  dialog.addEventListener('close',()=>{
    controller.abort();
    for(const url of photoUrls.values())url.then(URL.revokeObjectURL,()=>{});
  },{once:true});

  async function fetchSnapshot(slot){
    const response=await fetch('/api/admin-casting',{
      method:'POST',credentials:'same-origin',signal:controller.signal,
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:'memberPortfolio',id:application.id,...(slot===undefined?{}:{slot})})
    });
    if(!response.ok)throw Error((await response.json().catch(()=>({}))).error||'포트폴리오를 불러오지 못했습니다.');
    return slot===undefined?response.json():response.blob();
  }

  function photoUrl(slot){
    if(!photoUrls.has(slot)){
      const url=fetchSnapshot(slot).then(blob=>URL.createObjectURL(blob));
      photoUrls.set(slot,url);
      url.catch(()=>{photoUrls.delete(slot);});
    }
    return photoUrls.get(slot);
  }

  function render(data){
    const {document,attachments}=data;
    const layout=el('div',null,{class:'casting-portfolio-layout'});
    const photos=attachments.filter(file=>file.slot>0).sort((a,b)=>
      Number(b.slot===document.coverSlot)-Number(a.slot===document.coverSlot)||a.slot-b.slot);
    if(photos.length){
      const gallery=el('section',null,{class:'casting-portfolio-gallery','aria-label':'프로필 사진'});
      const frame=el('div',null,{class:'casting-portfolio-frame'});
      const counter=el('span','',{'aria-live':'polite'});
      let index=0;
      function showPhoto(){
        counter.textContent=(index+1)+' / '+photos.length;
        const placeholder=el('p','사진을 불러오고 있습니다…');
        frame.replaceChildren(placeholder);
        photoUrl(photos[index].slot).then(src=>{
          placeholder.replaceWith(el('img',null,{src,alt:document.name+' 프로필 사진 '+(index+1)}));
        }).catch(()=>{placeholder.textContent='사진을 불러오지 못했습니다.';});
      }
      gallery.append(frame);
      if(photos.length>1){
        const controls=el('div',null,{class:'actions'});
        button(controls,'이전 사진',()=>{index=(index+photos.length-1)%photos.length;showPhoto();});
        controls.append(counter);
        button(controls,'다음 사진',()=>{index=(index+1)%photos.length;showPhoto();});
        gallery.append(controls);
      }
      showPhoto();
      layout.append(gallery);
    }
    const info=el('div',null,{class:'casting-portfolio-info'});
    info.append(el('h3',document.name));
    const facts=el('dl',null,{class:'answer-list'});
    for(const [key,label] of Object.entries(profileFields)){
      if(document[key])facts.append(el('dt',label),el('dd',document[key]));
    }
    if(facts.children.length)info.append(facts);
    for(const [key,label] of [['bio','자기소개'],['education','학력·교육']]){
      if(document[key])info.append(el('h4',label),el('p',document[key],{class:'casting-portfolio-copy'}));
    }
    if(document.social)info.append(external('SNS 열기 ↗',document.social));
    if(document.credits.length){
      info.append(el('h4','경력'));
      for(const credit of document.credits){
        const card=el('article',null,{class:'casting-portfolio-credit'});
        card.append(el('p',[credit.category,credit.period].filter(Boolean).join(' · ')),el('strong',credit.title));
        if(credit.role)card.append(el('p',credit.role));
        if(credit.description)card.append(el('p',credit.description,{class:'casting-portfolio-copy'}));
        info.append(card);
      }
    }
    layout.append(info);
    content.replaceChildren(layout);
    if(document.videos.length){
      const videos=el('ul');
      for(const video of document.videos){
        const item=el('li');
        item.append(external(video.title+' ↗',video.url));
        videos.append(item);
      }
      content.append(el('h4','영상'),videos);
    }
    const file=attachments.find(file=>file.slot===0);
    if(file){
      const status=el('p','',{role:'status'});
      button(content,file.name+' 다운로드',async()=>{
        try{
          const url=URL.createObjectURL(await fetchSnapshot(0));
          el('a',null,{href:url,download:file.name}).click();
          setTimeout(()=>URL.revokeObjectURL(url),30000);
        }catch(error){status.textContent=error.message;}
      });
      content.append(status);
    }
  }

  let loading=false,loaded=false;
  panel.addEventListener('toggle',async()=>{
    if(!panel.open||loading||loaded)return;
    loading=true;
    content.replaceChildren(el('p','제출된 포트폴리오를 불러오고 있습니다…',{role:'status'}));
    try{
      const data=await fetchSnapshot();
      if(!controller.signal.aborted){render(data);loaded=true;}
    }catch(error){
      if(!controller.signal.aborted)content.replaceChildren(el('p',error.message,{role:'alert'}));
    }finally{loading=false;}
  });
}
