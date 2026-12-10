const {fields,categories,MAX_PHOTOS,MAX_VIDEOS,PHOTO_BYTES,DOCUMENT_BYTES,portfolioData,portfolioVideo}=require('./portfolio-model.cjs');

const labels={
  name:'배우 이름',gender:'성별',birthYear:'출생연도',height:'키 (cm)',weight:'몸무게 (kg)',
  region:'활동 지역',agency:'소속사',nationality:'국적',languages:'언어',skills:'특기',
  bio:'자기소개',education:'학력·교육',social:'SNS 주소'
};
const endpoint='/api/member-portfolio';
const photoTypes='image/jpeg,image/png,image/webp';
const documentTypes='.pdf,.pptx';

function el(tag,text,attributes={}){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  for(const [key,value] of Object.entries(attributes))node.setAttribute(key,value);
  return node;
}

function button(text,action,primary=false){
  const node=el('button',text,{type:'button',class:'member-button'+(primary?' member-primary':'')});
  node.onclick=action;
  return node;
}

function card(title){
  const section=el('section',null,{class:'dashboard-card member-portfolio-card'});
  section.append(el('h2',title));
  return section;
}

function externalLink(text,href){
  return el('a',text,{href,target:'_blank',rel:'noopener noreferrer'});
}

function input(parent,label,value,max,{type='text',required=false}={}){
  const wrap=el('label',label,{class:'member-field'});
  const field=el(type==='textarea'?'textarea':'input',null,{maxlength:max,...(type==='textarea'?{rows:4}:{type})});
  field.required=required;
  field.value=value;
  if(type==='textarea')field.className='member-portfolio-textarea';
  wrap.append(field);
  parent.append(wrap);
  return field;
}

function encoded(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.onerror=()=>reject(Error('파일을 읽지 못했습니다.'));
    reader.readAsDataURL(blob);
  });
}

async function resizedPhoto(file){
  if(!photoTypes.split(',').includes(file.type)||file.size>15*1024*1024)throw Error('15MB 이하의 JPG·PNG·WebP 사진을 선택해주세요.');
  if(file.size<=PHOTO_BYTES)return file;
  const image=await createImageBitmap(file);
  try{
    const canvas=document.createElement('canvas');
    const ratio=Math.min(1,1440/Math.max(image.width,image.height));
    canvas.width=Math.max(1,Math.round(image.width*ratio));
    canvas.height=Math.max(1,Math.round(image.height*ratio));
    const context=canvas.getContext('2d',{alpha:false});
    context.fillStyle='#fff';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [.88,.72,.56,.4]){
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
      if(blob&&blob.size<=PHOTO_BYTES)return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.jpg',{type:blob.type});
    }
    throw Error('사진을 압축하지 못했습니다. 크기가 더 작은 사진을 선택해주세요.');
  }finally{image.close();}
}

