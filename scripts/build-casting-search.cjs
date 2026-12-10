const fs = require('node:fs');
const path = require('node:path');

function buildCastingSearch(out) {
  const robotsPath = path.join(out, 'robots.txt');
  let robots = fs.readFileSync(robotsPath, 'utf8');
  for (const line of ['Disallow: /admin/', 'Disallow: /audition-edit', 'Sitemap: https://www.kactstar.com/auditions-sitemap.xml']) {
    if (!robots.split(/\r?\n/).includes(line)) robots = robots.trimEnd() + '\n' + line + '\n';
  }
  fs.writeFileSync(robotsPath, robots);
  const sitemapPath = path.join(out, 'sitemap.xml');
  let sitemap = fs.readFileSync(sitemapPath, 'utf8');
  if (!sitemap.includes('<loc>https://www.kactstar.com/auditions</loc>')) {
    sitemap = sitemap.replace('</urlset>', '  <url><loc>https://www.kactstar.com/auditions</loc></url>\n</urlset>');
  }
  fs.writeFileSync(sitemapPath, sitemap);
}

module.exports = {buildCastingSearch};
