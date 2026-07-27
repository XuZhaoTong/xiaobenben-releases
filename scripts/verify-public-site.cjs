const { chromium } = require("playwright");
const { createServer } = require("node:http");
const { readFile, stat, mkdir, readdir } = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");

const root = path.resolve(__dirname, "..");
const docsDir = path.join(root, "docs");
const publishDir = path.join(root, ".publish", "xiaobenben-releases");
const artifactDir = path.join(root, "artifacts", "site-verification");
const routes = ["/", "/zh-tw/", "/en/", "/ko/", "/vi/", "/pt-br/", "/ja/"];
const siteOrigin = "https://xiaobenben.vercel.app";
const expectedLocale = { "/": "zh-CN", "/zh-tw/": "zh-TW", "/en/": "en", "/ko/": "ko-KR", "/vi/": "vi-VN", "/pt-br/": "pt-BR", "/ja/": "ja-JP" };
const expectedHreflangs = ["zh-CN", "zh-TW", "en", "ko-KR", "vi-VN", "pt-BR", "ja-JP", "x-default"];
const localePrefixes = { "zh-CN": "", "zh-TW": "/zh-tw", en: "/en", "ko-KR": "/ko", "vi-VN": "/vi", "pt-BR": "/pt-br", "ja-JP": "/ja" };
const mime = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".xml": "application/xml; charset=utf-8",
};

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  const relative = decoded.replace(/^\/+/, "");
  const candidate = path.resolve(docsDir, relative);
  if (!candidate.startsWith(`${docsDir}${path.sep}`) && candidate !== docsDir) return null;
  return candidate;
}

async function serveFile(request, response) {
  let filePath = safePath(request.url || "/");
  if (!filePath) {
    response.writeHead(403).end();
    return;
  }
  try {
    const details = await stat(filePath);
    if (details.isDirectory()) filePath = path.join(filePath, "index.html");
    const data = await readFile(filePath);
    response.writeHead(200, { "Content-Type": mime[path.extname(filePath)] || "application/octet-stream" });
    response.end(data);
  } catch {
    response.writeHead(404).end("Not found");
  }
}

async function collectFiles(directory) {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await collectFiles(entryPath));
    else result.push(entryPath);
  }
  return result;
}

async function verifyStaticReferences(directory, label) {
  const files = await collectFiles(directory);
  const missing = [];
  for (const htmlPath of files.filter((file) => file.endsWith(".html"))) {
    const html = await readFile(htmlPath, "utf8");
    const references = [];
    for (const match of html.matchAll(/(src|srcset|href|content)="([^"]+)"/g)) {
      if (match[1] === "srcset") references.push(...match[2].split(",").map((candidate) => candidate.trim().split(/\s+/)[0]));
      else references.push(match[2]);
    }
    for (const reference of references) {
      let pathname = reference.startsWith(siteOrigin) ? reference.slice(siteOrigin.length) : reference;
      pathname = pathname.split(/[?#]/)[0];
      if (!pathname.startsWith("/") || !/\.(?:css|js|png|jpe?g|webp|ico|json|xml|txt)$/i.test(pathname)) continue;
      const target = path.join(directory, pathname.replace(/^\/+/, ""));
      try { await stat(target); } catch { missing.push(`${path.relative(directory, htmlPath)} -> ${pathname}`); }
    }
  }
  if (missing.length) throw new Error(`${label} has missing static references:\n${missing.join("\n")}`);
}

async function collectAssetReferences(directory) {
  const references = new Set();
  const textExtensions = new Set([".css", ".html", ".js", ".json", ".txt", ".webmanifest", ".xml"]);
  for (const file of await collectFiles(directory)) {
    if (!textExtensions.has(path.extname(file))) continue;
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(/\/assets\/([A-Za-z0-9][A-Za-z0-9._/-]*)/g)) references.add(`assets/${match[1]}`.replaceAll("/", path.sep));
  }
  return references;
}

