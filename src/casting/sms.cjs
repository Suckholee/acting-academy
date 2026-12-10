const ORIGIN = 'https://www.kactstar.com';
const SENDER = '[김정태 배우아카데미]';

function castingSms(job) {
  if (job.eligible !== true || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(job.callId || '')) return null;
  const title = String(job.title || '').replace(/\s+/g, ' ').trim();
  if (!title) return null;

  if (job.kind === 'receipt') {
    return `${SENDER}\n${title} 지원서가 접수되었습니다. 오디션 일정은 확정 후 별도로 안내드립니다.`;
  }
  if (job.kind === 'staff') {
    return `${SENDER}\n${title}에 새 지원서가 접수되었습니다.\n${ORIGIN}/admin/casting?callId=${job.callId}&view=applicants`;
  }
  if (job.kind === 'schedule') {
    const {date, time, room} = job.slot || {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time || '') || !Number.isInteger(room) || room < 1) return null;
    const location = String(job.location || '').replace(/\s+/g, ' ').trim();
    if (!location) return null;
    return `${SENDER}\n${title} 오디션 일정이 확정되었습니다.\n일시 ${date} ${time} (한국 시간)\n장소 ${location}\n심사실 ${room}번`;
  }
  return null;
}

module.exports = {castingSms};
