const novemberEvent = {
  id: 'kim-jung-tae-20261107',
  title: '11/7 김정태 무료특강',
  capacity: 40,
  closesAt: '2026-11-07T14:00:00+09:00'
};

const decemberEvent = {
  id: 'kim-jung-tae-20261211',
  title: '12/11·12 김정태 무료특강',
  capacity: null,
  closesAt: '2026-12-10T00:00:00+09:00',
  sessions: {
    '2026-12-11': {label: '12월 11일(금) 오후 7시', startsAt: '2026-12-11T19:00:00+09:00'},
    '2026-12-12': {label: '12월 12일(토) 오후 2시', startsAt: '2026-12-12T14:00:00+09:00'}
  }
};

const januaryEvent = {
  id: 'kim-jung-tae-20270111',
  title: '1/11·12 김정태 무료특강',
  capacity: null, sessionCapacity: 50,
  sessions: {
    '2027-01-11': {label:'1월 11일(월) 오후 6시', startsAt:'2027-01-11T18:00:00+09:00', topic:'배우의 이해'},
    '2027-01-12': {label:'1월 12일(화) 오후 6시', startsAt:'2027-01-12T18:00:00+09:00', topic:'배우의 표현과 기술'}
  }
};

function getEvent(id = novemberEvent.id) {
  return [novemberEvent, decemberEvent, januaryEvent].find(event => event.id === id);
}

function getSession(event, id) {
  return event.sessions && typeof id === 'string' && Object.hasOwn(event.sessions, id)
    ? event.sessions[id]
    : undefined;
}

module.exports = {novemberEvent, decemberEvent, januaryEvent, getEvent, getSession};
