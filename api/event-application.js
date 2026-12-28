const crypto = require('node:crypto');
const {isIP} = require('node:net');
const auth = require('./_admin');
const database = require('./_cms-store');
const seats = require('../src/events/session-seats.cjs');
const {novemberEvent, januaryEvent, getEvent, getSession} = require('../src/events/schedule.cjs');
const EVENT = novemberEvent.title;
const TAG = '무료특강 신청';
const {normalizeSource}=require('../src/analytics/attribution.cjs');
const {validateSurvey} = require('../src/events/model.cjs');
function validate(body) {
  if (!body || typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 40) return '이름을 2~40자로 입력해주세요.';
  if (typeof body.phone !== 'string' || !/^01[016789]\d{7,8}$/.test(body.phone.replace(/[ -]/g, ''))) return '휴대전화 번호를 확인해주세요.';
  if (body.consent !== true) return '개인정보 수집·이용에 동의해주세요.';
  if (body.website) return '입력 내용을 확인해주세요.';
  return null;
}
function applicationId(eventId, sessionId, phone) {
  const id = crypto.createHmac('sha256', process.env.ADMIN_SESSION_SECRET)
    .update('event-registration:' + JSON.stringify([eventId, sessionId, phone])).digest().subarray(0, 16);
  id[6] = (id[6] & 0x0f) | 0x80;
  id[8] = (id[8] & 0x3f) | 0x80;
  return id.toString('hex').replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5');
}

