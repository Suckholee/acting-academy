const {createService}=require('./_instagram'),{equal}=require('./_admin');
function createHandler({service=createService(),secret=()=>process.env.CRON_SECRET}={}){return async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 if(!secret()||!equal(req.headers.authorization||'','Bearer '+secret()))return res.status(401).json({error:'Unauthorized'});
 try{const result=await service.sync(true);if(result.stale)return res.status(503).json({error:'Sync failed'});return res.json({syncedAt:result.syncedAt,postCount:result.posts.length});}catch{return res.status(503).json({error:'Sync unavailable'});}
};}
module.exports=createHandler();module.exports.createHandler=createHandler;
