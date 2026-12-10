const auth=require('./_admin');
const members=require('./_member');
const store=require('./_cms-store');
const {emptyPortfolio,portfolioData,validSlot,PHOTO_BYTES,DOCUMENT_BYTES}=require('../src/members/portfolio-model.cjs');

const documents='/rest/v1/academy_member_portfolios';
const files='/rest/v1/academy_member_portfolio_files';
const fileFields='slot,name,mime,updated_at';

function repository(request=store.request){
  return {
    async get(id){
      const [rows,attachments]=await Promise.all([
        request(documents+'?user_id=eq.'+id+'&select=document,revision'),
        request(files+'?user_id=eq.'+id+'&select='+fileFields+'&order=slot.asc')
      ]);
      return {document:rows[0]?.document,revision:rows[0]?.revision||0,attachments};
    },
    async save(id,document,revision){
      const rows=await request(documents+(revision?'?user_id=eq.'+id+'&revision=eq.'+revision:'?on_conflict=user_id'),{
        method:revision?'PATCH':'POST',
        headers:{Prefer:revision?'return=representation':'resolution=ignore-duplicates,return=representation'},
        body:JSON.stringify({user_id:id,document,revision:revision+1,updated_at:new Date().toISOString()})
      });
      return rows[0]?.revision;
    },
    async file(id,slot){
      const rows=await request(files+'?user_id=eq.'+id+'&slot=eq.'+slot+'&select='+fileFields+',content');
      return rows[0];
    },
    async upload(id,slot,file){
      const rows=await request(files+'?on_conflict=user_id,slot&select='+fileFields,{
        method:'POST',
        headers:{Prefer:slot?'resolution=ignore-duplicates,return=representation':'resolution=merge-duplicates,return=representation'},
        body:JSON.stringify({user_id:id,slot,name:file.name,mime:file.mime,content:'\\x'+file.bytes.toString('hex'),updated_at:new Date().toISOString()})
      });
      return rows[0];
    },
    async remove(id,slot){
      await request(files+'?user_id=eq.'+id+'&slot=eq.'+slot,{method:'DELETE'});
    }
  };
}

async function identifyMember(req){
  const user=await members.user(req);
  if(!user)return null;
  return {...await members.profile(user),user_id:user.id,verified:Boolean(user.email_confirmed_at)};
}

function attachment(input,slot){
  const {name,mime,data}=input||{};
  const limit=slot?PHOTO_BYTES:DOCUMENT_BYTES;
  if(typeof name!=='string'||!name.trim()||name.length>150||/[\/\\\p{Cc}]/u.test(name)||
    typeof data!=='string'||data.length>Math.ceil(limit/3)*4||!/^([A-Za-z0-9+/]+={0,2})$/.test(data))return null;
  const bytes=Buffer.from(data,'base64');
  if(!bytes.length||bytes.length>limit||bytes.toString('base64')!==data)return null;
  let matches=false;
  if(slot){
    if(mime==='image/jpeg')matches=/\.jpe?g$/i.test(name)&&bytes.subarray(0,3).equals(Buffer.from([255,216,255]));
    if(mime==='image/png')matches=/\.png$/i.test(name)&&bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
    if(mime==='image/webp')matches=/\.webp$/i.test(name)&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
  }else{
    if(mime==='application/pdf')matches=/\.pdf$/i.test(name)&&bytes.toString('ascii',0,5)==='%PDF-';
    if(mime==='application/vnd.openxmlformats-officedocument.presentationml.presentation'){
      matches=/\.pptx$/i.test(name)&&bytes.subarray(0,4).equals(Buffer.from([80,75,3,4]));
    }
  }
  return matches?{name:name.trim(),mime,bytes}:null;
}