function createHandler({store = database, limit, now = () => Date.now()} = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'GET') {
      if (new URL(req.url || '/', 'https://localhost').searchParams.get('eventId') !== januaryEvent.id)
        return res.status(400).json({error:'특강을 확인해주세요.'});
      try {
        if (!store.ready() || !process.env.ADMIN_SESSION_SECRET) throw Error('unavailable');
        return res.status(200).json({sessions:await seats.availability(store,januaryEvent,now)});
      } catch { return res.status(503).json({error:'접수 가능 여부를 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.'}); }
    }
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({error: '지원하지 않는 요청입니다.'}); }
    if (!auth.sameOrigin(req)) return res.status(403).json({error: '허용되지 않은 요청입니다.'});
    let body; try { body = auth.body(req); } catch { return res.status(400).json({error: '입력 내용을 확인해주세요.'}); }
    if (Buffer.byteLength(JSON.stringify(body) || '') > 4096) return res.status(413).json({error: '입력 내용이 너무 깁니다.'});
    const error = validate(body); if (error) return res.status(400).json({error});
    const event = getEvent(body.eventId);
    if (!event) return res.status(400).json({error: '신청할 특강을 확인해주세요.'});
    if (!event.sessions) {
      const surveyError = validateSurvey(body);
      if (surveyError) return res.status(400).json({error: surveyError});
    }
    // Keep the single-date API available to older and cached forms.
    const multiple = Object.hasOwn(body, 'sessionIds');
    const ids = multiple ? body.sessionIds : [body.sessionId];
    if (multiple && (event !== januaryEvent || Object.hasOwn(body,'sessionId') || !Array.isArray(ids)
        || !ids.length || ids.length > Object.keys(event.sessions).length || new Set(ids).size !== ids.length)) {
      return res.status(400).json({error:'신청할 날짜를 다시 선택해 주세요.'});
    }
    if (event.sessions && ids.some(id=>!getSession(event,id))) return res.status(400).json({error:'참석할 날짜를 선택해주세요.'});
    const session = getSession(event, body.sessionId);
    if ((event.closesAt && now() >= Date.parse(event.closesAt)) || now() >= Date.parse(session?.startsAt)) return res.status(410).json({error: '선택하신 무료특강 신청이 마감되었습니다.'});
    if (!store.ready() || !process.env.ADMIN_SESSION_SECRET) return res.status(503).json({error: '온라인 접수를 준비 중입니다. 아직 접수되지 않았습니다. 02-2666-4528로 문의해주세요.'});
    try {
      const ip = process.env.VERCEL ? req.headers['x-vercel-forwarded-for']?.split(',')[0]?.trim() : req.socket?.remoteAddress;
      if (!limit && !isIP(ip || '')) throw Error('ip_unavailable');
      const bucket = crypto.createHmac('sha256', process.env.ADMIN_SESSION_SECRET).update('event-application:' + ip).digest('hex');
      const retry = limit ? await limit(req) : await store.request('/rest/v1/rpc/consume_academy_ai_attempt', {method: 'POST', body: JSON.stringify({p_bucket: bucket})});
      if (!Number.isInteger(retry) || retry < 0) throw Error('limit_unavailable');
      if (retry) { res.setHeader('Retry-After', String(retry)); return res.status(429).json({error: '잠시 후 다시 신청해주세요.'}); }
      const phone = body.phone.replace(/[ -]/g, '');
      if (event === januaryEvent) {
        const reserve=sessionId=>seats.book(store,event,sessionId,{
          name:body.name.trim(),phone,purposes:[TAG],courses:[event.title],consent:true,
          status:'신규',memo:JSON.stringify({eventId:event.id,sessionId}),
          attribution_source:normalizeSource(body.attributionSource)
        },now);
        if (multiple) {
          // Each day has a separate seat pool. A full or unavailable day must never
          // undo another day's reservation or imply that both dates were booked.
          const settled=await Promise.allSettled(ids.map(reserve));
          const results=settled.map((result,index)=>({
            id:ids[index],state:result.status==='fulfilled'?result.value:'unconfirmed'
          }));
          const status=results.some(r=>r.state==='booked')?201:
            results.some(r=>r.state==='duplicate')?200:
            results.some(r=>r.state==='unconfirmed')?503:
            results.some(r=>r.state==='full')?409:410;
          return res.status(status).json({results});
        }
        const state=await reserve(body.sessionId);
        if (state==='booked') return res.status(201).json({message:'선착순 접수가 완료되었습니다.'});
        if (state==='duplicate') return res.status(200).json({message:'이 연락처로 이미 신청한 회차입니다. 추가로 접수되지 않았습니다.'});
        if (state==='full') return res.status(409).json({error:'선택하신 회차는 정원 50명이 모두 찼습니다.'});
        if (state==='closed') return res.status(410).json({error:'선택하신 회차의 접수가 종료되었습니다.'});
        throw Error('unconfirmed');
      }
      const duplicate = session
        ? '해당 연락처로 이 회차의 신청이 접수되어 있습니다. 참석 여부는 개별 안내드립니다.'
        : '해당 연락처로 신청이 접수되어 있습니다. 참석 확정은 접수순으로 개별 안내드립니다.';
      const match = 'courses=cs.' + encodeURIComponent(JSON.stringify([event.title]));
      const existing = await store.request('/rest/v1/academy_inquiries?select=id,memo&phone=eq.' + phone + '&' + match);
      if (existing?.some(row => {
        if (!session) return true;
        try { return JSON.parse(row.memo)?.sessionId === body.sessionId; } catch { return false; }
      })) return res.status(200).json({message: duplicate});

      const memo = session ? {eventId: event.id, sessionId: body.sessionId} : {
        eventId: event.id, gender: body.gender, ageGroup: body.ageGroup, interests: body.interests,
        experience: body.experience, question: (body.question || '').trim()
      };
      const record = {
        id: session ? applicationId(event.id, body.sessionId, phone) : crypto.randomUUID(),
        name: body.name.trim(), phone, purposes: [TAG], courses: [event.title], consent: true,
        status: '신규', memo: JSON.stringify(memo), attribution_source: normalizeSource(body.attributionSource)
      };
      const rows = await store.request('/rest/v1/academy_inquiries' + (session ? '?on_conflict=id' : ''), {
        method: 'POST',
        headers: {Prefer: session ? 'resolution=ignore-duplicates,return=representation' : 'return=representation'},
        body: JSON.stringify(record)
      });
      if (session && Array.isArray(rows) && !rows.length) return res.status(200).json({message: duplicate});
      if (!rows?.[0]?.id) throw Error('not_confirmed');
      return res.status(201).json({message: session
        ? '무료특강 신청이 접수되었습니다. 참석 확정 여부는 신청하신 연락처로 개별 안내드립니다.'
        : '무료특강 신청이 접수되었습니다. 참석 확정은 접수순으로 개별 안내드립니다.'});
    } catch { return res.status(503).json({error: '접수를 확인하지 못했습니다. 잠시 후 다시 시도하거나 02-2666-4528로 문의해주세요.'}); }
  };
}
module.exports = createHandler();
module.exports.createHandler = createHandler;
module.exports.validate = validate;
module.exports.EVENT = EVENT;
module.exports.TAG = TAG;
