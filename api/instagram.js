const {createService}=require('./_instagram');
function createHandler({service=createService()}={}){return async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'지원하지 않는 요청입니다.'});}
 try{
  const result=await service.sync();
  res.setHeader('Cache-Control',result.stale?'no-store':'public, max-age=0, s-maxage=60');
  return res.json(result);
 }catch{res.setHeader('Cache-Control','no-store');return res.status(503).json({error:'인스타그램 소식을 불러오지 못했습니다.',profile:'https://www.instagram.com/kactstar/'});}
};}
module.exports=createHandler();module.exports.createHandler=createHandler;
