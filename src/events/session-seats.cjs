// Fixed IDs are shared by every server instance and persist across secret rotations.
// The primary key, not a "count then insert" check, is the final capacity constraint.
function seatIds(event, sessionId) {
  if (!event.sessionCapacity || !Object.hasOwn(event.sessions, sessionId)) throw Error('invalid_session');
  const day = sessionId.replace(/-/g, '');
  return Array.from({length:event.sessionCapacity}, (_,i) =>
    day + '-ba51-48ee-9d32-90cfc5fa' + String(i+1).padStart(4,'0'));
}
function rosterPath(ids, fields) {
  return '/rest/v1/academy_inquiries?select='+fields+'&id=in.('+ids.join(',')+')';
}
async function availability(store,event,now) {
  return Promise.all(Object.entries(event.sessions).map(async ([id,session])=>{
    const ids=seatIds(event,id), capacity=ids.length;
    if(now() >= Date.parse(session.startsAt)) return {id,state:'closed'};
    const rows=await store.request(rosterPath(ids,'id'));
    if(!Array.isArray(rows) || rows.length>capacity) throw Error('availability');
    // The public form only needs to know whether this date accepts applications.
    return {id,state:rows.length<capacity?'open':'full'};
  }));
}
async function book(store,event,sessionId,record,now) {
  const ids=seatIds(event,sessionId);
  const closes=Date.parse(event.sessions[sessionId].startsAt);
  // The same normalized phone always probes in the same order, even on double taps.
  const first=Number(record.phone.slice(-6))%ids.length;
  const order=ids.slice(first).concat(ids.slice(0,first));
  const path=rosterPath(ids,'id,phone');
  for (let i=0;i<=ids.length;i++) {
    const rows=await store.request(path);
    if(!Array.isArray(rows)) throw Error('roster_unavailable');
    if(now()>=closes) return 'closed';
    if(rows.some(r=>r.phone===record.phone)) return 'duplicate';
    const taken=new Set(rows.map(r=>r.id));
    const id=order.find(key=>!taken.has(key));
    if(!id) return 'full';
    const saved=await store.request('/rest/v1/academy_inquiries?on_conflict=id&select=id',{
      method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},
      body:JSON.stringify({...record,id})
    });
    if(!Array.isArray(saved)) throw Error('unconfirmed');
    if(saved.length===1 && saved[0].id===id) return 'booked';
    if(saved.length) throw Error('unconfirmed');
    // A simultaneous insert claimed this seat. Recheck duplicates before trying another.
  }
  throw Error('retry');
}
module.exports={seatIds,availability,book};
