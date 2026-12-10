const auth=require('./_admin');
const core=require('./_audition-gmail');
function createHandler({repo=core.repository(),google=core.provider(),env=process.env}={}){return async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='GET'||!env.CRON_SECRET||!auth.equal(req.headers.authorization||'','Bearer '+env.CRON_SECRET))return res.status(401).json({error:'인증이 필요합니다.'});
 try{const projects=await repo.projects(),results=[],deadline=Date.now()+220000;for(const p of projects.slice(0,4)){if(Date.now()>deadline)break;try{results.push({id:p.id,...await core.syncProject(p.id,{repo,google,env,deadline})});}catch{results.push({id:p.id,error:true});}}return res.json({results});}catch{return res.status(503).json({error:'메일 동기화를 완료하지 못했습니다.'});}
};}
module.exports=createHandler();module.exports.createHandler=createHandler;
