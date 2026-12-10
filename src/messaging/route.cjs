const {stageById}=require('./reservation-stages.cjs');
function messageRoute(search){
 const params=new URLSearchParams(search),requested=params.get('source');
 const source=params.has('projectId')?'reservation':['casting','consultation'].includes(requested)?requested:'reservation';
 const stage=stageById(params.get('stage'))?params.get('stage'):'invite';
 return {source,projectId:source==='reservation'?params.get('projectId')||'':'',stage,pendingOnly:params.get('pending')==='1',templateId:source==='reservation'?stageById(stage).templateId:source+'-receipt'};
}
module.exports={messageRoute};