function mountPortfolio(root,token){
  const content=el('div',null,{class:'member-portfolio'});
  const message=el('p','포트폴리오를 불러오고 있습니다…',{role:'status',class:'member-message'});
  root.append(content,message);
  let state;
  let loading=false;
  const urls=new Map();

  async function request(method='GET',slot=null,body){
    const access=await token();
    const response=await fetch(endpoint+(slot===null?'':'?slot='+slot),{
      method,credentials:'same-origin',
      headers:{...(access?{Authorization:'Bearer '+access}:{}),...(body?{'Content-Type':'application/json'}:{})},
      ...(body?{body:JSON.stringify(body)}:{})
    });
    if(!response.ok)throw Error((await response.json().catch(()=>({}))).error||'포트폴리오 요청을 처리하지 못했습니다.');
    return method==='GET'&&slot!==null?response.blob():response.json();
  }

  function release(slot){
    const pending=urls.get(slot);
    if(pending)pending.then(URL.revokeObjectURL,()=>{});
    urls.delete(slot);
  }

  function fileUrl(slot){
    if(!urls.has(slot)){
      const pending=request('GET',slot).then(blob=>URL.createObjectURL(blob));
      urls.set(slot,pending);
      pending.catch(()=>{if(urls.get(slot)===pending)urls.delete(slot);});
    }
    return urls.get(slot);
  }

  function showPhoto(target,file,alt){
    const loading=el('span','사진 불러오는 중…');
    target.replaceChildren(loading);
    fileUrl(file.slot).then(src=>{
      loading.replaceWith(el('img',null,{src,alt,decoding:'async'}));
    }).catch(()=>{loading.textContent='사진을 불러오지 못했습니다.';});
  }

  async function busy(container,progress,work){
    const controls=Array.from(container.querySelectorAll('button, input, select, textarea')).filter(node=>!node.disabled);
    controls.forEach(node=>{node.disabled=true;});
    message.textContent=progress;
    try{await work();}
    catch(error){message.textContent=error.message;}
    finally{controls.forEach(node=>{node.disabled=false;});}
  }

  function photoList(){
    return state.attachments.filter(file=>file.slot>0).sort((a,b)=>
      Number(b.slot===state.document.coverSlot)-Number(a.slot===state.document.coverSlot)||a.slot-b.slot);
  }

  function download(file){
    return async()=>{
      try{
        const link=el('a',null,{href:await fileUrl(0),download:file.name});
        link.click();
      }catch(error){message.textContent=error.message;}
    };
  }

  function preview(){
    content.replaceChildren();
    const data=state.document;
    const top=el('div',null,{class:'member-portfolio-toolbar'});
    top.append(el('span','나만 보기',{class:'member-badge'}),button(state.revision?'포트폴리오 수정':'포트폴리오 작성',edit,true));
    content.append(top);
    const instagram=card('인스타그램 연기 영상');
    instagram.append(el('p','내 게시물·릴스 링크를 등록해 연기 영상을 모아보세요. 영상 파일은 저장하지 않으며, 인스타그램에서 열립니다.'));
    instagram.append(el('p','원본이 삭제되거나 비공개로 바뀌면 영상이 보이지 않을 수 있습니다.'));
    if(data.videos.length<MAX_VIDEOS){
      const form=el('form',null,{class:'member-portfolio-instagram-form'});
      const name=data.name?null:input(form,'배우 이름','',fields.name,{required:true});
      const title=input(form,'영상 제목','',100,{required:true});
      const url=input(form,'인스타그램 게시물·릴스 링크','',2048,{type:'url',required:true});
      url.placeholder='https://www.instagram.com/reel/…/';
      form.append(el('button','인스타그램 영상 등록',{type:'submit',class:'member-button member-primary'}));
      form.onsubmit=event=>{
        event.preventDefault();
        void busy(content,'영상 링크를 저장하고 있습니다…',async()=>{
          const source=portfolioVideo(url.value.trim());
          if(source?.kind!=='instagram')throw Error('인스타그램에서 복사한 게시물 또는 릴스 링크를 입력해주세요. 계정 프로필 주소는 등록할 수 없습니다.');
          const postId=new URL(source.src).pathname.split('/')[2];
          if(data.videos.some(video=>{const existing=portfolioVideo(video.url);return existing?.kind==='instagram'&&new URL(existing.src).pathname.split('/')[2]===postId;}))throw Error('이미 등록한 인스타그램 영상입니다.');
          await saveDocument({...data,name:name?name.value.trim():data.name,videos:[...data.videos,{title:title.value.trim(),url:source.src}]});
          message.textContent='인스타그램 영상을 등록했습니다.';
        });
      };
      instagram.append(form);
    }else instagram.append(el('p','영상 링크는 최대 '+MAX_VIDEOS+'개까지 등록할 수 있습니다. 기존 링크를 삭제하면 새로 등록할 수 있습니다.'));
    instagram.append(el('p','등록한 영상 '+data.videos.length+' / '+MAX_VIDEOS+'개 · 다른 영상 링크와 합산'));
    content.append(instagram);
    const layout=el('div',null,{class:'member-portfolio-layout'});
    const profile=el('section',null,{class:'dashboard-card member-portfolio-profile'});
    const photos=photoList();
    const portrait=el('div',null,{class:'member-portfolio-portrait'});
    let index=0;
    const counter=el('span','',{'aria-live':'polite'});
    function current(){
      showPhoto(portrait,photos[index],data.name+' 프로필 사진 '+(index+1));
      counter.textContent=(index+1)+' / '+photos.length;
    }
    if(photos.length)current();
    else portrait.append(el('span','등록된 사진이 없습니다.'));
    profile.append(portrait);
    if(photos.length>1){
      const navigation=el('div',null,{class:'member-portfolio-photo-nav'});
      navigation.append(button('이전 사진',()=>{index=(index+photos.length-1)%photos.length;current();}),counter,
        button('다음 사진',()=>{index=(index+1)%photos.length;current();}));
      profile.append(navigation);
    }
    const caption=el('div',null,{class:'member-portfolio-caption'});
    caption.append(el('h2',data.name||'배우 프로필'));
    const summary=[data.gender,data.birthYear&&data.birthYear+'년생',data.height&&data.height+'cm',data.weight&&data.weight+'kg'].filter(Boolean);
    if(summary.length)caption.append(el('p',summary.join(' · ')));
    profile.append(caption);
    layout.append(profile);
    const details=el('div',null,{class:'member-portfolio-sections'});
    const basics=card('기본 정보');
    const info=el('dl',null,{class:'member-portfolio-info'});
    for(const key of ['region','agency','nationality','languages','skills']){
      if(data[key])info.append(el('dt',labels[key]),el('dd',data[key]));
    }
    if(info.children.length)basics.append(info);
    else basics.append(el('p','작성한 기본 정보가 없습니다.'));
    details.append(basics);
    for(const [key,title] of [['bio','자기소개'],['education','학력·교육']]){
      if(data[key]){
        const section=card(title);
        section.append(el('p',data[key],{class:'member-portfolio-copy'}));
        details.append(section);
      }
    }
    if(data.social){
      const social=card('SNS');
      social.append(externalLink('SNS 열기 ↗',data.social));
      details.append(social);
    }
    const credits=card('경력');
    if(!data.credits.length)credits.append(el('p','등록한 경력이 없습니다.'));
    for(const credit of data.credits){
      const item=el('article',null,{class:'member-portfolio-credit'});
      const heading=el('div',null,{class:'member-portfolio-credit-heading'});
      heading.append(el('span',credit.category,{class:'member-badge'}),el('time',credit.period));
      item.append(heading,el('h3',credit.title));
      if(credit.role)item.append(el('p',credit.role));
      if(credit.description)item.append(el('p',credit.description,{class:'member-portfolio-copy'}));
      credits.append(item);
    }
    details.append(credits);
    layout.append(details);
    content.append(layout);
    if(photos.length){
      const gallery=card('포트폴리오 사진');
      const grid=el('div',null,{class:'member-portfolio-thumbs'});
      photos.forEach((file,i)=>{
        const thumb=el('button',null,{type:'button','aria-label':'프로필 사진 '+(i+1)+' 보기'});
        showPhoto(thumb,file,'프로필 사진 '+(i+1));
        thumb.onclick=()=>{index=i;current();portrait.scrollIntoView({block:'center'});};
        grid.append(thumb);
      });
      gallery.append(grid);
      content.append(gallery);
    }
    if(data.videos.length){
      const videos=card('내 연기 영상 모음');
      for(const video of data.videos){
        const article=el('article',null,{class:'member-portfolio-credit'});
        article.append(el('h3',video.title));
        const player=el('div');
        const source=portfolioVideo(video.url);
        const play=button('영상 재생',()=>{
          player.replaceChildren(source.kind==='file'
            ?el('video',null,{src:source.src,controls:'',playsinline:'',preload:'metadata'})
            :el('iframe',null,{src:source.src,title:video.title,allowfullscreen:'',referrerpolicy:'no-referrer'}));
          play.remove();
        });
        const actions=el('div',null,{class:'member-portfolio-actions'});
        if(source&&source.kind!=='instagram')actions.append(play);
        if(source)actions.append(externalLink(source.kind==='instagram'?'인스타그램에서 보기 ↗':'원본 열기 ↗',source.kind==='instagram'?source.src:video.url));
        else article.append(el('p','지원하지 않는 링크입니다. 포트폴리오 수정에서 주소를 확인해주세요.'));
        const remove=button('링크 삭제',()=>{
          void busy(content,'영상 링크를 삭제하고 있습니다…',async()=>{
            await saveDocument({...data,videos:data.videos.filter(item=>item!==video)});
            message.textContent='영상 링크를 삭제했습니다. 인스타그램 원본은 유지됩니다.';
          });
        });
        remove.setAttribute('aria-label',video.title+' 링크 삭제');
        actions.append(remove);
        article.append(actions,player);
        videos.append(article);
      }
      content.append(videos);
    }
    const file=state.attachments.find(file=>file.slot===0);
    if(file){
      const documentCard=card('프로필 문서');
      documentCard.append(button(file.name+' 다운로드',download(file)));
      content.append(documentCard);
    }
  }

  async function saveDocument(value){
    const document=portfolioData(value);
    if(!document)throw Error('배우 이름과 영상 제목·주소를 확인해주세요. 같은 인스타그램 게시물은 한 번만 등록할 수 있습니다.');
    const result=await request('PUT',null,{document,revision:state.revision});
    state={...state,document,revision:result.revision};
    preview();
  }

  function editorList(parent,title,initial,max,addText,createRow){
    const section=card(title);
    const rows=el('div',null,{class:'member-portfolio-rows'});
    const readers=new Map();
    const add=button(addText,()=>append());
    function append(value){
      const row=el('div',null,{class:'member-portfolio-credit'});
      const read=createRow(row,value);
      const remove=button('항목 삭제',()=>{
        readers.delete(row);
        row.remove();
        add.hidden=false;
        add.focus();
      });
      row.append(remove);
      rows.append(row);
      readers.set(row,read);
      add.hidden=readers.size>=max;
      if(!value)row.querySelector('input, select').focus();
    }
    initial.forEach(append);
    section.append(rows,add);
    parent.append(section);
    return ()=>Array.from(readers.values(),read=>read());
  }

  function edit(){
    content.replaceChildren();
    message.textContent='';
    const form=el('form',null,{class:'member-portfolio'});
    const basics=card('배우 정보');
    const grid=el('div',null,{class:'member-portfolio-fields'});
    const data=state.document;
    const controls={};
    for(const [key,max] of Object.entries(fields)){
      const multiline=['bio','education'].includes(key);
      controls[key]=input(multiline?basics:grid,labels[key],data[key],max,{
        required:key==='name',type:multiline?'textarea':key==='social'?'url':'text'
      });
      if(key==='birthYear')controls[key].inputMode='numeric';
      if(key==='height'||key==='weight')controls[key].inputMode='decimal';
    }
    basics.insertBefore(grid,basics.children[1]);
    form.append(basics);
    const credits=editorList(form,'경력',data.credits,30,'경력 추가',(row,value)=>{
      const wrapper=el('label','분류',{class:'member-field'});
      const category=el('select');
      for(const label of categories)category.append(el('option',label,{value:label}));
      category.value=value?.category||categories[0];
      wrapper.append(category);
      row.append(wrapper);
      const title=input(row,'작품명·활동명',value?.title||'',120,{required:true});
      const role=input(row,'배역·역할',value?.role||'',100);
      const period=input(row,'연도·기간',value?.period||'',40);
      const description=input(row,'활동 설명',value?.description||'',500,{type:'textarea'});
      return ()=>({category:category.value,title:title.value,role:role.value,period:period.value,description:description.value});
    });
    const videos=editorList(form,'영상 링크 · 최대 '+MAX_VIDEOS+'개',data.videos,MAX_VIDEOS,'영상 추가',(row,value)=>{
      const title=input(row,'영상 제목',value?.title||'',100,{required:true});
      const url=input(row,'Instagram · YouTube · Vimeo · MP4 · WebM 주소',value?.url||'',2048,{type:'url',required:true});
      return ()=>({title:title.value,url:url.value.trim()});
    });
    const photos=card('프로필 사진');
    const cover=el('select',null,{'aria-label':'대표 사진'});
    const coverLabel=el('label','대표 사진',{class:'member-field'});
    coverLabel.append(cover);
    const photoRows=el('div',null,{class:'member-portfolio-photo-edit'});
    const docs=card('프로필 문서');
    const docRow=el('div');
    photos.append(el('p','JPG·PNG·WebP 사진 최대 8장. 첨부와 삭제는 즉시 저장됩니다.'),coverLabel,photoRows);
    docs.append(el('p','2MB 이하의 PDF·PPTX 파일 1개'),docRow);
    form.append(photos,docs);
    let coverSlot=data.coverSlot;

    function refreshAssets(){
      const files=photoList();
      cover.replaceChildren(el('option','첫 사진 사용',{value:'0'}));
      for(const file of files)cover.append(el('option',file.name,{value:file.slot}));
      if(!files.some(file=>file.slot===coverSlot))coverSlot=0;
      cover.value=String(coverSlot);
      cover.onchange=()=>{coverSlot=Number(cover.value);};
      coverLabel.hidden=!files.length;
      photoRows.replaceChildren();
      files.forEach(file=>{
        const item=el('div',null,{class:'member-portfolio-file'});
        const thumb=el('div',null,{class:'member-portfolio-mini'});
        showPhoto(thumb,file,file.name);
        item.append(thumb,el('span',file.name),button('삭제',()=>remove(file.slot)));
        photoRows.append(item);
      });
      if(files.length<MAX_PHOTOS)photoRows.append(uploadControl(true,'사진 추가'));
      const documentFile=state.attachments.find(file=>file.slot===0);
      docRow.replaceChildren();
      if(documentFile){
        const item=el('div',null,{class:'member-portfolio-file'});
        item.append(button(documentFile.name+' 다운로드',download(documentFile)),button('삭제',()=>remove(0)));
        docRow.append(item);
      }
      docRow.append(uploadControl(false,documentFile?'문서 교체':'문서 첨부'));
    }

    function uploadControl(photo,label){
      const wrap=el('label',label,{class:'member-field'});
      const chooser=el('input',null,{type:'file',accept:photo?photoTypes:documentTypes});
      chooser.onchange=()=>{
        const picked=chooser.files[0];
        if(!picked)return;
        void busy(form,'첨부 자료를 저장하고 있습니다…',async()=>{
          const file=photo?await resizedPhoto(picked):picked;
          if(!photo&&file.size>DOCUMENT_BYTES)throw Error('2MB 이하의 문서를 선택해주세요.');
          const slot=photo?Array.from({length:MAX_PHOTOS},(_,i)=>i+1).find(i=>!state.attachments.some(file=>file.slot===i)):0;
          if(slot===undefined)throw Error('사진은 최대 8장까지 저장할 수 있습니다.');
          const pptx='application/vnd.openxmlformats-officedocument.presentationml.presentation';
          const mime=photo?file.type:/\.pptx$/i.test(file.name)?pptx:'application/pdf';
          const result=await request('POST',slot,{name:file.name,mime,data:await encoded(file)});
          release(slot);
          state.attachments=state.attachments.filter(file=>file.slot!==slot).concat(result.file);
          refreshAssets();
          message.textContent='첨부 자료를 저장했습니다.';
        }).finally(()=>{chooser.value='';});
      };
      wrap.append(chooser);
      return wrap;
    }

    function remove(slot){
      if(!confirm('저장한 첨부 자료를 삭제할까요?'))return;
      void busy(form,'첨부 자료를 삭제하고 있습니다…',async()=>{
        await request('DELETE',slot);
        release(slot);
        state.attachments=state.attachments.filter(file=>file.slot!==slot);
        refreshAssets();
        message.textContent='첨부 자료를 삭제했습니다.';
      });
    }

    refreshAssets();
    const actions=el('div',null,{class:'member-portfolio-actions'});
    actions.append(el('button','포트폴리오 저장',{type:'submit',class:'member-button member-primary'}),
      button('저장된 화면 보기',()=>{
        if(form.matches('[data-edited]')&&!confirm('작성 중인 내용을 저장하지 않고 나갈까요?'))return;
        preview();
      }));
    form.addEventListener('input',event=>{if(event.target.type!=='file')form.dataset.edited='';});
    form.addEventListener('click',event=>{
      if(event.target.matches('.member-portfolio-rows button')||event.target.textContent==='경력 추가'||event.target.textContent==='영상 추가')form.dataset.edited='';
    });
    form.append(actions);
    form.onsubmit=event=>{
      event.preventDefault();
      void busy(form,'포트폴리오를 저장하고 있습니다…',async()=>{
        const value={...Object.fromEntries(Object.entries(controls).map(([key,field])=>[key,field.value.trim()])),credits:credits(),videos:videos(),coverSlot};
        const document=portfolioData(value);
        if(!document)throw Error('배우 이름, 출생연도, 키·몸무게, 경력과 영상 주소를 확인해주세요. 인스타그램은 중복되지 않는 게시물·릴스 링크를 입력해주세요.');
        const result=await request('PUT',null,{document,revision:state.revision});
        state={...state,document,revision:result.revision};
        preview();
        message.textContent='포트폴리오를 저장했습니다.';
      });
    };
    content.append(form);
    controls.name.focus({preventScroll:true});
  }

  return async function load(){
    if(state||loading)return;
    loading=true;
    content.replaceChildren();
    message.textContent='포트폴리오를 불러오고 있습니다…';
    try{
      state=await request();
      preview();
      message.textContent='';
    }catch(error){
      state=null;
      message.textContent=error.message;
      content.append(button('다시 불러오기',load));
    }finally{loading=false;}
  };
}

module.exports={mountPortfolio};
