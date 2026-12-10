const store=require('./_cms-store');
const {validSlot}=require('../src/members/portfolio-model.cjs');
const {fail}=require('./_casting');

function repository(request=store.request){
  const files='/rest/v1/academy_casting_portfolio_files';
  return {
    async get(id){
      const query='?application_id=eq.'+id;
      const [rows,attachments]=await Promise.all([
        request('/rest/v1/academy_casting_portfolios'+query+'&select=document'),
        request(files+query+'&select=slot,name,mime&order=slot.asc')
      ]);
      return rows[0]?{document:rows[0].document,attachments}:null;
    },
    async file(id,slot){
      const rows=await request(files+'?application_id=eq.'+id+'&slot=eq.'+slot+'&select=mime,content');
      return rows[0];
    }
  };
}

async function showPortfolio(res,application,body,repo,now=Date.now()){
  if(application.profile.memberPortfolio!==true||!(Date.parse(application.expires_at)>now)){
    throw fail(404,'열람할 수 있는 회원 포트폴리오가 없습니다.');
  }
  if(body.slot===undefined){
    const portfolio=await repo.get(application.id);
    if(!portfolio)throw fail(404,'제출된 회원 포트폴리오를 찾을 수 없습니다.');
    return res.json(portfolio);
  }
  if(!validSlot(body.slot))throw fail(400,'첨부 위치를 확인해주세요.');
  const file=await repo.file(application.id,body.slot);
  if(!file)throw fail(404,'제출된 첨부 자료를 찾을 수 없습니다.');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Type',body.slot?file.mime:'application/octet-stream');
  if(!body.slot)res.setHeader('Content-Disposition','attachment');
  return res.end(Buffer.from(file.content.slice(2),'hex'));
}

module.exports={repository,showPortfolio};
