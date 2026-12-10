const test=require('node:test'),assert=require('node:assert/strict');const registry=require('../content/editor-registry.json');const {catalog,encode,decode,validatePages,publicPages}=require('../src/published-editor/collection-model.cjs');const {valid}=require('../api/site-content');
function record(module,id='item-one'){return {id,template:module.id,visible:true,values:Object.fromEntries(module.fields.map(f=>[f.id,f.defaultValue])),category:'',detail:module.collectionKind==='press'?'https://example.org/news/123':''};}
test('every supported collection uses an existing fixed template and survives order/delete/restore serialization',()=>{
 for(const def of catalog){const module=Object.values(registry.modules).find(m=>m.collectionKind===def.kind);assert.ok(module,def.kind);const a=record(module),b=record(module,'item-two');const entries=encode(def.kind+'-1',[b,a]);const pages={['/collections/'+def.kind+'-1']:entries};assert.ok(valid(pages),def.kind);assert.deepEqual(decode(entries,registry.modules,def),[b,a]);assert.equal(decode(encode(def.kind+'-1',[a]),registry.modules,def).length,1);assert.equal(decode(encode(def.kind+'-1',[]),registry.modules,def).length,0);assert.deepEqual(decode(entries,registry.modules,def),[b,a]);}
});
test('forged templates, extra fields, unsafe media and invalid collection records are rejected on the server',()=>{
 const def=catalog[0],module=Object.values(registry.modules).find(m=>m.collectionKind===def.kind),a=record(module);const wrap=r=>({'/collections/faq-1':encode('faq-1',[r])});assert.equal(validatePages(wrap({...a,template:'__proto__'}),registry.modules),false);assert.equal(valid(wrap({...a,values:{...a.values,css:'body{display:none}'}})),false);assert.equal(valid(wrap({...a,detail:'javascript:alert(1)'})),false);assert.equal(valid({'/collections/unknown-1':encode('unknown-1',[a])}),false);assert.throws(()=>encode('faq-1',Array(101).fill(a)));
 const review=Object.values(registry.modules).find(m=>m.collectionKind==='reviews'),r=record(review),image=review.fields.find(f=>f.type==='image');r.values[image.id]='javascript:alert(1)';assert.equal(valid({'/collections/reviews-1':encode('reviews-1',[r])}),false);
});
test('unpublished content and its old field overrides are excluded from public CMS responses',()=>{
 const module=Object.values(registry.modules).find(m=>m.collectionKind==='faq'),hidden={...record(module),visible:false};hidden.values[module.fields[0].id]='비공개 질문';const entry={key:module.fields[0].key,type:'text',value:'비공개 질문'};const pages={'/faq':[entry],'/collections/faq-1':encode('faq-1',[hidden])};const exposed=publicPages(pages,registry.modules);assert.equal(decode(exposed['/collections/faq-1'],registry.modules,catalog[0]).length,0);assert.deepEqual(exposed['/faq'],[]);assert.ok(!JSON.stringify(exposed).includes('비공개 질문'));assert.equal(pages['/faq'].length,1);assert.equal(decode(pages['/collections/faq-1'],registry.modules,catalog[0]).length,1);
});
test('a published item needs a title while a new private draft may remain empty',()=>{
 const module=Object.values(registry.modules).find(m=>m.collectionKind==='faq'),r=record(module),title=module.fields.find(f=>f.id.startsWith('summary-'));r.values[title.id]='';assert.equal(valid({'/collections/faq-1':encode('faq-1',[r])}),false);r.visible=false;assert.equal(valid({'/collections/faq-1':encode('faq-1',[r])}),true);
});

test('press collection preserves article details and accepts only complete public HTTPS links', () => {
 const def=catalog.find(item=>item.kind==='press');
 const module=Object.values(registry.modules).find(item=>item.collectionKind==='press');
 const article=record(module);
 const wrap=entry=>({'/collections/press-1':encode('press-1',[entry])});
 assert.ok(valid(wrap(article)));
 for(const detail of ['', 'javascript:alert(1)', 'http://example.org/article', 'https://user:pass@example.org/article', '/trainers/kjt']){
  assert.equal(valid(wrap({...article, detail})), false);
 }
 for(const values of [{publisher:''}, {'published-date':'2026-11-31'}, {'h2-1':''}]){
  assert.equal(valid(wrap({...article, values:{...article.values,...values}})), false);
 }
 const draft=wrap({...article, visible:false, detail:''});
 assert.ok(valid(draft));
 assert.deepEqual(decode(publicPages(draft,registry.modules)['/collections/press-1'],registry.modules,def), []);
});

test('legacy press entries retain their original fields and gain a compatible gallery cover', () => {
 const def=catalog.find(item=>item.kind==='press');
 const module=Object.values(registry.modules).find(item=>item.collectionKind==='press');
 const cover=module.fields.find(field=>field.id==='cover');
 const legacy=record(module,'item-base-'+module.legacyId);
 delete legacy.values.cover;
 const extra=record(module,'item-other');
 delete extra.values.cover;
 const entries=encode('press-1',[legacy,extra]);
 assert.ok(valid({'/collections/press-1':entries}));
 const [builtIn,custom]=decode(entries,registry.modules,def);
 assert.deepEqual(builtIn.values,{...legacy.values,cover:cover.defaultValue});
 assert.deepEqual(custom.values,{...extra.values,cover:'/assets/press/academy.jpg'});
 const unsafe={...custom,values:{...custom.values,cover:'javascript:alert(1)'}};
 assert.equal(valid({'/collections/press-1':encode('press-1',[unsafe])}),false);
});

test('the press page has a parseable gallery stylesheet and an image for every seeded article', () => {
 const fs=require('node:fs');
 const {parseHTML}=require('linkedom');
 const doc=parseHTML(fs.readFileSync('published-source/press.html','utf8')).document;
 const css=[...doc.querySelectorAll('head link[rel="stylesheet"]')].find(link=>link.getAttribute('href').startsWith('/press.css'));
 assert.equal(css?.getAttribute('href'),'/press.css?v=gallery-20261130');
 assert.ok(doc.querySelector('head script[src="/mobile-header.js"]'));
 const cards=[...doc.querySelectorAll('.press-list .press-card')];
 assert.equal(cards.length,2);
 const covers=new Set(cards.map(card=>card.querySelector('img[data-editor-field="cover"]').getAttribute('src')));
 assert.equal(covers.size,cards.length);
 for(const cover of covers) assert.ok(fs.statSync('published-source'+cover).size>0);
});
