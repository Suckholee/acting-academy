import translations from './translations.json';

const normalize = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

export function translate(language, value, ...values) {
  if (Array.isArray(value) && Object.hasOwn(value, 'raw')) {
    return value.map((part, index) => translate(language, part) + (index < values.length ? translate(language, values[index]) : '')).join('');
  }
  if (typeof value !== 'string' || language === 'ko') return value;

  const key = normalize(value);
  const entry = translations[key];

  if (entry && entry[language]) {
    const matchStart = value.match(/^\s*/)?.[0] || '';
    const matchEnd = value.match(/\s*$/)?.[0] || '';
    return matchStart + entry[language] + matchEnd;
  }

  // Fallback to English if Japanese or Chinese is missing
  if (entry && entry.en && language !== 'en') {
    const matchStart = value.match(/^\s*/)?.[0] || '';
    const matchEnd = value.match(/\s*$/)?.[0] || '';
    return matchStart + entry.en + matchEnd;
  }

  const months = key.match(/^(.*?) · (\d+)개월$/);
  if (months) {
    const n = Number(months[2]);
    return translate(language, months[1]) + ' · ' + ({en: n + (n === 1 ? ' month' : ' months'), ja: n + 'か月', zh: n + '个月'})[language];
  }
  const money = key.match(/^([\d,]+)원$/);
  if (money) return ({en: 'KRW ' + money[1], ja: money[1] + 'ウォン', zh: money[1] + '韩元'})[language];
  const calculation = key.match(/^월 ([\d,]+원) × (\d+)개월(?: − 10% 할인 ([\d,]+원))?$/);
  if (calculation) {
    const rate = translate(language, calculation[1]);
    const months = calculation[2];
    const discount = calculation[3] && translate(language, calculation[3]);
    return ({
      en: rate + '/month × ' + months + (months === '1' ? ' month' : ' months') + (discount ? ' − 10% discount (' + discount + ')' : ''),
      ja: '月額' + rate + ' × ' + months + 'か月' + (discount ? ' − 10%割引（' + discount + '）' : ''),
      zh: '每月' + rate + ' × ' + months + '个月' + (discount ? ' − 10%折扣（' + discount + '）' : ''),
    })[language];
  }
  const preferred = key.match(/^희망 시간: (.+)$/);
  if (preferred) return translate(language, '희망 시간:') + ' ' + preferred[1].split(' / ').map(slot => translate(language,slot)).join(' / ');
  return value;
}
