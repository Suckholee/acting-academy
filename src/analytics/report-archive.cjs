// Only aggregate data. Never grant a browser direct access to the bucket.
const bucket='academy-traffic-reports';
function archive(storage){
 async function open(create){
  if(!storage){
   const {createClient}=require('@supabase/supabase-js');
   storage=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,
    {auth:{persistSession:false,autoRefreshToken:false}}).storage;
  }
  let result=await storage.getBucket(bucket);
  if(!result.data&&create){
   await storage.createBucket(bucket,{public:false,fileSizeLimit:262144,allowedMimeTypes:['application/json']});
   result=await storage.getBucket(bucket);
  }
  if(result.error||result.data?.public!==false)throw Error('private_storage_unavailable');
  return storage.from(bucket);
 }
 return {
  async read(day,days){
   const container=await open(false);
   const {data,error}=await container.download(days+'/'+day+'.json');
   if(error||!data)return null;
   const r=JSON.parse(await data.text());
   if(r.day!==day||r.days!==days||r.live||r.partial||!Number.isSafeInteger(r.visitors))return null;
   return r;
  },
  async save(r){
   if(r.live||r.partial||process.env.VERCEL_ENV==='preview')return false;
   const container=await open(true);
   const {error}=await container.upload(r.days+'/'+r.day+'.json',Buffer.from(JSON.stringify(r)),
    {contentType:'application/json',cacheControl:'0',upsert:true});
   return !error;
  },
  async list(days){
   const container=await open(false);
   const {data,error}=await container.list(String(days),{limit:90,sortBy:{column:'name',order:'desc'}});
   if(error)throw error;
   return data.filter(f=>/^\d{4}-\d\d-\d\d\.json$/.test(f.name)).map(f=>f.name.slice(0,10));
  }
 };
}
module.exports={archive};
