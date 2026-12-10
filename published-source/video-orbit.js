(() => {
 const section=document.querySelector('.video-orbit');if(!section)return;
 const track=section.querySelector('.video-orbit-track'),counter=section.querySelector('.video-orbit-current');
 let cards=[...track.querySelectorAll('.video-orbit-card')];
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');let current=0,queued=false;
 // Navigation stays outside editable content and follows saved CMS card order.
 const thumbnails=document.createElement('nav');thumbnails.className='video-orbit-thumbnails';thumbnails.setAttribute('aria-label','소개 영상 선택');
 const hint=document.createElement('p');hint.className='video-orbit-thumbnails-hint';hint.textContent='다른 소개 영상도 만나보세요';
 const thumbnailList=document.createElement('div');thumbnailList.className='video-orbit-thumbnail-list';thumbnails.append(hint,thumbnailList);track.after(thumbnails);
 let thumbnailSignature='';
 const syncThumbnails=()=>{
  const items=cards.map((card,index)=>({label:card.querySelector('.video-orbit-caption')?.textContent.trim()||card.getAttribute('aria-label')||`소개 영상 ${index+1}`,poster:card.querySelector('.video-slot-frame>img')?.getAttribute('src')||card.querySelector('video')?.getAttribute('poster')||''}));
  thumbnails.hidden=!items.length;const signature=JSON.stringify(items);
  if(signature!==thumbnailSignature){thumbnailSignature=signature;thumbnailList.replaceChildren();items.forEach((item,index)=>{
   const button=document.createElement('button');button.type='button';button.className='video-orbit-thumb';button.setAttribute('aria-label',item.label+' 영상 선택');
   const img=document.createElement('img');img.src=item.poster;img.alt='';img.width=256;img.height=144;img.loading='lazy';
   const label=document.createElement('span');label.textContent=item.label;button.append(img,label);button.addEventListener('click',()=>go(index));thumbnailList.append(button);
  });}
  [...thumbnailList.children].forEach((button,index)=>button.setAttribute('aria-pressed',String(index===current)));
 };
 const paint=()=>{queued=false;cards=[...track.querySelectorAll('.video-orbit-card')].filter(c=>!c.hidden);if(!cards.length){counter.textContent='00 / 00';syncThumbnails();return;}const center=track.scrollLeft+track.clientWidth/2;let nearest=0,distance=Infinity;
  cards.forEach((card,i)=>{const delta=(card.offsetLeft+card.offsetWidth/2-center)/card.offsetWidth;const d=Math.abs(delta);if(d<distance){distance=d;nearest=i;}card.style.setProperty('--orbit-turn',Math.max(-1,Math.min(1,delta))*-18+'deg');card.style.setProperty('--orbit-scale',1-Math.min(d,1)*.14);card.style.setProperty('--orbit-opacity',1-Math.min(d,1)*.12);});
  current=nearest;counter.textContent=String(current+1).padStart(2,'0')+' / '+String(cards.length).padStart(2,'0');
  syncThumbnails();
 };
 const update=()=>{if(!queued){queued=true;requestAnimationFrame(paint);}};
 const go=index=>{cards=[...track.querySelectorAll('.video-orbit-card')].filter(c=>!c.hidden);if(!cards.length)return;const next=(index+cards.length)%cards.length;track.querySelectorAll('video').forEach(video=>{if(!cards[next].contains(video))video.pause();});track.scrollTo({left:cards[next].offsetLeft+cards[next].offsetWidth/2-track.clientWidth/2,behavior:reduced.matches?'instant':'smooth'});};
 section.querySelector('[data-orbit-prev]').addEventListener('click',()=>go(current-1));section.querySelector('[data-orbit-next]').addEventListener('click',()=>go(current+1));
 track.addEventListener('scroll',update,{passive:true});track.addEventListener('keydown',e=>{if(e.target.closest('video,iframe,button,input'))return;if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();go(current+(e.key==='ArrowRight'?1:-1));}});
 // Only one film should be audible, including the main film above this reel.
 document.addEventListener('play',e=>{if(!(e.target instanceof HTMLVideoElement))return;document.querySelectorAll('video').forEach(video=>{if(video!==e.target)video.pause();});},true);
 const pauseOutsideView=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)entry.target.querySelector('video')?.pause();}},{threshold:0});
 const observeCards=()=>track.querySelectorAll('.video-orbit-card').forEach(card=>pauseOutsideView.observe(card));
 observeCards();track.addEventListener('kjt-collection-change',observeCards);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)track.querySelectorAll('video').forEach(video=>video.pause());});
 track.addEventListener('kjt-collection-change',update);
 new MutationObserver(update).observe(track,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['src','poster','hidden']});
 track.addEventListener('click',e=>{if(document.body.classList.contains('kjt-editing'))return;const card=e.target.closest('.video-orbit-card');if(card)go(cards.indexOf(card));});
 let drag;track.addEventListener('pointerdown',e=>{if(document.body.classList.contains('kjt-editing')||e.target.closest('button,video,iframe')||e.pointerType!=='mouse'||e.button!==0)return;drag={x:e.clientX,left:track.scrollLeft};track.setPointerCapture(e.pointerId);track.classList.add('is-dragging');});
 track.addEventListener('pointermove',e=>{if(drag)track.scrollLeft=drag.left+drag.x-e.clientX;});
 const end=()=>{if(!drag)return;drag=null;track.classList.remove('is-dragging');go(current);};track.addEventListener('pointerup',end);track.addEventListener('pointercancel',end);
 new ResizeObserver(update).observe(track);
 const initialIndex=cards.findIndex(card=>card.getAttribute('aria-label')?.startsWith('김정태'));
 const start=()=>{const card=cards[Math.max(0,initialIndex)];if(!card)return;track.scrollTo({left:card.offsetLeft+card.offsetWidth/2-track.clientWidth/2,behavior:'instant'});paint();};
 requestAnimationFrame(start);document.fonts?.ready.then(update);
})();
