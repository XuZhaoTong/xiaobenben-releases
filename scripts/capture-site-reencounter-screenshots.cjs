const { chromium } = require("playwright");
const sharp = require("sharp");
const { mkdir, readFile } = require("node:fs/promises");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const outputDir = path.join(root, "docs", "assets");
const artifactDir = path.join(root, "artifacts", "site-reencounter-screenshots");
const localeSlugs = { "zh-CN": "zh-cn", "zh-TW": "zh-tw", en: "en", "ko-KR": "ko", "vi-VN": "vi", "pt-BR": "pt-br", "ja-JP": "ja" };
const players = [
  { name: "SamplePlayerC#10003", team: "ally", champion: "Jinx", likes: 1, dislikes: 0, historyCount: 1 },
  { name: "SamplePlayerD#10004", team: "ally", champion: "Senna", likes: 0, dislikes: 0, historyCount: 0 },
  { name: "SamplePlayerE#10005", team: "ally", champion: "LeeSin", likes: 0, dislikes: 0, historyCount: 0 },
  { name: "SamplePlayerF#10006", team: "ally", champion: "Thresh", likes: 0, dislikes: 0, historyCount: 0 },
  { name: "SamplePlayerA#10001", team: "enemy", champion: "Talon", likes: 5, dislikes: 5, historyCount: 10 },
  { name: "SamplePlayerB#10002", team: "enemy", champion: "Riven", likes: 0, dislikes: 1, historyCount: 1 },
  { name: "SamplePlayerG#10007", team: "enemy", champion: "Ahri", likes: 0, dislikes: 1, historyCount: 1 },
  { name: "SamplePlayerH#10008", team: "enemy", champion: "Lux", likes: 1, dislikes: 0, historyCount: 1 },
  { name: "SamplePlayerI#10009", team: "enemy", champion: "Teemo", likes: 0, dislikes: 0, historyCount: 0 },
];
const labels = {
  "zh-CN": { app: "小本本", now: "刚刚", up: "夯", down: "拉", notes: "10 条评价", match: "对局", openHint: "需要时按 Win+G 查看，无需固定。" },
  "zh-TW": { app: "小本本", now: "剛剛", up: "讚", down: "踩", notes: "10 筆評價", match: "對局", openHint: "需要時按 Win+G 查看，不必固定。" },
  en: { app: "XiaoBenBen", now: "now", up: "Good", down: "Avoid", notes: "10 notes", match: "Match", openHint: "Open with Win+G when needed; pinning is optional." },
  "ko-KR": { app: "XiaoBenBen", now: "지금", up: "좋음", down: "피함", notes: "메모 10개", match: "경기", openHint: "필요할 때 Win+G로 열 수 있으며 고정은 선택 사항입니다." },
  "vi-VN": { app: "XiaoBenBen", now: "bây giờ", up: "Tốt", down: "Tránh", notes: "10 ghi chú", match: "Trận", openHint: "Mở bằng Win+G khi cần; không bắt buộc ghim." },
  "pt-BR": { app: "XiaoBenBen", now: "agora", up: "Bom", down: "Evitar", notes: "10 notas", match: "Partida", openHint: "Abra com Win+G quando precisar; fixar é opcional." },
  "ja-JP": { app: "XiaoBenBen", now: "たった今", up: "良い", down: "避ける", notes: "10件", match: "試合", openHint: "必要なとき Win+G で開き、固定は任意です。" },
};

const escapeHtml = (value = "") => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

async function dataUrl(filePath) {
  const extension = path.extname(filePath).slice(1).replace("jpg", "jpeg");
  return `data:image/${extension};base64,${(await readFile(filePath)).toString("base64")}`;
}

