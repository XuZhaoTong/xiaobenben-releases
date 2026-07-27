const { chromium } = require("playwright");
const sharp = require("sharp");
const { mkdir } = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");
const frontendUrl = pathToFileURL(path.join(root, "frontend", "index.html"));
const outputDir = path.join(root, "docs", "assets");
const artifactDir = path.join(root, "artifacts", "site-screenshots");
const locales = [
  ["zh-CN", "zh-cn"],
  ["zh-TW", "zh-tw"],
  ["en", "en"],
  ["ko-KR", "ko"],
  ["vi-VN", "vi"],
  ["pt-BR", "pt-br"],
  ["ja-JP", "ja"],
];

async function main() {
  await mkdir(outputDir, { recursive: true });
  await mkdir(artifactDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [locale, slug] of locales) {
      const page = await browser.newPage({ viewport: { width: 1360, height: 840 }, deviceScaleFactor: 1 });
      const url = new URL(frontendUrl.href);
      url.searchParams.set("view", "players");
      url.searchParams.set("lang", locale);
      await page.goto(url.href, { waitUntil: "load" });
      await page.waitForFunction(() => document.querySelectorAll("#player-records .record-row").length > 0);
      await page.evaluate(() => document.fonts.ready);
      const avatarCount = await page.locator("#player-records img").count();
      if (avatarCount !== 0) throw new Error(`${locale}: player records still contain ${avatarCount} avatar(s)`);
      const pngPath = path.join(artifactDir, `player-records-${slug}-v3.png`);
      await page.screenshot({ path: pngPath, fullPage: false });
      await sharp(pngPath)
        .webp({ quality: 82, effort: 5 })
        .toFile(path.join(outputDir, `player-records-${slug}-v3.webp`));
      await page.close();
      process.stdout.write(`captured ${locale}\n`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
