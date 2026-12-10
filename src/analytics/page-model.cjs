const {primaryPages,detailPages}=require('../published-editor/page-catalog.cjs');
const {FORM_PAGES}=require('./form-measurement.cjs');
const titles=new Map([...primaryPages,...detailPages.flatMap(group=>group.pages),['/auditions','오디션 공고 목록'],['/journal','연기 노트 목록'],['/ai-audition','AI 오디션 연습'],...FORM_PAGES.map(page=>[page.paths[0],page.label+' 신청'])]);
const HOME_PATHS=['/','/index.html','/en','/en/','/en/index.html','/ja','/ja/','/ja/index.html','/zh','/zh/','/zh/index.html'];
function publicPagePath(path){
 if(typeof path!=='string'||path.length>512||!/^\/[a-zA-Z0-9/_-]*(?:\.html)?$/.test(path)||path.startsWith('//'))return false;
 const normalized=path.replace(/^\/(en|ja|zh)(?=\/|$)/,'').replace(/\.html$/,'');
 return !/^\/(admin|api|materials|login|signup|account|inquiries|reset-password|auth|audition-edit|audition-reservation|reserve|book)(\/|$)/.test(normalized);
}
function pageLabel(path){
 const language=path.match(/^\/(en|ja|zh)(?=\/|$)/)?.[1],normalized=path.replace(/^\/(en|ja|zh)(?=\/|$)/,'').replace(/\.html$/,'').replace(/\/$/,'')||'/';
 const canonical=normalized==='/index'?'/':normalized;
 const label=titles.get(canonical)||(/^\/auditions\//.test(canonical)?'오디션 공고 · 지원':/^\/journal\//.test(canonical)?'연기 노트':canonical);
 return label+(language?' · '+({en:'영어',ja:'일본어',zh:'중국어'}[language]):'');
}
module.exports={publicPagePath,pageLabel,HOME_PATHS};