function createHandler({repo=repository(),identify=identifyMember}={}){
  return async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    if(!['GET','PUT','POST','DELETE'].includes(req.method))return res.status(405).json({error:'지원하지 않는 요청입니다.'});
    if(!auth.sameOrigin(req))return res.status(403).json({error:'허용되지 않은 요청입니다.'});
    try{
      const member=await identify(req);
      if(!member||!members.UUID.test(member.user_id))return res.status(401).json({error:'다시 로그인해주세요.'});
      if(member.status!=='active'||!member.consented_at||!member.verified)return res.status(403).json({error:'이메일 인증을 마친 회원이 이용할 수 있습니다.'});
      const id=member.user_id;
      const rawSlot=new URL(req.url,'http://localhost').searchParams.get('slot');
      const slot=rawSlot===null?null:Number(rawSlot);
      if(rawSlot!==null&&(!validSlot(slot)||String(slot)!==rawSlot))return res.status(400).json({error:'첨부 위치를 확인해주세요.'});
      if(req.method==='GET'){
        if(slot===null){
          const result=await repo.get(id);
          return res.json({...result,document:result.document||emptyPortfolio(member.name)});
        }
        const file=await repo.file(id,slot);
        if(!file)return res.status(404).json({error:'첨부 자료를 찾을 수 없습니다.'});
        const content=Buffer.from(file.content.slice(2),'hex');
        res.setHeader('Content-Type',slot?file.mime:'application/octet-stream');
        if(!slot)res.setHeader('Content-Disposition','attachment');
        return res.end(content);
      }
      if(req.method==='DELETE'&&slot!==null){
        await repo.remove(id,slot);
        return res.json({removed:true});
      }
      let input;
      try{input=auth.body(req);}catch{return res.status(400).json({error:'입력 내용을 확인해주세요.'});}
      if(req.method==='PUT'&&slot===null){
        const document=portfolioData(input?.document);
        const revision=input?.revision;
        if(!document||!Number.isInteger(revision)||revision<0||revision>=2147483647)return res.status(400).json({error:'배우 이름, 경력 항목과 영상 주소를 확인해주세요.'});
        const saved=await repo.save(id,document,revision);
        return saved?res.json({revision:saved}):res.status(409).json({error:'다른 창에서 저장했습니다. 작성 내용을 보관한 뒤 새로고침해주세요.'});
      }
      if(req.method==='POST'&&slot!==null){
        const file=attachment(input,slot);
        if(!file)return res.status(400).json({error:slot?'JPG·PNG·WebP 사진의 형식과 크기를 확인해주세요.':'2MB 이하의 PDF 또는 PPTX 파일을 선택해주세요.'});
        const saved=await repo.upload(id,slot,file);
        return saved?res.json({file:saved}):res.status(409).json({error:'다른 창에서 사진을 추가했습니다. 작성 내용을 보관한 뒤 새로고침해주세요.'});
      }
      return res.status(400).json({error:'요청 내용을 확인해주세요.'});
    }catch{
      return res.status(503).json({error:'포트폴리오 저장소에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.'});
    }
  };
}

function demoRepository(){
  const profiles=new Map();
  const assets=new Map();
  const key=(id,slot)=>id+':'+slot;
  return {
    async get(id){
      const attachments=[];
      for(let slot=0;slot<=8;slot++){
        const file=assets.get(key(id,slot));
        if(file){const {content,...metadata}=file;attachments.push(metadata);}
      }
      return {revision:0,...profiles.get(id),attachments};
    },
    async save(id,document,revision){
      if((profiles.get(id)?.revision||0)!==revision)return;
      profiles.set(id,{document,revision:revision+1});
      return revision+1;
    },
    async file(id,slot){return assets.get(key(id,slot));},
    async upload(id,slot,file){
      if(slot&&assets.has(key(id,slot)))return;
      const metadata={slot,name:file.name,mime:file.mime,updated_at:new Date().toISOString()};
      assets.set(key(id,slot),{...metadata,content:'\\x'+file.bytes.toString('hex')});
      return metadata;
    },
    async remove(id,slot){assets.delete(key(id,slot));}
  };
}

module.exports=createHandler();
module.exports.createHandler=createHandler;
module.exports.demoRepository=demoRepository;
