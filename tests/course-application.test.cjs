const {test}=require('node:test'),assert=require('node:assert/strict');
const {createHandler}=require('../api/course-application');
const body={name:'테스트',phone:'010-1234-5678',course:'camera',consent:true};
function response(){return {code:200,setHeader(){},status(n){this.code=n;return this;},json(data){this.data=data;return this;}};}
function req(data=body){return {method:'POST',headers:{origin:'https://example.com',host:'example.com'},body:data};}
async function run(store,data=body,limit=async()=>0){const previous=process.env.ADMIN_SESSION_SECRET;process.env.ADMIN_SESSION_SECRET='test-only-secret';try{const res=response();await createHandler({store,limit})(req(data),res);return res;}finally{if(previous===undefined)delete process.env.ADMIN_SESSION_SECRET;else process.env.ADMIN_SESSION_SECRET=previous;}}
test('valid application saves only approved fields and confirms storage',async()=>{let saved;const r=await run({ready:()=>true,request:async(route,options)=>{if(options.method==='POST'){saved=JSON.parse(options.body);return [{id:saved.id}];}return null;}});assert.equal(r.code,201);assert.equal(saved.phone,'01012345678');assert.deepEqual(saved.purposes,['수강 신청']);assert.equal(saved.status,'신규');});
test('consent and supplied course are validated before storage',async()=>{for(const invalid of [{...body,consent:false},{...body,course:'bad'},{...body,phone:'123'}]){const r=await run({ready:()=>true,request:()=>assert.fail()},invalid);assert.equal(r.code,400);}});
test('failed storage never returns success',async()=>{const r=await run({ready:()=>true,request:async()=>{throw Error('offline');}});assert.equal(r.code,503);assert(!r.data.id);});
test('rate limited submissions never write records',async()=>{const r=await run({ready:()=>true,request:()=>assert.fail()},body,async()=>60);assert.equal(r.code,429);});

test('instagram answers are validated and included in the private record',async()=>{let saved;const r=await run({ready:()=>true,request:async(route,options)=>{saved=JSON.parse(options.body);return [{id:saved.id}];}},{...body,purpose:'취미·입문',region:'서울',source:'instagram'});assert.equal(r.code,201);assert(saved.purposes.includes('취미·입문'));assert.match(saved.memo,/인스타그램/);assert.match(saved.memo,/서울/);});
test('name and phone alone work for website and Instagram without inventing a course',async()=>{for(const source of ['website','instagram']){let saved;const r=await run({ready:()=>true,request:async(route,options)=>{saved=JSON.parse(options.body);return [{id:saved.id}];}},{name:body.name,phone:body.phone,consent:true,source});assert.equal(r.code,201);assert.deepEqual(saved.courses,['상담 후 선택']);assert.deepEqual(saved.purposes,['수강 신청']);}});
test('confirmed consultation saves the validated first platform without raw URLs',async()=>{
 for(const [input,expected]of [['facebook','facebook'],['https://facebook.com/private?phone=secret','unknown']]){
  let saved;const r=await run({ready:()=>true,request:async(route,options)=>{saved=JSON.parse(options.body);return[{id:saved.id}];}},{...body,attributionSource:input});
  assert.equal(r.code,201);assert.equal(saved.attribution_source,expected);assert.doesNotMatch(JSON.stringify(saved),/phone=secret|facebook.com/);
 }
});

test('every existing course ID saves the current public course name',async()=>{
 for(const course of require('../content/courses.json')){
  let saved;const result=await run({ready:()=>true,request:async(route,options)=>{saved=JSON.parse(options.body);return[{id:saved.id}];}},{...body,course:course.id});
  assert.equal(result.code,201);assert.deepEqual(saved.courses,[course.title]);
 }
});

test('optional birth date persists only when supplied and rejects nonexistent dates',async()=>{
 let saved;
 const store={ready:()=>true,request:async(route,options)=>{saved=JSON.parse(options.body);return [{id:saved.id}];}};
 assert.equal((await run(store,{...body,birthDate:'2000-02-29'})).code,201);
 assert.equal(saved.birth_date,'2000-02-29');
 assert.equal((await run({ready:()=>true,request:()=>assert.fail()},{...body,birthDate:'2001-02-29'})).code,400);
});
