# 게시글 성과

관리자 → 콘텐츠 관리 → 게시글 성과 (`/admin/article-stats`)에서 공개 연기 노트의 성과를 확인한다. 새 공개 글은 자동으로 목록에 포함된다. 오늘·최근 7일·최근 30일, 글 제목 검색, 글별 상세를 제공한다.

## 수집

2026-11-14 배포부터 동적 `/journal` 및 `/journal/:id`에 방문 수집 로더가 포함된다. 관리자 미리보기·오류 페이지에는 삽입하지 않는다. 기존 공개 도메인/미리보기/iframe 제외와 주소의 쿼리·해시 제거 정책을 유지한다.

`article_open`, `article_time_10s/5s/1s`, `article_read_30s/60s`, `article_depth_25/50/75/100`, `article_consult` 이벤트를 사용한다. 별도 사용자 정보·URL 쿼리·본문·폼 입력값을 추가하지 않고 이벤트의 기본 requestPath로 글을 구분한다. 본문이 보이는 시간, 탭 표시 여부, 60초 비활동 제한을 적용한다. 절전으로 길어진 표본 간격은 제외하고 이동·숨김 때 잔여 정수 초를 전송한다. 카드로 다시 보기와 하단 상담 영역은 본문 읽기 시간에서 제외한다. 기존 일반 구간 체류와 중복 전송하지 않는다.

평균 읽기 시간은 누적 활성 초 / article_open 횟수이다. 읽기·본문 도달 횟수는 사람 수가 아니라 열람 단위이다. 본문 도달률은 해당 이벤트 / article_open이며 완독을 보증하지 않는다. 상담 클릭은 열람당 한 번이며 신청 완료와 구분한다. 과거 누락된 방문은 복원하지 않는다.

## 집계와 접근

API는 모든 요청에서 기존 관리자 인증을 검사한다. Vercel 방문과 이벤트를 공개 글 경로로 제한하고 100행 제한을 피하도록 8개 글씩 조회한다. 기본 한 시간 캐시, 오류/미연결은 1분 재시도 캐시를 적용한다. 출처·Google 키워드는 글 상세에서 조회한다. 조회 실패는 0 대신 null/—로 표시한다. 글별 방문자를 더해서 전체 고유 방문자로 표현하지 않는다.

## Google 검색 연결

서버 전용 `GSC_SERVICE_ACCOUNT_JSON`에 서비스 계정 JSON을, `GSC_SITE_URL`에 `https://www.kactstar.com/`을 설정한다. Search Console API 활성화와 해당 속성의 제한된 사용자 권한이 필요하다. 브라우저에는 비밀값을 전달하지 않는다. OAuth scope는 `webmasters.readonly`로 고정한다. 현재 연결 준비가 남아 있어 미연결 상태를 화면에 표시한다.

Google 웹 검색의 글별 노출·클릭·클릭률·평균 순위 및 상세의 상위 20개 검색어를 조회한다. `dataState: all`로 최근 잠정 수치를 포함하고 태평양 시간 날짜 범위를 별도로 표시한다. 방문은 한국 시간 기준이므로 두 수치 사이의 전환율을 계산하지 않는다. 검색어는 개인정보 보호로 누락될 수 있고 반환되지 않은 글을 미색인으로 단정하지 않는다. 네이버 검색 노출은 연결하지 않았고 원본 관리 링크를 제공한다. 네이버에서 방문한 유입 경로는 Vercel로 확인한다.

## 검수

`node --test tests/article-stats.test.cjs tests/visitor-analytics.test.cjs tests/editorial-preview.test.cjs tests/admin-navigation.test.cjs tests/engagement.test.cjs tests/analytics-refresh.test.cjs`

36개 통과. 운영 API의 100행 제한을 확인하고 배치를 적용했으며 24개 공개 글 조회에 성공했다. Chrome PC·390px 모바일에서 목록·상세·관리자 진입을 확인했다. 운영 검수 방문은 실제 통계에 포함될 수 있다.

Production verification: 2026-11-14, 24 published articles; unauthenticated API returns 401. A single Chrome QA visit reached the administrator aggregates: 97 active seconds, 30s/60s milestones, 100% body depth and one consultation click. This is a QA visit, not an organic reader. Google connection remains pending explicit approval.