function expectedAlternates(canonical) {
  const pathname = new URL(canonical).pathname;
  const localeEntry = Object.entries(localePrefixes)
    .sort((left, right) => right[1].length - left[1].length)
    .find(([, prefix]) => pathname === (prefix || "/") || (prefix && pathname.startsWith(`${prefix}/`))) || ["zh-CN", ""];
  const [, prefix] = localeEntry;
  const suffix = prefix ? pathname.slice(prefix.length) || "/" : pathname;
  const localeIds = suffix.startsWith("/learn/") ? ["zh-CN", "en"] : Object.keys(localePrefixes);
  const routeFor = (localeId) => {
    const localizedPrefix = localePrefixes[localeId];
    const route = suffix === "/" ? localizedPrefix || "/" : `${localizedPrefix}${suffix}`;
    return `${siteOrigin}${route}`;
  };
  const expected = new Map(localeIds.map((localeId) => [localeId, routeFor(localeId)]));
  expected.set("x-default", routeFor("en"));
  return expected;
}

async function verifyLocalizedGraph() {
  const htmlFiles = (await collectFiles(docsDir)).filter((file) => file.endsWith(".html"));
  const pages = [];
  for (const file of htmlFiles) {
    const html = await readFile(file, "utf8");
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/i)?.[1];
    const alternates = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/gi)]
      .map((match) => ({ lang: match[1], href: match[2] }));
    if (!canonical) throw new Error(`missing canonical in ${path.relative(docsDir, file)}`);
    if (!alternates.length) throw new Error(`missing hreflang graph in ${path.relative(docsDir, file)}`);
    pages.push({ file, canonical, alternates });
  }
  const byCanonical = new Map(pages.map((page) => [page.canonical, page]));
  if (pages.length !== 31 || byCanonical.size !== 31) throw new Error(`unexpected localized page graph size: ${pages.length}/${byCanonical.size}`);
  for (const page of pages) {
    const expected = expectedAlternates(page.canonical);
    const actual = new Map(page.alternates.map((alternate) => [alternate.lang, alternate.href]));
    if (actual.size !== page.alternates.length) throw new Error(`duplicate hreflang in ${page.canonical}`);
    if (actual.size !== expected.size) throw new Error(`unexpected hreflang count in ${page.canonical}: ${actual.size}/${expected.size}`);
    for (const [lang, href] of expected) if (actual.get(lang) !== href) throw new Error(`unexpected ${lang} alternate in ${page.canonical}: ${actual.get(lang) || "missing"}`);
    for (const alternate of page.alternates) {
      const target = byCanonical.get(alternate.href);
      if (!target) throw new Error(`${page.canonical} points to missing alternate ${alternate.href}`);
      if (!target.alternates.some((candidate) => candidate.href === page.canonical)) {
        throw new Error(`hreflang is not reciprocal: ${page.canonical} <-> ${alternate.href}`);
      }
    }
  }
  const sitemap = await readFile(path.join(docsDir, "sitemap.xml"), "utf8");
  const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  const canonicalUrls = pages.map((page) => page.canonical);
  if (new Set(sitemapUrls).size !== sitemapUrls.length) throw new Error("sitemap contains duplicate URLs");
  if (sitemapUrls.sort().join("\n") !== canonicalUrls.sort().join("\n")) throw new Error("sitemap URL set differs from localized canonical graph");
}

async function verifyPublishMirror() {
  const managedTopLevel = new Set(["index.html", "privacy.html", "site.css", "site-language.js", "sitemap.xml", "robots.txt", "llms.txt", "apple-touch-icon.png", "favicon-32x32.png", "favicon.ico", "site.webmanifest"]);
  const contentDirectories = ["en", "ja", "ko", "learn", "pt-br", "vi", "zh-tw"];
  const expected = new Set();
  for (const file of await collectFiles(docsDir)) {
    const relative = path.relative(docsDir, file);
    if (managedTopLevel.has(relative) || contentDirectories.some((directory) => relative.startsWith(`${directory}${path.sep}`))) expected.add(relative);
  }
  for (const asset of await collectAssetReferences(docsDir)) expected.add(asset);

  const actual = new Set();
  for (const file of await collectFiles(publishDir)) {
    const relative = path.relative(publishDir, file);
    if (managedTopLevel.has(relative) || relative.startsWith(`assets${path.sep}`) || contentDirectories.some((directory) => relative.startsWith(`${directory}${path.sep}`))) actual.add(relative);
  }
  const missing = [...expected].filter((relative) => !actual.has(relative));
  const unexpected = [...actual].filter((relative) => !expected.has(relative));
  if (missing.length || unexpected.length) throw new Error(`publish file-set mismatch\nmissing: ${missing.join(", ") || "none"}\nunexpected: ${unexpected.join(", ") || "none"}`);

  for (const relative of expected) {
    const file = path.join(publishDir, relative);
    const source = path.join(docsDir, relative);
    const [published, generated] = await Promise.all([readFile(file), readFile(source)]);
    if (!published.equals(generated)) throw new Error(`publish file differs from generated docs: ${relative}`);
  }
}

