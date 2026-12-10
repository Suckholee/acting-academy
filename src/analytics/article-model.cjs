const ARTICLE_PATH=/^\/journal\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const EVENTS=['article_open','article_read_30s','article_read_60s','article_depth_25','article_depth_50','article_depth_75','article_depth_100','article_consult','article_time_10s','article_time_5s','article_time_1s'];
const TIME_EVENTS={article_time_10s:10,article_time_5s:5,article_time_1s:1};
const PERIODS={today:1,'7d':7,'30d':30};
// Set to the first production release of the article collector. Earlier visits
// were not recorded; never imply a historical zero or reconstruct those visits.
const ENABLED_AT='2026-11-14T00:56:43Z';
module.exports={ARTICLE_PATH,EVENTS,TIME_EVENTS,PERIODS,ENABLED_AT};
