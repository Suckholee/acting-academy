const AI_PLATFORMS = [
  {key:'chatgpt',name:'ChatGPT',domains:['chatgpt.com','chat.openai.com'],tag:'chatgpt.com'},
  {key:'gemini',name:'Gemini',domains:['gemini.google.com'],tag:'gemini.google.com'},
];
const NAVER_CHANNELS = [
  {key:'search',name:'네이버 검색',domains:['search.naver.com']},
  {key:'blog',name:'네이버 블로그',domains:['blog.naver.com']},
  {key:'cafe',name:'네이버 카페',domains:['cafe.naver.com']},
  {key:'other',name:'네이버 기타·확인 불가'},
];
const PLATFORMS = [
  ...AI_PLATFORMS,
  {key:'naver',name:'네이버',domains:['naver.com','naver.me']},
  {key:'google',name:'구글',domains:['google.com','google.co.kr','google.co.jp','google.co.uk']},
  {key:'instagram',name:'인스타그램',domains:['instagram.com']},
  {key:'facebook',name:'페이스북',domains:['facebook.com','fb.com','fb.me']},
  {key:'kakao',name:'카카오',domains:['kakao.com']},
  {key:'daum',name:'다음',domains:['daum.net']},
  {key:'youtube',name:'유튜브',domains:['youtube.com','youtu.be']},
  {key:'internal',name:'홈페이지 내부 이동',domains:['kactstar.com']},
];
function sourceName(hostname) {
  if (!hostname) return '직접 방문·확인 불가';
  if (['others','other','__others','__other'].includes(hostname.toLowerCase())) return '기타 경로';
  const host=hostname.toLowerCase();
  return PLATFORMS.find(p=>p.domains.some(domain=>host===domain||host.endsWith('.'+domain)))?.name || hostname;
}
function domainFilter(platform) { return '('+platform.domains.map(domain=>`referrerHostname eq '${domain}' or endswith(referrerHostname, '.${domain}')`).join(' or ')+')'; }
function platformFilter(platform) {
 const host=domainFilter(platform);
 return platform.key==='google'?'('+host+' and not '+domainFilter(AI_PLATFORMS[1])+')':host;
}
function naverFilter(channel){
 const parent=platformFilter(PLATFORMS.find(p=>p.key==='naver'));
 return parent+' and '+(channel.domains?domainFilter(channel):'not ('+NAVER_CHANNELS.filter(p=>p.domains).map(domainFilter).join(' or ')+')');
}
module.exports={sourceName,PLATFORMS,AI_PLATFORMS,NAVER_CHANNELS,platformFilter,naverFilter};
