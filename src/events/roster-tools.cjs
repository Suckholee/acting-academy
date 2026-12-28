const {strToU8, zipSync} = require('fflate');

// Call only with the visible registrations from the active event. One row per phone
// for general instructions, preserving both dates for a two-session registration.
function recipients(records, sessions) {
  const byPhone = new Map();
  let excluded = 0;
  for (const record of records) {
    const phone = String(record.phone || '').replace(/[ -]/g, '');
    const session = sessions.find(s => s.id === record.sessionId);
    if (record.consent !== true || !session || !/^01[016789]\d{7,8}$/.test(phone)) {
      excluded++;
      continue;
    }
    if (!byPhone.has(phone)) byPhone.set(phone, {phone, names:new Set(), dates:new Set()});
    const contact = byPhone.get(phone);
    contact.names.add(record.name);
    contact.dates.add(session.id);
  }
  const contacts = Array.from(byPhone.values(), row => ({
    phone:row.phone,
    name:Array.from(row.names).join(' / '),
    session:sessions.filter(s => row.dates.has(s.id)).map(s => s.label).join(' / ')
  }));
  return {contacts, excluded};
}

// Only literal strings, including the mobile number. Never evaluate applicant input as formulas.
function xml(value) {
  return String(value).replace(/[\u0000-\u001f\ufffe\uffff]/g, ' ').replace(/_x[\da-f]{4}_/gi, token => '_x005F_' + token.slice(1))
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
function workbook(contacts) {
  const ns = 'http://schemas.openxmlformats.org/';
  const sheets = ns+'spreadsheetml/2006/main';
  const rel = ns+'officeDocument/2006/relationships';
  const types = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const rows = [['수신번호','이름','신청 회차'], ...contacts.map(c => [c.phone, c.name, c.session])];
  const data = rows.map((row,i) => '<row r="'+(i+1)+'">'+row.map((value,j) =>
    '<c r="'+'ABC'[j]+(i+1)+'" t="inlineStr"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>').join('')+'</row>').join('');
  const link = (kind, target) => strToU8('<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/'+kind+'" Target="'+target+'"/></Relationships>');
  return zipSync({
    '[Content_Types].xml':strToU8('<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="'+types+'sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="'+types+'worksheet+xml"/></Types>'),
    '_rels/.rels':link('officeDocument','xl/workbook.xml'),
    'xl/workbook.xml':strToU8('<workbook xmlns="'+sheets+'" xmlns:r="'+rel+'"><sheets><sheet name="특강 안내 문자" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels':link('worksheet','worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml':strToU8('<worksheet xmlns="'+sheets+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="2" width="20" customWidth="1"/><col min="3" max="3" width="58" customWidth="1"/></cols><sheetData>'+data+'</sheetData><autoFilter ref="A1:C'+rows.length+'"/></worksheet>')
  });
}
module.exports = {recipients,workbook};
