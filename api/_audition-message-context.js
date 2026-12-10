const {createHash}=require('node:crypto');

function reservationMessageContext(guest,stage,slot,location){
 if(stage==='invite')return guest.token_hash;
 const context=[guest.id,stage,guest.token_hash,guest.revision,guest.slot_id,slot?.starts_at,slot?.ends_at,location];
 return createHash('sha256').update(JSON.stringify(context)).digest('hex');
}

function reservationStageConfirmations(guest,slot,location){
 const confirmations={};
 if(!slot)return confirmations;
 for(const confirmation of guest.message_confirmations||[]){
  const stage=confirmation.stage;
  if(confirmation.context_hash===reservationMessageContext(guest,stage,slot,location)){
   confirmations[stage]=confirmation.confirmed_at;
  }
 }
 return confirmations;
}

module.exports={reservationMessageContext,reservationStageConfirmations};
