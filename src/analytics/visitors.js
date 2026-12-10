import {trackAIEntry} from './ai-entry.cjs';
import {inject, track} from '@vercel/analytics';
import {isPublicVisit, sanitizeVisit} from './policy.cjs';
import {startDwellTracking} from './dwell.cjs';
import {browserSource} from './attribution.cjs';
import {startArticleTracking} from './article-tracking.cjs';

if (window.top === window.self && isPublicVisit(window.location.href)) {
  window.kjtEntrySource=browserSource;
  browserSource();
  inject({
    mode: 'production',
    debug: false,
    beforeSend: event => isPublicVisit(window.location.href) ? sanitizeVisit(event) : null,
  });
  trackAIEntry(track,window.location.href,document.referrer);
  if(!startArticleTracking(name=>track(name)))startDwellTracking((name,data)=>track(name,data));
}
