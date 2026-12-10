const {test}=require('node:test'),assert=require('node:assert/strict');
const {youtubeEmbedUrl}=require('../src/casting/video-url.cjs');
const {withReceiptTime}=require('../src/reservations/receipt-time.cjs');
test('YouTube watch, short, shorts, live and embed URLs use a fixed player host',()=>{
 for(const url of ['https://www.youtube.com/watch?v=M7lc1UVf-VE&feature=share','https://youtu.be/M7lc1UVf-VE?si=x','https://m.youtube.com/shorts/M7lc1UVf-VE','https://youtube.com/live/M7lc1UVf-VE','https://www.youtube-nocookie.com/embed/M7lc1UVf-VE'])assert.equal(youtubeEmbedUrl(url),'https://www.youtube-nocookie.com/embed/M7lc1UVf-VE?playsinline=1&rel=0');
 for(const url of ['https://youtube.com.evil.test/watch?v=M7lc1UVf-VE','javascript:alert(1)','https://youtube.com/playlist?list=x','https://youtube.com/watch?v=invalid','https://youtube.com@evil.test/watch?v=M7lc1UVf-VE','https://vimeo.com/123'])assert.equal(youtubeEmbedUrl(url),null);
});
test('roster import and booking timestamps never become application time',()=>{
 const row=withReceiptTime({created_at:'2026-11-17T04:00:00Z',booked_at:'2026-11-17T05:00:00Z'});assert.equal(row.applied_at,null);
 assert.equal(withReceiptTime({application:{created_at:'2026-11-16'}}).applied_at,null);
});
test('website uses submitted time; Gmail uses receipt time instead of generated application time',()=>{
 const website=withReceiptTime({id:'a',created_at:'2026-11-17T04:00:00Z',application:{created_at:'2026-11-13T08:29:53Z'}});assert.equal(website.applied_at,'2026-11-13T08:29:53.000Z');assert.equal(website.applied_at_source,'casting');assert(!('application' in website));
 const gmail=withReceiptTime({application:{source:'gmail',created_at:'2026-11-17T04:00:00Z',receivedAt:'2026-11-12T01:02:03+09:00'}});assert.equal(gmail.applied_at,'2026-11-11T16:02:03.000Z');assert.equal(gmail.applied_at_source,'gmail');
 assert.equal(withReceiptTime({application:{source:'gmail',created_at:'2026-11-17T04:00:00Z'}}).applied_at,null);
});
test('accepted source records yield earliest receipt, pending mail is excluded',()=>{
 const result=withReceiptTime({application:{created_at:'2026-11-13T08:29:53Z'},mail:[{status:'review',received_at:'2026-11-01T00:00:00Z'},{status:'imported',received_at:'2026-11-12T08:29:53Z'}]});assert.equal(result.applied_at,'2026-11-12T08:29:53.000Z');assert(!('mail' in result));
 assert.equal(withReceiptTime({inquiry:{created_at:'2026-11-10T01:02:03Z'}}).applied_at_source,'consultation');
});
