const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {parseHTML} = require('linkedom');
const {createHandler} = require('../api/casting-page');
const {SEED} = require('../src/casting/model.cjs');
const {buildCastingSearch} = require('../scripts/build-casting-search.cjs');

const ids = Array.from({length:5}, (_, i) => `11111111-1111-4111-8111-11111111111${i}`);
const row = (i, document = {}) => ({id:ids[i], created_at:'2026-10-01T00:00:00Z', updated_at:'2026-11-01T00:00:00Z', document:{...SEED,status:'published',opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+3600000).toISOString(),...document}});
async function request(handler, url, method='GET') {
  const res = {code:200, headers:{}, setHeader(k,v){this.headers[k]=v;}, status(n){this.code=n;return this;}, end(body){this.body=body;return this;}};
  await handler({method,url,headers:{host:'localhost'}},res);
  return res;
}

test('public detail has indexable canonical HTML and FAQ data identical to visible answers', async () => {
  const call=row(0), handler=createHandler({repo:{call:async()=>call}});
  const response=await request(handler,'/auditions/'+call.id);
  assert.equal(response.code,200);
  const doc=parseHTML(response.body).document;
  assert.equal(doc.querySelector('link[rel=canonical]').getAttribute('href'),'https://www.kactstar.com/auditions/'+call.id);
  assert.match(doc.querySelector('meta[name=robots]').content,/^index,follow/);
  const graph=JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
  const faq=graph.find(n=>n['@type']==='FAQPage');
  const visible=[...doc.querySelectorAll('#call-guide .casting-answer')].map(n=>({question:n.querySelector('h3').textContent,answer:n.querySelector('p').textContent}));
  assert.equal(visible.length,5);
  assert.deepEqual(faq.mainEntity.map(q=>({question:q.name,answer:q.acceptedAnswer.text})),visible);
  assert.equal(graph[0].publisher['@id'],'https://www.kactstar.com/#academy');
  assert.equal(graph[0].dateModified,call.updated_at);
  const head=await request(handler,'/auditions/'+call.id,'HEAD');
  assert.equal(head.code,200);assert.equal(head.body,'');
});

test('sitemap includes public active and upcoming calls but excludes drafts, expired and invite-only calls', async () => {
  const calls=[row(0),row(1,{opensAt:new Date(Date.now()+60000).toISOString()}),row(2,{status:'draft'}),row(3,{closesAt:new Date(Date.now()-1).toISOString()}),row(4,{accessMode:'invite'})];
  const handler=createHandler({repo:{calls:async()=>calls,call:async id=>calls.find(c=>c.id===id)}});
  const response=await request(handler,'/auditions-sitemap.xml');
  assert.equal(response.code,200);assert.match(response.headers['Content-Type'],/application\/xml/);
  for(const id of ids.slice(0,2))assert(response.body.includes('/auditions/'+id));
  for(const id of ids.slice(2))assert(!response.body.includes(id));
  assert(response.body.includes('<lastmod>2026-11-01T00:00:00Z</lastmod>'));
  assert.equal((await request(handler,'/auditions/'+ids[2])).code,404);
  assert.match((await request(handler,'/auditions/'+ids[3])).body,/noindex,nofollow/);
  assert.equal((await request(handler,'/auditions/'+ids[4])).code,403);
  const failed=await request(createHandler({repo:{calls:async()=>{throw Error('offline');}}}),'/auditions-sitemap.xml');
  assert.equal(failed.code,503);assert.equal(failed.headers['Retry-After'],'300');
});

test('build retains crawler access and existing sitemaps while registering auditions exactly once', () => {
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'casting-search-'));
  try {
    fs.writeFileSync(path.join(out,'robots.txt'),'User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: https://www.kactstar.com/sitemap.xml\nSitemap: https://www.kactstar.com/journal-sitemap.xml\n');
    fs.writeFileSync(path.join(out,'sitemap.xml'),'<urlset><url><loc>https://www.kactstar.com/</loc></url></urlset>');
    buildCastingSearch(out);buildCastingSearch(out);
    const robots=fs.readFileSync(path.join(out,'robots.txt'),'utf8');
    assert.match(robots,/User-agent: \*\nAllow: \//);
    for(const entry of ['Disallow: /api/','Disallow: /admin/','Disallow: /audition-edit','Sitemap: https://www.kactstar.com/sitemap.xml','Sitemap: https://www.kactstar.com/journal-sitemap.xml','Sitemap: https://www.kactstar.com/auditions-sitemap.xml'])assert.equal(robots.split('\n').filter(line=>line===entry).length,1);
    const xml=fs.readFileSync(path.join(out,'sitemap.xml'),'utf8');
    assert.equal((xml.match(/<loc>https:\/\/www.kactstar.com\/auditions<\/loc>/g)||[]).length,1);
    assert(xml.includes('<loc>https://www.kactstar.com/</loc>'));
  } finally {fs.rmSync(out,{recursive:true,force:true});}
});
