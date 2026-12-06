// 공지(notices.js)로 RSS 피드(notice/feed.xml)를 만듭니다. 공지를 고친 뒤 한 번 실행하세요.
//   node scripts/build-feed.js
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const ctx = { window: {} };
new Function("window", fs.readFileSync(path.join(root, "notices.js"), "utf8"))(ctx.window);
const notices = (ctx.window.NOTICES || []).slice().sort((a, b) => b.date.localeCompare(a.date));
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const site = "https://ryngame.com";
const rfc822 = d => new Date(d + "T09:00:00+09:00").toUTCString();
const items = notices.map(n => `    <item>
      <title>${esc(n.title)}</title>
      <link>${site}/notice/</link>
      <guid isPermaLink="false">ryngame-notice-${esc(n.date)}-${esc(n.title)}</guid>
      <pubDate>${rfc822(n.date)}</pubDate>
      <category>${esc(n.tag)}</category>
      <description>${esc(n.body.join("\n"))}</description>
    </item>`).join("\n");
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>RYN GAME 공지</title>
    <link>${site}/notice/</link>
    <description>RYN GAME의 게임 업데이트, 점검, 사이트 소식입니다.</description>
    <language>ko</language>
    <atom:link href="${site}/notice/feed.xml" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>
`;
fs.writeFileSync(path.join(root, "notice", "feed.xml"), xml, "utf8");
console.log("feed items:", notices.length);
