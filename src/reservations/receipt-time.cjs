// Receipt time comes from the source, never from the roster import timestamp.
function withReceiptTime(guest){
 const {application,inquiry,mail,...record}=guest,candidates=[];
 const add=(value,source)=>{if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)&&Number.isFinite(Date.parse(value)))candidates.push({at:new Date(value).toISOString(),source});};
 if(application){if(application.source==='gmail')add(application.receivedAt,'gmail');else add(application.created_at,'casting');}
 if(inquiry)add(inquiry.created_at,'consultation');
 for(const message of mail||[])if(message.status==='imported')add(message.received_at,'gmail');
 candidates.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
 return {...record,applied_at:candidates[0]?.at||null,applied_at_source:candidates[0]?.source||null};
}
module.exports={withReceiptTime};