async function verifyOgDimensions() {
  for (const slug of ["zh-cn", "zh-tw", "en", "ko", "vi", "pt-br", "ja"]) {
    const metadata = await sharp(path.join(docsDir, "assets", `og-home-${slug}-v4.jpg`)).metadata();
    if (metadata.width !== 1200 || metadata.height !== 630) throw new Error(`unexpected OG dimensions for ${slug}: ${metadata.width}x${metadata.height}`);
  }
}

async function verifyLanguageRouting(browser, origin) {
  const human = await browser.newContext({
    locale: "ja-JP",
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
  });
  await human.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { configurable: true, get: () => false }));
  const humanPage = await human.newPage();
  await humanPage.goto(`${origin}/`, { waitUntil: "networkidle" });
  if (new URL(humanPage.url()).pathname !== "/ja") throw new Error(`Japanese browser was not localized: ${humanPage.url()}`);
  await human.close();

  const crawlerAgents = [
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GoogleOther) Chrome/138.0.0.0 Safari/537.36",
  ];
  for (const userAgent of crawlerAgents) {
    const crawler = await browser.newContext({ locale: "ja-JP", userAgent });
    await crawler.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { configurable: true, get: () => false }));
    const crawlerPage = await crawler.newPage();
    await crawlerPage.goto(`${origin}/`, { waitUntil: "networkidle" });
    if (new URL(crawlerPage.url()).pathname !== "/") throw new Error(`crawler was redirected: ${userAgent} -> ${crawlerPage.url()}`);
    await crawler.close();
  }
}

