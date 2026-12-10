const sections={applicants:'review',schedule:'schedule',messages:'messages',sms:'sms',report:'report'};
function legacyProjectRoute(query){const section=sections[query.get('view')||query.get('section')];if(!section)return null;const params=new URLSearchParams({section});for(const key of ['callId','role','status'])if(query.get(key))params.set(key,query.get(key));return '/admin/audition-reservations?'+params;}
module.exports={legacyProjectRoute};
