(()=>{
 const root=document.querySelector('[data-instagram-feed]');if(!root)return;
 const grid=root.querySelector('[data-instagram-posts]'),more=root.querySelector('[data-instagram-more]'),status=root.querySelector('[role="status"]');
 const batch=Number(root.dataset.instagramLimit)||3;let posts=[],shown=0;
 function node(tag,text,className){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;}
 function external(url,text,className){const a=node('a',text,className);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}
 function card(post){
  const article=node('article',undefined,'academy-instagram-card');article.dataset.postId=post.id;article.setAttribute('data-no-translate','');article.setAttribute('translate','no');
  const head=node('div',undefined,'academy-instagram-post-head');head.append(external('https://www.instagram.com/kactstar/','@kactstar'));
  const date=node('time',new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'long',day:'numeric',timeZone:'Asia/Seoul'}).format(new Date(post.timestamp)));date.dateTime=post.timestamp;head.append(date);article.append(head);
  const gallery=node('div',undefined,'academy-instagram-gallery');gallery.setAttribute('aria-label','게시물 사진과 영상');
  if(post.media.length>1){gallery.tabIndex=0;gallery.setAttribute('role','region');}
  for(const [index,media]of post.media.entries()){
   const frame=node('div',undefined,'academy-instagram-frame');
   if(media.type==='VIDEO'){const video=node('video');video.src=media.url;if(media.poster)video.poster=media.poster;video.controls=true;video.playsInline=true;video.preload='none';video.setAttribute('aria-label','인스타그램 게시물 동영상 '+(index+1));frame.append(video);}
   else{const image=node('img');image.src=media.url;image.alt='@kactstar 게시물 사진 '+(index+1)+' / '+post.media.length;image.loading='lazy';frame.append(image);}
   gallery.append(frame);
  }
  article.append(gallery);
  if(post.media.length>1){const controls=node('div',undefined,'academy-instagram-gallery-controls');const previous=node('button','←'),next=node('button','→'),counter=node('span','1 / '+post.media.length);previous.type=next.type='button';previous.setAttribute('aria-label','이전 사진');next.setAttribute('aria-label','다음 사진');counter.setAttribute('aria-live','polite');let index=0;
   const update=()=>{index=Math.max(0,Math.min(post.media.length-1,Math.round(gallery.scrollLeft/Math.max(1,gallery.clientWidth))));counter.textContent=(index+1)+' / '+post.media.length;previous.disabled=index===0;next.disabled=index===post.media.length-1;};
   function move(delta){gallery.scrollTo({left:(index+delta)*gallery.clientWidth,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
   previous.addEventListener('click',()=>move(-1));next.addEventListener('click',()=>move(1));gallery.addEventListener('scroll',update,{passive:true});update();controls.append(previous,counter,next);article.append(controls);
  }
  // Preserve original captions as text, including line breaks and hashtags.
  article.append(node('p',post.caption,'academy-instagram-caption'),external(post.permalink,'인스타그램에서 원문 보기 ↗','academy-instagram-original'));
  return article;
 }
 function render(){const end=Math.min(shown+batch,posts.length);for(const post of posts.slice(shown,end))grid.append(card(post));shown=end;more.hidden=shown>=posts.length;}
 more.addEventListener('click',render);
 fetch('/api/instagram',{credentials:'omit'}).then(async response=>{if(!response.ok)throw Error();return response.json();}).then(data=>{
  if(!Array.isArray(data.posts)||!data.posts.length)return;
  posts=data.posts;render();root.hidden=false;
  if(data.stale)status.textContent='최근 저장된 소식을 표시하고 있습니다. 새 소식은 공식 인스타그램에서 확인해주세요.';
 }).catch(()=>{root.hidden=true;});
})();
