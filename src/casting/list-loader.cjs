// Keep each request bounded while automatically consuming every result page.
async function loadApplicantPages(fetchPage, {isActive = () => true, onPage = () => {}} = {}) {
 const rows = [], ids = new Set();
 let total;
 while (isActive()) {
  const page = await fetchPage(rows.length);
  if (!isActive()) return null;
  // The combined initial query uses one extra row to detect whether more results exist.
  const initialSlice=rows.length===0&&page.total===null&&page.hasMore===true;
  if ((!initialSlice&&(!Number.isInteger(page.total)||page.total<0))||!Array.isArray(page.applications)||initialSlice&&!page.applications.length) throw Error('명단을 불러오지 못했습니다. 다시 시도해주세요.');
  if (total !== undefined && page.total !== total) throw Error('불러오는 중 지원자 명단이 변경되었습니다. 새로고침해주세요.');
  if (!initialSlice) total = page.total;
  const batchIds = new Set();
  for (const row of page.applications) {
   if (!row.id || ids.has(row.id) || batchIds.has(row.id)) throw Error('불러오는 중 지원자 명단이 변경되었습니다. 새로고침해주세요.');
   batchIds.add(row.id);
  }
  if (rows.length + page.applications.length > total || (!page.applications.length && rows.length < total)) throw Error('전체 명단을 불러오지 못했습니다. 다시 시도해주세요.');
  batchIds.forEach(id => ids.add(id));
  rows.push(...page.applications);
  onPage(page.applications, rows.length, total??null);
  if (rows.length === total) return rows;
 }
 return null;
}
module.exports = {loadApplicantPages};