function frame(content, width, height) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}html,body{margin:0;width:${width}px;height:${height}px;overflow:hidden;font-family:"Segoe UI","Microsoft YaHei UI","Noto Sans",sans-serif;color:#f5eddd;background:#070b11}body{display:grid;place-items:center}
    ${content.css}
  </style></head><body>${content.html}</body></html>`;
}

function reminderMarkup(copy, logo) {
  return frame({ css: `
    body{background:transparent}
    .toast{width:364px;height:168px;border:1px solid rgba(255,255,255,.1);border-radius:8px;background:#252525;box-shadow:0 16px 38px rgba(0,0,0,.46);color:#fff;overflow:hidden}
    .attribution{height:42px;display:flex;align-items:center;gap:8px;padding:8px 8px 7px 12px;color:#e5e5e5;font-size:12px;line-height:1}
    .attribution img{width:18px;height:18px;object-fit:contain}.app{font-weight:400}.time{margin-left:auto;color:#bcbcbc}.control{display:grid;place-items:center;width:28px;height:28px;border-radius:4px;color:#ddd;font-family:"Segoe UI Symbol","Segoe UI",sans-serif;font-size:17px}.ellipsis{padding-bottom:8px;font-weight:700;letter-spacing:1px}.close{font-size:18px;font-weight:300}
    .visual{padding:8px 16px 15px}.title{font-size:15px;font-weight:600;line-height:21px}.body{margin-top:5px;color:#f1f1f1;font-size:14px;line-height:22px;white-space:pre-line}
  `, html: `<article class="toast"><div class="attribution"><img src="${logo}" alt=""><span class="app">小本本</span><span class="time">${escapeHtml(copy.now)}</span><span class="control ellipsis">...</span><span class="control close">&times;</span></div><div class="visual"><div class="title">${escapeHtml(copy.toastTitle)}</div><div class="body">${escapeHtml(copy.toastPlayer)}</div></div></article>` }, 460, 230);
}

function gamebarMarkup(copy, portraits, localeLabels, logo) {
  const orderedPlayers = [...players].sort((left, right) => {
    const teamOrder = Number(left.team === "enemy") - Number(right.team === "enemy");
    if (teamOrder !== 0) return teamOrder;
    if (left.historyCount !== right.historyCount) return right.historyCount - left.historyCount;
    return left.name.localeCompare(right.name, "en");
  });
  const selectedIndex = orderedPlayers.findIndex((player) => player.name === "SamplePlayerA#10001");
  const rows = orderedPlayers.map((player, index) => {
    const team = player.team === "ally" ? copy.own : copy.enemy;
    const displayName = index === selectedIndex ? copy.selected : player.name === "SamplePlayerB#10002" ? copy.secondary : player.name;
    const likesClass = player.likes > 0 ? "positive" : "muted";
    const dislikesClass = player.dislikes > 0 ? "negative" : "muted";
    return `<div class="player ${index === selectedIndex ? "selected" : ""}"><img src="${portraits[player.champion]}" alt=""><div class="identity"><strong>${escapeHtml(displayName)}</strong><span>${escapeHtml(team)}</span></div><div class="stats"><b class="${likesClass}">${player.likes}</b><span> ${escapeHtml(localeLabels.up)} · </span><b class="${dislikesClass}">${player.dislikes}</b><span> ${escapeHtml(localeLabels.down)}</span></div></div>`;
  }).join("");
  const notes = copy.notes ?? [copy.note, copy.note, copy.note];
  return frame({ css: `
    body{background:transparent}.widget{width:680px;height:580px;border:1px solid #42464d;border-radius:8px;background:#080c12;box-shadow:0 26px 70px rgba(0,0,0,.58);overflow:hidden}
    .gamebar-title{height:44px;display:flex;align-items:center;padding:0 11px 0 14px;background:#292c31;color:#f5f5f5;font-size:13px}.gamebar-title img{width:18px;height:18px;margin-right:8px;object-fit:contain}.gamebar-title .window-actions{display:flex;align-items:center;gap:4px;margin-left:auto;color:#d8dde2}.gamebar-title .window-actions span{display:grid;place-items:center;width:28px;height:28px;border-radius:4px}.pin{font-family:"Segoe MDL2 Assets";font-size:15px}.x{font-size:18px}
    .surface{height:536px;padding:14px;background:#080c12}.app-head h1{margin:0;color:#fff5d8;font-size:21px;line-height:25px}.app-head p{margin:2px 0 0;color:#afc0ce;font-size:12px}.divider{height:1px;margin:12px 0 10px;background:#6db99046}
    .content{display:grid;grid-template-columns:270px 12px minmax(0,1fr);height:412px}.roster{grid-column:1;min-width:0}.roster h2{height:18px;margin:0;color:#f4cc76;font-size:14px;line-height:18px;font-weight:600}.players{display:grid;gap:3px;margin-top:8px}
    .player{height:38px;display:grid;grid-template-columns:28px minmax(0,1fr) auto;align-items:center;gap:6px;padding:3px 6px;border:1px solid rgba(185,144,70,.4);border-radius:5px;background:#0d1520}.player.selected{border-color:#d6a94e;background:#362915}.player img{width:28px;height:28px;border:1px solid rgba(185,144,70,.55);border-radius:4px;object-fit:cover}.identity{min-width:0;display:grid;align-content:center}.identity strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#fff4dd;font-size:12px;line-height:14px}.identity span{color:#d4aa58;font-size:9px;line-height:10px}.stats{display:flex;align-items:center;white-space:nowrap;color:#9dafbe;font-size:10px}.stats b{font-size:10px}.positive{color:#f4cc76}.negative{color:#e66860}.muted{color:#8fa1af}
    .detail{grid-column:3;min-width:0}.selected-head{height:54px;display:grid;grid-template-columns:44px minmax(0,1fr);gap:8px}.selected-head img{width:44px;height:44px;border:1px solid rgba(185,144,70,.55);border-radius:5px;object-fit:cover}.selected-head h2{margin:0;color:#fff5d8;font-size:22px;line-height:27px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.selected-head p{margin:3px 0 0;color:#afc0ce;font-size:13px}.detail-divider{height:1px;margin:10px 0;background:rgba(101,185,144,.28)}.history{display:grid;gap:8px}.note{padding:11px 12px;border:1px solid rgba(185,144,70,.4);border-radius:5px;background:#101923;color:#e9f0f6;font-size:13px;line-height:1.45}.note-head{display:flex;margin-bottom:5px;color:#f4cc76;font-weight:600}.note-head span{color:#afc0ce;font-size:12px;font-weight:400}.note-head span:last-child{margin-left:auto}.hint{margin-top:10px;color:#8fa1af;font-size:11px}
  `, html: `<section class="widget"><header class="gamebar-title"><img src="${logo}" alt=""><span>小本本</span><div class="window-actions"><span class="pin">&#xE718;</span><span class="x">&times;</span></div></header><div class="surface"><div class="app-head"><h1>${escapeHtml(localeLabels.app)}</h1><p>${escapeHtml(copy.compact)}</p></div><div class="divider"></div><div class="content"><aside class="roster"><h2>${escapeHtml(copy.roster)}</h2><div class="players">${rows}</div></aside><main class="detail"><div class="selected-head"><img src="${portraits[orderedPlayers[selectedIndex].champion]}" alt=""><div><h2>${escapeHtml(copy.selected)}</h2><p>${escapeHtml(copy.enemy)} · ${escapeHtml(copy.summary)} · ${escapeHtml(localeLabels.notes)}</p></div></div><div class="detail-divider"></div><div class="history"><div class="note"><div class="note-head"><span>${escapeHtml(localeLabels.match)} 7/14 18:26</span><span>${escapeHtml(localeLabels.down)}</span></div>${escapeHtml(notes[0])}</div><div class="note"><div class="note-head"><span>${escapeHtml(localeLabels.match)} 7/12 21:04</span><span>${escapeHtml(localeLabels.up)}</span></div>${escapeHtml(notes[1])}</div><div class="note"><div class="note-head"><span>${escapeHtml(localeLabels.match)} 7/09 20:42</span><span>${escapeHtml(localeLabels.down)}</span></div>${escapeHtml(notes[2])}</div></div></main></div><div class="hint">${escapeHtml(localeLabels.openHint)}</div></div></section>` }, 740, 640);
}

function ogMarkup(locale, showcase, playerShot, reminderShot, gamebarShot, logo) {
  return frame({ css: `
    body{background:#060910}.og{position:relative;width:1200px;height:630px;overflow:hidden;border:1px solid rgba(207,165,75,.45);background:#060910}
    .copy{position:absolute;z-index:4;left:58px;top:52px;width:430px}.brand{display:flex;align-items:center;gap:12px;color:#fff5df;font-size:24px;font-weight:700}.brand img{width:42px;height:42px;object-fit:contain}.eyebrow{margin:72px 0 0;color:#f4c661;font-size:19px;font-weight:700}.copy h1{margin:13px 0 0;color:#fff7e8;font-size:64px;line-height:1.02}.copy h2{margin:22px 0 0;color:#fff7e8;font-size:29px;line-height:1.2}.copy p{margin:14px 0 0;color:#b8cad9;font-size:19px;line-height:1.55}.flow{display:flex;align-items:center;gap:10px;margin-top:28px;color:#dce8f2;font-size:15px}.flow span{display:flex;align-items:center;gap:7px}.flow b{color:#f4c661}.flow i{width:26px;height:1px;background:#536575}
    .stage{position:absolute;right:26px;top:26px;width:680px;height:578px;border-left:1px solid rgba(82,111,125,.28)}.shot{position:absolute;display:block;border:1px solid rgba(207,165,75,.38);box-shadow:0 18px 48px rgba(0,0,0,.48)}.record{left:0;top:48px;width:640px;height:396px;object-fit:cover;object-position:top;opacity:.62}.gamebar{right:0;bottom:0;width:615px;height:414px;object-fit:cover;object-position:top}.reminder{right:10px;top:0;width:340px;height:157px;object-fit:cover}
  `, html: `<section class="og"><div class="copy"><div class="brand"><img src="${logo}" alt=""><span>${escapeHtml(locale.product)}</span></div><div class="eyebrow">${escapeHtml(locale.tagline)}</div><h1>${escapeHtml(locale.product)}</h1><h2>${escapeHtml(showcase.title)}</h2><p>${escapeHtml(showcase.intro)}</p><div class="flow"><span><b>1</b>${escapeHtml(showcase.flow[0])}</span><i></i><span><b>2</b>${escapeHtml(showcase.flow[1])}</span><i></i><span><b>3</b>${escapeHtml(showcase.flow[2])}</span></div></div><div class="stage"><img class="shot record" src="${playerShot}" alt=""><img class="shot gamebar" src="${gamebarShot}" alt=""><img class="shot reminder" src="${reminderShot}" alt=""></div></section>` }, 1200, 630);
}

async function capture(page, html, selector, pngPath, webpPath) {
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.complete ? Promise.resolve() : new Promise((resolve) => { image.onload = image.onerror = resolve; }))));
  const element = page.locator(selector);
  await element.screenshot({ path: pngPath });
  await sharp(pngPath).webp({ quality: 84, effort: 5 }).toFile(webpPath);
}

async function captureJpeg(page, html, selector, pngPath, jpegPath) {
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.complete ? Promise.resolve() : new Promise((resolve) => { image.onload = image.onerror = resolve; }))));
  await page.locator(selector).screenshot({ path: pngPath });
  await sharp(pngPath).resize(1200, 630).jpeg({ quality: 86, mozjpeg: true }).toFile(jpegPath);
}

async function main() {
  const { showcases, locales } = await import("../site/content.mjs");
  await mkdir(outputDir, { recursive: true });
  await mkdir(artifactDir, { recursive: true });
  const logo = await dataUrl(path.join(root, "docs", "assets", "logo-v1.webp"));
  const portraits = Object.fromEntries(await Promise.all([...new Set(players.map((player) => player.champion))].map(async (champion) => [champion, await dataUrl(path.join(root, "frontend", "assets", "champions", `${champion}.png`))])));
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [locale, slug] of Object.entries(localeSlugs)) {
      const page = await browser.newPage({ viewport: { width: 980, height: 680 }, deviceScaleFactor: 2 });
      const localized = labels[locale];
      const reminderPath = path.join(outputDir, `windows-reminder-${slug}-v4.webp`);
      const gamebarPath = path.join(outputDir, `gamebar-${slug}-v4.webp`);
      const playerPath = path.join(outputDir, `player-records-${slug}-v3.webp`);
      await capture(page, reminderMarkup({ ...showcases[locale].reminder, ...localized }, logo), ".toast", path.join(artifactDir, `windows-reminder-${slug}-v4.png`), reminderPath);
      await sharp(reminderPath).resize(364, 168).webp({ quality: 84, effort: 5 }).toFile(path.join(outputDir, `windows-reminder-${slug}-v4-sm.webp`));
      await capture(page, gamebarMarkup(showcases[locale].gamebar, portraits, localized, logo), ".widget", path.join(artifactDir, `gamebar-${slug}-v4.png`), gamebarPath);
      await sharp(gamebarPath).resize(680, 580).webp({ quality: 84, effort: 5 }).toFile(path.join(outputDir, `gamebar-${slug}-v4-sm.webp`));
      await sharp(playerPath).resize(680, 420).webp({ quality: 84, effort: 5 }).toFile(path.join(outputDir, `player-records-${slug}-v3-sm.webp`));
      await page.setViewportSize({ width: 1200, height: 630 });
      const playerShot = await dataUrl(playerPath);
      const reminderShot = await dataUrl(path.join(outputDir, `windows-reminder-${slug}-v4.webp`));
      const gamebarShot = await dataUrl(path.join(outputDir, `gamebar-${slug}-v4.webp`));
      await captureJpeg(page, ogMarkup(locales[locale], showcases[locale], playerShot, reminderShot, gamebarShot, logo), ".og", path.join(artifactDir, `og-home-${slug}-v4.png`), path.join(outputDir, `og-home-${slug}-v4.jpg`));
      await page.close();
      process.stdout.write(`captured ${locale}\n`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
