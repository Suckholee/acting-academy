const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {parseHTML}=require('linkedom');
test('Instagram build preserves all six interview films and remains idempotent',()=>{
 const out=fs.mkdtempSync(path.join(os.tmpdir(),'academy-interviews-'));
 try{
  fs.copyFileSync('published-source/index.html',path.join(out,'index.html'));
  const {buildInstagram}=require('../scripts/build-instagram.cjs');buildInstagram(out);buildInstagram(out);
  const {document}=parseHTML(fs.readFileSync(path.join(out,'index.html'),'utf8'));
  assert.equal(document.querySelectorAll('#academy-reel').length,1);
  assert.equal(document.querySelectorAll('#academy-instagram').length,1);
  const cards=[...document.querySelectorAll('#academy-reel .video-orbit-card')];assert.equal(cards.length,6);
  assert.equal(new Set(cards.map(c=>c.querySelector('video').getAttribute('src'))).size,6);
  for(const card of cards){assert.equal(card.querySelector('video').getAttribute('preload'),'none');assert(card.querySelector('video').hasAttribute('controls'));assert(card.querySelector('.video-orbit-caption').textContent.trim());assert(!card.querySelector('.video-slot-vertical'));}
 }finally{fs.rmSync(out,{recursive:true,force:true});}
});
