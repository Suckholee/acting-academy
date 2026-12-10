const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
function buildInstagram(out){
 const root=path.resolve(__dirname,'..');
 for(const name of ['instagram.css','instagram.js','instagram-admin.js'])fs.copyFileSync(path.join(root,'src/instagram',name),path.join(out,name));
 const versioned=name=>'/'+name+'?v='+createHash('sha256').update(fs.readFileSync(path.join(out,name))).digest('hex').slice(0,12);
 const heading='<div class="academy-instagram-heading"><div><p class="academy-instagram-label">/ INSTAGRAM · @KACTSTAR /</p><h2 id="academy-instagram-title">아카데미의 오늘,<br>인스타그램 소식.</h2><p>공식 인스타그램에 올라온 글과 사진, 영상을 만나보세요.</p></div><a class="academy-instagram-profile" href="https://www.instagram.com/kactstar/" target="_blank" rel="noopener noreferrer">@kactstar 인스타그램 ↗</a></div>';
 const body='<div class="academy-instagram-grid" data-instagram-posts></div><p class="academy-instagram-status" role="status"></p><div class="academy-instagram-actions"><button type="button" data-instagram-more hidden>소식 더 보기</button></div>';
 const section=`<section class="academy-instagram" id="academy-instagram" data-instagram-feed data-instagram-limit="3" aria-labelledby="academy-instagram-title" hidden>${heading}${body}</section>`;
 const file=path.join(out,'index.html');let html=fs.readFileSync(file,'utf8');
 const slot=/<section\b[^>]*\bid="academy-reel"[^>]*>[\s\S]*?<\/section>/;
 if(!slot.test(html))throw Error('Academy reel section is missing');
 html=html.replace(/<section\b[^>]*\bid="academy-instagram"[^>]*>[\s\S]*?<\/section>/g,'');
 html=html.replace(slot,match=>match+section).replace(/<link[^>]*href="\/instagram\.css[^" ]*"[^>]*>/g,'').replace(/<script[^>]*src="\/instagram\.js[^" ]*"[^>]*><\/script>/g,'');
 html=html.replace('</head>',`<link rel="stylesheet" href="${versioned('instagram.css')}"></head>`).replace('</body>',`<script defer src="${versioned('instagram.js')}"></script></body>`);
 fs.writeFileSync(file,html);
 fs.mkdirSync(path.join(out,'admin'),{recursive:true});
 fs.writeFileSync(path.join(out,'admin/instagram.html'),`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>인스타그램 자동 게시 | 김정태 배우아카데미</title><link rel="stylesheet" href="${versioned('instagram.css')}"></head><body class="instagram-admin-body"><main class="instagram-admin"><a href="/?admin=1">← 홈페이지 관리</a><h1>인스타그램 자동 게시</h1><p>@kactstar의 글·사진·영상을 홈페이지에 그대로 표시합니다. 홈페이지 방문 시 최대 약 6분 간격으로 확인하며, 연결 유지 작업은 매일 실행합니다.</p><form id="instagram-login" hidden><label>홈페이지 관리자 비밀번호<input type="password" name="password" autocomplete="current-password" required></label><button>로그인</button></form><div id="instagram-settings" hidden><dl id="instagram-connection"></dl><button type="button" id="instagram-sync">지금 동기화</button><details><summary>계정 연결 / 다시 연결</summary><p>Meta 앱에서 @kactstar의 게시물 읽기를 허용한 장기 액세스 토큰을 입력하세요. 인스타그램 비밀번호를 입력하는 곳이 아닙니다.</p><form id="instagram-connect"><label>장기 액세스 토큰<input type="password" name="accessToken" autocomplete="off" required maxlength="4096"></label><button>계정 확인 후 연결</button></form></details></div><p id="instagram-admin-status" role="status"></p><a href="/#academy-instagram">홈페이지 소식 확인 ↗</a></main><script defer src="${versioned('instagram-admin.js')}"></script></body></html>`);
}
module.exports={buildInstagram};
