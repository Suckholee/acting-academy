const {repository}=require('./portfolio');
const {publicPortfolio}=require('../src/portfolio/model.cjs');
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function createHandler({repo=repository()}={}){return async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','text/html; charset=utf-8');
 if(req.method!=='GET')return res.status(405).end('Method not allowed');
 try{
  const url=new URL(req.url,'http://localhost'),match=url.pathname.match(/^\/(student-profiles|student-works)\/([0-9a-f-]+)$/i);
  const type=match?.[1]==='student-profiles'?'profile':match?.[1]==='student-works'?'work':url.searchParams.get('type');const id=match?.[2]||url.searchParams.get('id');
  const data=publicPortfolio((await repo.read()).value);const item=data[type==='profile'?'profiles':type==='work'?'works':'']?.find(p=>p.id===id);
  if(!item)return res.status(404).end('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="robots" content="noindex"><title>자료 없음</title><p>공개된 자료를 찾을 수 없습니다.</p><a href="/works">작품 목록</a></html>');
  const title=escape(item.name||item.title),description=escape((item.bio||item.description).slice(0,150));
  res.end(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | 김정태 배우아카데미</title><meta name="description" content="${description}"><link rel="stylesheet" href="/operations.css"></head><body class="ops-body"><header class="ops-nav"><a href="/">김정태 배우아카데미</a><nav><a href="/works">작품 활동</a><a href="/student-profiles">수강생 프로필</a></nav></header><main class="ops-page" id="portfolio-root" data-type="${type}" data-id="${escape(id)}"><h1>${title}</h1><p>${description}</p></main><script defer src="/portfolio.js"></script></body></html>`);
 }catch{res.status(503).end('<!doctype html><html lang="ko"><meta charset="utf-8"><title>연결 확인</title><p>자료를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.</p></html>');}
};}
module.exports=createHandler();module.exports.createHandler=createHandler;
