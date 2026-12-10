const fs=require('node:fs'),path=require('node:path'),esbuild=require('esbuild');
const {createHash}=require('node:crypto');
function buildReservations(out,{guestOnly=false}={}){
 const root=path.resolve(__dirname,'..');fs.mkdirSync(path.join(out,'admin'),{recursive:true});
 for(const type of guestOnly?['guest']:['admin','guest']){
  let script='reservations-'+type+'.js';
  esbuild.buildSync({entryPoints:[path.join(root,'src/reservations/'+type+'.js')],outfile:path.join(out,script),bundle:true,platform:'browser',target:'es2020',minify:true});
  if(type==='guest'){
   const bundle=fs.readFileSync(path.join(out,script));
   const hash=createHash('sha256').update(bundle).digest('hex').slice(0,16);
   script='reservations-guest-'+hash+'.js';
   fs.writeFileSync(path.join(out,script),bundle);
  }
  const admin=type==='admin',title=admin?'오디션 예약 관리':'오디션 시간 예약';
  fs.writeFileSync(path.join(out,admin?'admin/audition-reservations.html':'audition-reservation.html'),`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><meta name="referrer" content="no-referrer"><title>${title} | 김정태 배우아카데미</title>${admin?'<link rel="stylesheet" href="/messages.css"><link rel="stylesheet" href="/casting.css">':''}<link rel="stylesheet" href="/reservations.css"></head><body class="reservation-page"><main id="reservation-${type}" class="reservation-root ${admin?'':'reservation-guest'}"></main><script defer src="/${script}"></script></body></html>`);
 }
 fs.copyFileSync(path.join(root,'src/reservations/style.css'),path.join(out,'reservations.css'));
}
module.exports={buildReservations};
