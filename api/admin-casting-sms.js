const auth = require('./_admin');
const db = require('./_cms-store');
const {uuid} = require('../src/casting/model.cjs');

function createHandler({store = db, requireAdmin = auth.requireAdmin, env = process.env} = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    if (!await requireAdmin(req, res)) return;
    if (req.method !== 'GET') return res.status(405).end();

    const callId = new URL(req.url, 'http://localhost').searchParams.get('callId');
    if (!uuid(callId)) return res.status(400).json({error: '공고를 확인해주세요.'});

    const since = new Date(env.CASTING_SMS_START_AT);
    try {
      const stats = await store.request('/rest/v1/rpc/casting_sms_dashboard', {
        method: 'POST',
        body: JSON.stringify({p_call: callId, p_since: Number.isFinite(+since) ? since.toISOString() : null}),
      });
      return res.json({
        ...stats,
        enabled: env.CASTING_SMS_ENABLED === 'true' && env.CASTING_ALIMTALK_ENABLED !== 'true' && Number.isFinite(+since),
        staffConfigured: Boolean(env.CASTING_SMS_STAFF_PHONES?.trim()),
      });
    } catch {
      return res.status(503).json({error: '발송 현황을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.'});
    }
  };
}
module.exports = createHandler();
module.exports.createHandler = createHandler;
