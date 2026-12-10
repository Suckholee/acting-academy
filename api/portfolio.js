const auth=require('./_admin'),store=require('./_cms-store');
const {validPortfolio,publicPortfolio}=require('../src/portfolio/model.cjs');
function repository(request=store.request){return {
 async read(){const rows=await request('/rest/v1/academy_portfolio?key=eq.main&select=value,revision');if(!rows?.[0]||!validPortfolio(rows[0].value))throw Error('portfolio_missing');return rows[0];},
 save(value,revision){return request('/rest/v1/rpc/save_student_portfolio',{method:'POST',body:JSON.stringify({p_value:value,p_revision:revision})});}
};}
function createHandler({repo=repository()}={}){return async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 if(!['GET','PUT'].includes(req.method))return res.status(405).json({error:'지원하지 않는 요청입니다.'});
 try{
  const url=new URL(req.url,'http://localhost'),admin=url.searchParams.get('admin')==='1';
  if(req.method==='PUT'||admin){if(!await auth.requireAdmin(req,res))return;}
  if(req.method==='GET'){
   const row=await repo.read();const data=admin?row.value:publicPortfolio(row.value);
   const type=url.searchParams.get('type'),id=url.searchParams.get('id');
   if(type||id){if(!['profile','work'].includes(type)||!id)return res.status(400).json({error:'조회 항목을 확인해주세요.'});const item=data[type==='profile'?'profiles':'works'].find(p=>p.id===id);if(!item)return res.status(404).json({error:'공개된 자료를 찾을 수 없습니다.'});}
   return res.json({portfolio:data,...(admin?{revision:row.revision}:{})});
  }
  let data;try{data=auth.body(req);}catch{return res.status(400).json({error:'입력 내용을 확인해주세요.'});}
  if(!validPortfolio(data?.portfolio)||!Number.isSafeInteger(data.revision)||data.revision<0)return res.status(400).json({error:'필수 내용·참여자·게시 동의·사진·영상 주소를 확인해주세요.'});
  const revision=await repo.save(data.portfolio,data.revision);if(revision===null)return res.status(409).json({error:'다른 관리자가 변경했습니다. 입력 내용을 보관하고 최신 자료를 다시 불러와주세요.'});
  return res.json({revision});
 }catch{return res.status(503).json({error:'작품 저장소를 불러오지 못했습니다. 연결과 마이그레이션 적용 상태를 확인해주세요.'});}
};}
module.exports=createHandler();module.exports.createHandler=createHandler;module.exports.repository=repository;
