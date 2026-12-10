import {el} from '../operations/ui.js';
const {youtubeEmbedUrl}=require('./video-url.cjs');
const {safeUrl}=require('./model.cjs');
export function applicantVideos(root,answers){
 const group=el('div',null,{class:'applicant-videos'});
 for(const [key,label]of [['introUrl','자기소개 영상'],['actingUrl','자유연기 영상']]){
  const url=answers[key];if(!safeUrl(url))continue;
  const section=el('section',null,{class:'applicant-video','aria-label':label}),head=el('div',null,{class:'applicant-video-heading'});
  head.append(el('h3',label),el('a','원본 열기 ↗',{href:url,target:'_blank',rel:'noopener noreferrer','aria-label':label+' 원본 열기'}));section.append(head);
  const embed=youtubeEmbedUrl(url);
  if(embed)section.append(el('iframe',null,{'data-player-src':embed,title:label,loading:'lazy',referrerpolicy:'strict-origin-when-cross-origin',allow:'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen',allowfullscreen:''}));
  group.append(section);
 }
 if(group.childElementCount)root.append(group);
}