async function verifyPage(browser, origin, route, viewport, screenshotName) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, locale: expectedLocale[route] || "en-US" });
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`page: ${error.message}`));
  page.on("requestfailed", (request) => errors.push(`request: ${request.url()} ${request.failure()?.errorText || "failed"}`));
  const response = await page.goto(`${origin}${route}`, { waitUntil: "networkidle" });
  if (!response?.ok()) errors.push(`status: ${response?.status() || "no response"}`);
  const result = await page.evaluate(() => {
    const schema = [...document.querySelectorAll('script[type="application/ld+json"]')]
      .map((node) => {
        try { return JSON.parse(node.textContent || "null"); } catch { return null; }
      })
      .filter(Boolean);
    const hasSoftwareSchema = schema.some((entry) => JSON.stringify(entry).includes("SoftwareApplication"));
    return {
      title: document.title,
      h1: document.querySelector("h1")?.textContent?.trim() || "",
      features: document.querySelectorAll(".feature").length,
      hreflang: document.querySelectorAll('link[rel="alternate"][hreflang]').length,
      hreflangs: [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((link) => ({ lang: link.hreflang, href: link.href })),
      canonical: document.querySelector('link[rel="canonical"]')?.href || "",
      hasSoftwareSchema,
      hasWebPageSchema: schema.some((entry) => JSON.stringify(entry).includes('"WebPage"')),
      horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      oldScreenshotReference: /player-records-[^"']+-v2\.webp/.test(document.documentElement.innerHTML),
      staleEncounterAsset: /(?:windows-reminder|gamebar)-[^"']+-v2(?:-sm)?\.webp/.test(document.documentElement.innerHTML),
      oldOgReference: /(?:og-player-records-v1|og-home-[^"']+-v2)\.jpg/.test(document.documentElement.innerHTML),
      ogImage: document.querySelector('meta[property="og:image"]')?.content || "",
      ogAlt: document.querySelector('meta[property="og:image:alt"]')?.content || "",
      twitterAlt: document.querySelector('meta[name="twitter:image:alt"]')?.content || "",
      description: document.querySelector('meta[name="description"]')?.content || "",
      hasMainTarget: Boolean(document.querySelector("#main-content")),
      languageLinksHaveLang: [...document.querySelectorAll("[data-locale-option]")].every((link) => Boolean(link.lang)),
      visiblePrimaryLinks: [...document.querySelectorAll(".site-nav > a")].filter((link) => {
        const style = getComputedStyle(link);
        const rect = link.getBoundingClientRect();
        return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
      }).length,
      clippedLabels: [...document.querySelectorAll(".meta-strip span, .hero-panel figcaption")]
        .filter((node) => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1)
        .map((node) => node.textContent?.trim() || ""),
      nextSectionTop: document.querySelector(".encounter-showcase")?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY,
    };
  });
  if (!result.title || !result.h1) errors.push("missing title or h1");
  if (result.features !== 3) errors.push(`feature count: ${result.features}`);
  if (result.hreflang < 8) errors.push(`hreflang count: ${result.hreflang}`);
  if (!result.hasSoftwareSchema) errors.push("missing SoftwareApplication schema");
  if (!result.hasWebPageSchema) errors.push("missing localized WebPage schema");
  if (result.horizontalOverflow > 1) errors.push(`horizontal overflow: ${result.horizontalOverflow}px`);
  if (result.oldScreenshotReference) errors.push("page still references v2 screenshot");
  if (result.staleEncounterAsset) errors.push("page still references v2 encounter artwork");
  if (result.oldOgReference) errors.push("page still references the stale player-records OG image");
  if (!result.ogImage.includes("/assets/og-home-")) errors.push(`unexpected OG image: ${result.ogImage}`);
  if (!result.ogAlt || !result.twitterAlt) errors.push("missing social image alt text");
  if (!result.description.toLowerCase().includes("league of legends") && !result.description.includes("英雄联盟") && !result.description.includes("英雄聯盟") && !result.description.includes("리그 오브 레전드")) errors.push("homepage description does not identify League of Legends");
  if (!result.hasMainTarget) errors.push("missing skip-link target");
  if (!result.languageLinksHaveLang) errors.push("language option missing lang attribute");
  if (result.visiblePrimaryLinks < 3) errors.push(`visible primary links: ${result.visiblePrimaryLinks}`);
  if (result.clippedLabels.length) errors.push(`clipped labels: ${result.clippedLabels.join(", ")}`);
  if (viewport.width === 320 && result.nextSectionTop > viewport.height) errors.push(`next section is below the first viewport: ${Math.round(result.nextSectionTop)}px`);
  const canonicalPath = route === "/" ? "/" : route.replace(/\/$/, "");
  const expectedCanonical = `${siteOrigin}${canonicalPath}`;
  if (result.canonical !== expectedCanonical) errors.push(`canonical: ${result.canonical}`);
  const languages = result.hreflangs.map((entry) => entry.lang).sort();
  if (languages.join("|") !== [...expectedHreflangs].sort().join("|")) errors.push(`hreflangs: ${languages.join(", ")}`);
  const selfAlternate = result.hreflangs.find((entry) => entry.lang === expectedLocale[route]);
  if (selfAlternate?.href !== expectedCanonical) errors.push(`self hreflang: ${selfAlternate?.href || "missing"}`);
  if (screenshotName) await page.screenshot({ path: path.join(artifactDir, screenshotName), fullPage: true });
  await page.close();
  if (errors.length) throw new Error(`${route} ${viewport.width}x${viewport.height}\n${errors.join("\n")}`);
  process.stdout.write(`verified ${route} ${viewport.width}x${viewport.height}\n`);
}

async function main() {
  await mkdir(artifactDir, { recursive: true });
  await verifyStaticReferences(docsDir, "docs");
  await verifyStaticReferences(publishDir, "publish site");
  await verifyLocalizedGraph();
  await verifyPublishMirror();
  await verifyOgDimensions();
  const server = createServer((request, response) => void serveFile(request, response));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    await verifyLanguageRouting(browser, origin);
    for (const route of routes) await verifyPage(browser, origin, route, { width: 1365, height: 900 });
    for (const route of routes) await verifyPage(browser, origin, route, { width: 320, height: 800 });
    await verifyPage(browser, origin, "/", { width: 390, height: 844 }, "home-zh-cn-mobile.png");
    await verifyPage(browser, origin, "/en/", { width: 390, height: 844 });
    await verifyPage(browser, origin, "/", { width: 1440, height: 1000 }, "home-zh-cn-desktop.png");
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
