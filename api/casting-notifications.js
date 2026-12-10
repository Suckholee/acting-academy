const {authorized}=require('./casting-maintenance');
const {deliver}=require('./_casting-notifications');

module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='GET')return res.status(405).end();
 if(!authorized(req.headers.authorization,process.env.CRON_SECRET))return res.status(401).json({error:'Unauthorized'});
 try{return res.json(await deliver());}
 catch{return res.status(503).json({error:'Casting notification processing unavailable'});}
};
