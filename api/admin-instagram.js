const auth=require('./_admin'),{createService}=require('./_instagram');
function createHandler({service=createService(),requireAdmin=(...args)=>auth.requireAdmin(...args)}={}){return async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 if(!await requireAdmin(req,res))return;
 try{
  if(req.method==='GET')return res.json(await service.status());
  if(req.method!=='POST')return res.status(405).json({error:'지원하지 않는 요청입니다.'});
  if(!auth.sameOrigin(req))return res.status(403).json({error:'허용되지 않은 요청입니다.'});
  const body=auth.body(req);
  if(body?.action==='connect'){await service.connect(body.accessToken);return res.json(await service.status());}
  if(body?.action==='sync'){await service.sync(true);return res.json(await service.status());}
  return res.status(400).json({error:'요청을 확인해주세요.'});
 }catch{return res.status(503).json({error:'계정 연결 또는 동기화에 실패했습니다. @kactstar 계정의 연결 권한을 확인해주세요.'});}
};}
module.exports=createHandler();module.exports.createHandler=createHandler;
