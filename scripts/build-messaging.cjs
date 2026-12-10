const fs=require('node:fs'),path=require('node:path'),esbuild=require('esbuild');
function buildMessaging(out){
 const root=path.resolve(__dirname,'..');
 esbuild.buildSync({entryPoints:[path.join(root,'src/messaging/app.js')],outfile:path.join(out,'messages.js'),bundle:true,platform:'browser',target:'es2020',minify:true});
 fs.copyFileSync(path.join(root,'src/messaging/style.css'),path.join(out,'messages.css'));
 fs.mkdirSync(path.join(out,'admin'),{recursive:true});
 fs.writeFileSync(path.join(out,'admin/messages.html'),'<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><title>문자 보내기 | 김정태 배우아카데미</title><link rel="stylesheet" href="/messages.css"></head><body class="sms-body"><main id="messages-root" class="sms-root"><p role="status">문자 발송 화면을 준비하고 있습니다.</p></main><script defer src="/messages.js"></script></body></html>');
 const apk=path.join(root,'published-source/downloads/kactstar-sms-gateway-v2.0.apk');
 if(fs.existsSync(apk)){fs.mkdirSync(path.join(out,'downloads'),{recursive:true});fs.copyFileSync(apk,path.join(out,'downloads/kactstar-sms-gateway-v2.0.apk'));}
}
module.exports={buildMessaging};
