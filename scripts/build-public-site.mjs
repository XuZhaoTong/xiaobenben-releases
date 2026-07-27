import { access, cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { guideIds, locales, showcases, site } from "../site/content.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docsDir = path.join(root, "docs");
const publishDir = path.join(root, ".publish", "xiaobenben-releases");
const siteCssVersion = createHash("sha256")
  .update(await readFile(path.join(root, "site", "site.css")))
  .digest("hex")
  .slice(0, 12);
const siteMediaVersion = createHash("sha256")
  .update(await readFile(path.join(root, "site", "site-media.js")))
  .digest("hex")
  .slice(0, 12);
const localeList = Object.entries(locales);
const fullGuideLocaleIds = new Set(["zh-CN", "en"]);
const localeAssetSlugs = { "zh-CN": "zh-cn", "zh-TW": "zh-tw", en: "en", "ko-KR": "ko", "vi-VN": "vi", "pt-BR": "pt-br", "ja-JP": "ja" };
const languageIcon = `<svg class="language-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M2 12h20M12 2a15.3 15.3 0 0 1 0 20M12 2a15.3 15.3 0 0 0 0 20"></path></svg>`;

async function exists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function seedDocsStaticInputs() {
  await mkdir(docsDir, { recursive: true });

  const docsAssets = path.join(docsDir, "assets");
  const repositoryAssets = path.join(root, "assets");
  if (!(await exists(docsAssets)) && await exists(path.join(repositoryAssets, "logo-v1.webp"))) {
    await cp(repositoryAssets, docsAssets, { recursive: true });
  }

  for (const file of ["apple-touch-icon.png", "favicon-32x32.png", "favicon.ico", "site.webmanifest"]) {
    const target = path.join(docsDir, file);
    const source = path.join(root, file);
    if (!(await exists(target)) && await exists(source)) await cp(source, target);
  }
}

async function collectFiles(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectFiles(entryPath));
    else files.push(entryPath);
  }
  return files;
}

async function referencedAssets() {
  const references = new Set();
  const textExtensions = new Set([".css", ".html", ".js", ".json", ".txt", ".webmanifest", ".xml"]);
  for (const file of await collectFiles(docsDir)) {
    if (!textExtensions.has(path.extname(file))) continue;
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(/\/assets\/([A-Za-z0-9][A-Za-z0-9._/-]*)/g)) {
      const relative = match[1];
      if (!relative.includes("..")) references.add(relative);
    }
  }
  return [...references].sort();
}

const escapeHtml = (value = "") => String(value)
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;");

const localePrefix = (locale) => locale.path ? `/${locale.path}` : "";
const pagePath = (locale, kind, guideId = "") => {
  const prefix = localePrefix(locale);
  if (kind === "home") return prefix || "/";
  if (kind === "privacy") return `${prefix}/privacy.html`;
  if (kind === "learn") return `${prefix}/learn`;
  return `${prefix}/learn/${guideId}`;
};
const canonical = (locale, kind, guideId = "") => `${site.origin}${pagePath(locale, kind, guideId)}`;
const outputFile = (locale, kind, guideId = "") => {
  const base = locale.path ? path.join(docsDir, locale.path) : docsDir;
  if (kind === "home") return path.join(base, "index.html");
  if (kind === "privacy") return path.join(base, "privacy.html");
  if (kind === "learn") return path.join(base, "learn", "index.html");
  return path.join(base, "learn", guideId, "index.html");
};

function alternateLinks(kind, guideId = "") {
  const availableLocales = kind === "guide" ? localeList.filter(([id]) => fullGuideLocaleIds.has(id)) : localeList;
  const links = availableLocales.map(([id, locale]) => `    <link rel="alternate" hreflang="${escapeHtml(id)}" href="${escapeHtml(canonical(locale, kind, guideId))}" />`);
  links.push(`    <link rel="alternate" hreflang="x-default" href="${escapeHtml(canonical(locales.en, kind, guideId))}" />`);
  return links.join("\n");
}

function languageMenu(currentId, kind, guideId = "") {
  const current = locales[currentId];
  const links = localeList.map(([id, locale]) => {
    const destination = kind === "guide" && !fullGuideLocaleIds.has(id)
      ? `${pagePath(locale, "learn")}#${guideId}`
      : pagePath(locale, kind, guideId);
    return `<a href="${escapeHtml(destination)}" hreflang="${escapeHtml(id)}" lang="${escapeHtml(locale.htmlLang)}" data-locale-option="${escapeHtml(id)}"${id === currentId ? ' aria-current="page"' : ""}>${escapeHtml(locale.label)}</a>`;
  }).join("");
  return `<details class="language-menu"><summary aria-label="${escapeHtml(current.nav.language)}">${languageIcon}<span>${escapeHtml(current.nav.language)}</span></summary><div class="language-list">${links}</div></details>`;
}

function header(localeId, kind, guideId = "") {
  const locale = locales[localeId];
  return `<a class="skip-link" href="#main-content">${escapeHtml(locale.nav.skip)}</a><header class="site-header">
    <a class="site-brand" href="${escapeHtml(pagePath(locale, "home"))}"><img src="/assets/logo-v1.webp" width="38" height="38" alt="" /><span>${escapeHtml(locale.product)}</span></a>
    <nav class="site-nav" aria-label="${escapeHtml(locale.nav.primary)}"><a href="${escapeHtml(pagePath(locale, "home"))}">${escapeHtml(locale.nav.home)}</a><a href="${escapeHtml(pagePath(locale, "learn"))}">${escapeHtml(locale.nav.guides)}</a><a href="${escapeHtml(pagePath(locale, "privacy"))}">${escapeHtml(locale.nav.privacy)}</a>${languageMenu(localeId, kind, guideId)}</nav>
  </header>`;
}

function footer(locale) {
  return `<footer class="site-footer"><span>${escapeHtml(locale.footer)}</span><a href="${site.github}">GitHub</a><a href="${site.github}/issues">Issues</a><a href="${escapeHtml(pagePath(locale, "privacy"))}">${escapeHtml(locale.nav.privacy)}</a></footer>`;
}

function jsonLd(value) {
  return `<script type="application/ld+json">${JSON.stringify(value).replaceAll("<", "\\u003c")}</script>`;
}

function documentShell({ localeId, kind, guideId = "", title, description, body, schema, image = "", imageAlt = "" }) {
  const locale = locales[localeId];
  const url = canonical(locale, kind, guideId);
  const socialImage = image || `/assets/og-home-${localeAssetSlugs[localeId]}-v4.jpg`;
  return `<!doctype html>
<html lang="${escapeHtml(locale.htmlLang)}" data-locale="${escapeHtml(localeId)}" data-page-kind="${escapeHtml(kind)}"${guideId ? ` data-guide-id="${escapeHtml(guideId)}"` : ""}${localeId === "zh-CN" && kind === "home" ? ' data-auto-locale="true"' : ""}>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="description" content="${escapeHtml(description)}" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
    <meta name="theme-color" content="#060910" />
    <title>${escapeHtml(title)}</title>
    <link rel="canonical" href="${escapeHtml(url)}" />
${alternateLinks(kind, guideId)}
    <link rel="icon" href="/favicon.ico" sizes="any" />
    <link rel="icon" href="/favicon-32x32.png" type="image/png" sizes="32x32" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/site.webmanifest" />
    <link rel="stylesheet" href="/site.css?v=${siteCssVersion}" />
    <meta property="og:type" content="${kind === "guide" ? "article" : "website"}" />
    <meta property="og:locale" content="${escapeHtml(locale.ogLocale)}" />
    <meta property="og:site_name" content="XiaoBenBen" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${escapeHtml(url)}" />
    <meta property="og:image" content="${site.origin}${socialImage}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${escapeHtml(imageAlt || `${locale.product} - ${locale.tagline}`)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${site.origin}${socialImage}" />
    <meta name="twitter:image:alt" content="${escapeHtml(imageAlt || `${locale.product} - ${locale.tagline}`)}" />
    ${jsonLd(schema)}
    <script src="/site-language.js?v=20260715-locale-4" defer></script>
    <script src="/site-media.js?v=${siteMediaVersion}" defer></script>
  </head>
  <body>${header(localeId, kind, guideId)}${body}${footer(locale)}<dialog class="media-dialog" data-media-dialog><button type="button" class="media-dialog-close" data-media-close aria-label="Close">&#215;</button><figure><img alt="" /><figcaption></figcaption></figure></dialog></body>
</html>
`;
}

function homePage(localeId) {
  const locale = locales[localeId];
  const showcase = showcases[localeId];
  const screenshot = `/assets/player-records-${localeAssetSlugs[localeId]}-v3.webp`;
  const screenshotSmall = `/assets/player-records-${localeAssetSlugs[localeId]}-v3-sm.webp`;
  const reminderScreenshot = `/assets/windows-reminder-${localeAssetSlugs[localeId]}-v4.webp`;
  const reminderScreenshotSmall = `/assets/windows-reminder-${localeAssetSlugs[localeId]}-v4-sm.webp`;
  const gameBarScreenshot = { src: `/assets/gamebar-${localeAssetSlugs[localeId]}-v4.webp`, small: `/assets/gamebar-${localeAssetSlugs[localeId]}-v4-sm.webp`, smallWidth: 399, width: 760, height: 648 };
  const guideCards = guideIds.map((id) => `<a class="guide-link" href="${escapeHtml(fullGuideLocaleIds.has(localeId) ? pagePath(locale, "guide", id) : `${pagePath(locale, "learn")}#${id}`)}"><h3>${escapeHtml(locale.guides[id].title)}</h3><p>${escapeHtml(locale.guides[id].answer)}</p><span class="arrow" aria-hidden="true">→</span></a>`).join("");
  const faqHtml = locale.faq.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("");
  const body = `<main id="main-content">
    <section class="hero"><div class="hero-inner"><div class="hero-copy"><p class="eyebrow">${escapeHtml(locale.tagline)}</p><h1>${escapeHtml(locale.product)}</h1><p class="lead">${escapeHtml(locale.lead)}</p><div class="actions"><a class="button" href="${site.download}">${escapeHtml(locale.actions.download)}</a><a class="button secondary" href="${site.github}">${escapeHtml(locale.actions.github)}</a></div><div class="meta-strip">${locale.meta.map((x) => `<span>${escapeHtml(x)}</span>`).join("")}<span>v${site.version}</span></div><div class="trust-strip">${locale.trust.map((x) => `<span>${escapeHtml(x)}</span>`).join("")}</div></div><div class="hero-media" aria-label="${escapeHtml(locale.featuresTitle)}"><figure class="hero-panel hero-record"><figcaption><b>1</b><span>${escapeHtml(showcase.flow[0])}</span></figcaption><button class="media-trigger" type="button" data-media-src="${screenshot}" data-media-alt="${escapeHtml(showcase.records.alt)}" data-media-caption="${escapeHtml(showcase.records.title)}"><img src="${screenshotSmall}" srcset="${screenshotSmall} 680w, ${screenshot} 1360w" sizes="(max-width: 900px) calc(100vw - 36px), 720px" width="1360" height="840" fetchpriority="high" decoding="async" alt="${escapeHtml(showcase.records.alt)}" /></button></figure><figure class="hero-panel hero-reminder"><figcaption><b>2</b><span>${escapeHtml(showcase.flow[1])}</span></figcaption><button class="media-trigger" type="button" data-media-src="${reminderScreenshot}" data-media-alt="${escapeHtml(showcase.reminder.alt)}" data-media-caption="${escapeHtml(showcase.reminder.title)}"><img src="${reminderScreenshotSmall}" srcset="${reminderScreenshotSmall} 364w, ${reminderScreenshot} 728w" sizes="(max-width: 900px) calc(100vw - 36px), 400px" width="728" height="336" decoding="async" alt="${escapeHtml(showcase.reminder.alt)}" /></button></figure><figure class="hero-panel hero-gamebar"><figcaption><b>3</b><span>${escapeHtml(showcase.flow[2])}</span></figcaption><button class="media-trigger" type="button" data-media-src="${gameBarScreenshot.src}" data-media-alt="${escapeHtml(showcase.gamebar.alt)}" data-media-caption="${escapeHtml(showcase.gamebar.title)}"><img src="${gameBarScreenshot.small}" srcset="${gameBarScreenshot.small} ${gameBarScreenshot.smallWidth}w, ${gameBarScreenshot.src} ${gameBarScreenshot.width}w" sizes="(max-width: 900px) calc(100vw - 36px), 400px" width="${gameBarScreenshot.width}" height="${gameBarScreenshot.height}" decoding="async" alt="${escapeHtml(showcase.gamebar.alt)}" /></button></figure></div></div></section>
    <section class="section encounter-showcase"><div class="section-head"><h2>${escapeHtml(showcase.title)}</h2><p>${escapeHtml(showcase.intro)}</p></div><div class="showcase-stack"><figure class="showcase-row"><figcaption><span class="tag">${escapeHtml(showcase.records.tag)}</span><h3>${escapeHtml(showcase.records.title)}</h3><p>${escapeHtml(showcase.records.text)}</p></figcaption><button class="media-trigger" type="button" data-media-src="${screenshot}" data-media-alt="${escapeHtml(showcase.records.alt)}" data-media-caption="${escapeHtml(showcase.records.title)}"><img src="${screenshotSmall}" srcset="${screenshotSmall} 680w, ${screenshot} 1360w" sizes="(max-width: 900px) calc(100vw - 36px), 760px" width="1360" height="840" loading="lazy" decoding="async" alt="${escapeHtml(showcase.records.alt)}" /></button></figure><figure class="showcase-row reverse"><figcaption><span class="tag">${escapeHtml(showcase.reminder.tag)}</span><h3>${escapeHtml(showcase.reminder.title)}</h3><p>${escapeHtml(showcase.reminder.text)}</p></figcaption><button class="media-trigger" type="button" data-media-src="${reminderScreenshot}" data-media-alt="${escapeHtml(showcase.reminder.alt)}" data-media-caption="${escapeHtml(showcase.reminder.title)}"><img src="${reminderScreenshotSmall}" srcset="${reminderScreenshotSmall} 364w, ${reminderScreenshot} 728w" sizes="(max-width: 900px) calc(100vw - 36px), 760px" width="728" height="336" loading="lazy" decoding="async" alt="${escapeHtml(showcase.reminder.alt)}" /></button></figure><figure class="showcase-row"><figcaption><span class="tag">${escapeHtml(showcase.gamebar.tag)}</span><h3>${escapeHtml(showcase.gamebar.title)}</h3><p>${escapeHtml(showcase.gamebar.text)}</p></figcaption><button class="media-trigger" type="button" data-media-src="${gameBarScreenshot.src}" data-media-alt="${escapeHtml(showcase.gamebar.alt)}" data-media-caption="${escapeHtml(showcase.gamebar.title)}"><img src="${gameBarScreenshot.small}" srcset="${gameBarScreenshot.small} ${gameBarScreenshot.smallWidth}w, ${gameBarScreenshot.src} ${gameBarScreenshot.width}w" sizes="(max-width: 900px) calc(100vw - 36px), 760px" width="${gameBarScreenshot.width}" height="${gameBarScreenshot.height}" loading="lazy" decoding="async" alt="${escapeHtml(showcase.gamebar.alt)}" /></button></figure></div></section>
    <section class="section"><div class="section-head"><h2>${escapeHtml(locale.featuresTitle)}</h2><p>${escapeHtml(locale.featuresIntro)}</p></div><div class="feature-grid">${locale.features.map(([tag, title, text]) => `<article class="feature"><span class="tag">${escapeHtml(tag)}</span><h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p></article>`).join("")}</div></section>
    <section class="section"><div class="section-head"><h2>${escapeHtml(locale.factsTitle)}</h2></div><div class="facts"><div><h3>${escapeHtml(locale.doesTitle)}</h3><ul>${locale.does.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul></div><div><h3>${escapeHtml(locale.notTitle)}</h3><ul>${locale.doesNot.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul></div></div></section>
    <section class="section"><div class="section-head"><h2>${escapeHtml(locale.guidesTitle)}</h2><p>${escapeHtml(locale.guidesIntro)}</p></div><div class="guide-grid">${guideCards}</div></section>
    <section class="section"><div class="section-head"><h2>${escapeHtml(locale.faqTitle)}</h2></div><div class="faq-list">${faqHtml}</div></section>
  </main>`;
  const pageTitle = `${locale.product} - ${locale.tagline}`;
  const schema = { "@context": "https://schema.org", "@graph": [
    { "@type": "WebSite", "@id": `${site.origin}/#website`, name: "XiaoBenBen", alternateName: "小本本", url: site.origin, inLanguage: Object.values(locales).map((candidate) => candidate.htmlLang) },
    { "@type": "WebPage", "@id": `${canonical(locale, "home")}#webpage`, name: pageTitle, description: locale.lead, url: canonical(locale, "home"), inLanguage: locale.htmlLang, isPartOf: { "@id": `${site.origin}/#website` }, mainEntity: { "@id": `${site.origin}/#software` } },
    { "@type": "SoftwareApplication", "@id": `${site.origin}/#software`, name: "XiaoBenBen", alternateName: "小本本", description: "A local Windows utility for private League of Legends player notes and repeat-encounter reminders.", url: site.origin, downloadUrl: site.download, sameAs: [site.github], softwareVersion: site.version, applicationCategory: "UtilitiesApplication", operatingSystem: "Windows 10, Windows 11", isAccessibleForFree: true, availableLanguage: Object.values(locales).map((candidate) => candidate.htmlLang), image: `${site.origin}/assets/og-home-en-v4.jpg`, screenshot: [`${site.origin}/assets/player-records-en-v3.webp`, `${site.origin}/assets/windows-reminder-en-v4.webp`, `${site.origin}/assets/gamebar-en-v4.webp`], offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } },
    { "@type": "FAQPage", "@id": `${canonical(locale, "home")}#faq`, inLanguage: locale.htmlLang, mainEntity: locale.faq.map(([question, answer]) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } })) },
  ] };
  return documentShell({ localeId, kind: "home", title: pageTitle, description: locale.lead, body, schema, imageAlt: `${locale.product}: ${showcase.title}` });
}

function learnPage(localeId) {
  const locale = locales[localeId];
  const cards = guideIds.map((id) => fullGuideLocaleIds.has(localeId)
    ? `<a class="guide-link" href="${escapeHtml(pagePath(locale, "guide", id))}"><h3>${escapeHtml(locale.guides[id].title)}</h3><p>${escapeHtml(locale.guides[id].answer)}</p><span class="arrow" aria-hidden="true">→</span></a>`
    : `<article class="guide-link" id="${escapeHtml(id)}"><h3>${escapeHtml(locale.guides[id].title)}</h3><p>${escapeHtml(locale.guides[id].answer)}</p></article>`).join("");
  const body = `<main id="main-content" class="article"><header class="article-header"><p class="breadcrumbs"><a href="${escapeHtml(pagePath(locale, "home"))}">${escapeHtml(locale.learn.home)}</a></p><h1>${escapeHtml(locale.learn.title)}</h1><p class="direct-answer">${escapeHtml(locale.learn.intro)}</p><p class="article-meta">${escapeHtml(locale.learn.updated)}: ${site.updated}</p></header><div class="guide-grid">${cards}</div></main>`;
  const schema = { "@context": "https://schema.org", "@type": "CollectionPage", name: locale.learn.title, description: locale.learn.intro, url: canonical(locale, "learn"), inLanguage: locale.htmlLang, mainEntity: { "@type": "ItemList", itemListElement: guideIds.map((id, index) => ({ "@type": "ListItem", position: index + 1, name: locale.guides[id].title, url: fullGuideLocaleIds.has(localeId) ? canonical(locale, "guide", id) : `${canonical(locale, "learn")}#${id}` })) } };
  return documentShell({ localeId, kind: "learn", title: `${locale.learn.title} - ${locale.product}`, description: locale.learn.intro, body, schema });
}

function guidePage(localeId, guideId) {
  const locale = locales[localeId];
  const guide = locale.guides[guideId];
  const sections = guide.sections.map(([heading, paragraphs]) => `<section><h2>${escapeHtml(heading)}</h2>${paragraphs.map((text) => `<p>${escapeHtml(text)}</p>`).join("")}</section>`).join("");
  const faq = guide.faq.map(([q, a]) => `<details><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("");
  const related = guideIds.filter((id) => id !== guideId).slice(0, 3).map((id) => `<a href="${escapeHtml(pagePath(locale, "guide", id))}">${escapeHtml(locale.guides[id].title)}</a>`).join("");
  const body = `<main id="main-content" class="article"><header class="article-header"><p class="breadcrumbs"><a href="${escapeHtml(pagePath(locale, "home"))}">${escapeHtml(locale.learn.home)}</a> / <a href="${escapeHtml(pagePath(locale, "learn"))}">${escapeHtml(locale.learn.collection)}</a></p><h1>${escapeHtml(guide.title)}</h1><p class="direct-answer">${escapeHtml(guide.answer)}</p><p class="article-meta">${escapeHtml(locale.learn.updated)}: ${site.updated}</p></header><div class="article-body">${sections}<section><h2>${escapeHtml(locale.faqTitle)}</h2><div class="faq-list">${faq}</div></section><section class="related"><h2>${escapeHtml(locale.learn.related)}</h2><div class="related-links">${related}</div></section></div></main>`;
  const schema = { "@context": "https://schema.org", "@graph": [
    { "@type": "Article", headline: guide.title, description: guide.answer, datePublished: site.updated, dateModified: site.updated, mainEntityOfPage: canonical(locale, "guide", guideId), inLanguage: locale.htmlLang, author: { "@type": "Person", name: "XuZhaoTong", url: site.github } },
    { "@type": "FAQPage", mainEntity: guide.faq.map(([question, answer]) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } })) },
    { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: locale.learn.home, item: canonical(locale, "home") }, { "@type": "ListItem", position: 2, name: locale.learn.collection, item: canonical(locale, "learn") }, { "@type": "ListItem", position: 3, name: guide.title, item: canonical(locale, "guide", guideId) }] },
  ] };
  return documentShell({ localeId, kind: "guide", guideId, title: `${guide.title} - ${locale.product}`, description: guide.answer, body, schema });
}

function privacyPage(localeId) {
  const locale = locales[localeId];
  const body = `<main id="main-content" class="article"><header class="article-header"><p class="breadcrumbs"><a href="${escapeHtml(pagePath(locale, "home"))}">${escapeHtml(locale.privacy.back)}</a></p><h1>${escapeHtml(locale.privacy.title)}</h1><p class="direct-answer">${escapeHtml(locale.privacy.description)}</p></header><div class="article-body">${locale.privacy.sections.map(([heading, text]) => `<section><h2>${escapeHtml(heading)}</h2><p>${escapeHtml(text)}${heading === locale.privacy.sections[5][0] ? ` <a href="${site.github}/issues">GitHub Issues</a>` : ""}</p></section>`).join("")}</div></main>`;
  const schema = { "@context": "https://schema.org", "@type": "WebPage", name: locale.privacy.title, description: locale.privacy.description, url: canonical(locale, "privacy"), dateModified: site.updated, inLanguage: locale.htmlLang };
  return documentShell({ localeId, kind: "privacy", title: `${locale.privacy.title} - ${locale.product}`, description: locale.privacy.description, body, schema });
}

async function write(relativeOrAbsolute, content) {
  const target = path.isAbsolute(relativeOrAbsolute) ? relativeOrAbsolute : path.join(docsDir, relativeOrAbsolute);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content, "utf8");
}

await seedDocsStaticInputs();

for (const locale of Object.values(locales)) {
  if (locale.path) await rm(path.join(docsDir, locale.path), { recursive: true, force: true });
}
await rm(path.join(docsDir, "learn"), { recursive: true, force: true });

for (const [localeId, locale] of localeList) {
  await write(outputFile(locale, "home"), homePage(localeId));
  await write(outputFile(locale, "privacy"), privacyPage(localeId));
  await write(outputFile(locale, "learn"), learnPage(localeId));
  if (fullGuideLocaleIds.has(localeId)) {
    for (const guideId of guideIds) await write(outputFile(locale, "guide", guideId), guidePage(localeId, guideId));
  }
}

await cp(path.join(root, "site", "site.css"), path.join(docsDir, "site.css"));
await cp(path.join(root, "site", "site-language.js"), path.join(docsDir, "site-language.js"));
await cp(path.join(root, "site", "site-media.js"), path.join(docsDir, "site-media.js"));

const sitemapEntries = [];
for (const locale of Object.values(locales)) {
  sitemapEntries.push(
    { url: canonical(locale, "home"), changefreq: "weekly", priority: locale.path ? "0.9" : "1.0" },
    { url: canonical(locale, "privacy"), changefreq: "monthly", priority: "0.5" },
    { url: canonical(locale, "learn"), changefreq: "monthly", priority: "0.7" },
  );
  const localeId = localeList.find(([, candidate]) => candidate === locale)?.[0];
  if (fullGuideLocaleIds.has(localeId)) {
    for (const guideId of guideIds) {
      sitemapEntries.push({ url: canonical(locale, "guide", guideId), changefreq: "monthly", priority: "0.6" });
    }
  }
}
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapEntries.map(({ url, changefreq, priority }) => `  <url><loc>${url}</loc><lastmod>${site.updated}</lastmod><changefreq>${changefreq}</changefreq><priority>${priority}</priority></url>`).join("\n")}\n</urlset>\n`;
await write("sitemap.xml", sitemap);
await write("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${site.origin}/sitemap.xml\n`);

const llms = `# XiaoBenBen / 小本本\n\n> A local Windows player-notes utility for League of Legends. It records human players from the current match, lets the user add private positive, negative and text notes, and exposes previous encounters through Xbox Game Bar.\n\n## Core facts\n\n- Official names: XiaoBenBen; 小本本.\n- Category: free Windows utility for private League of Legends player notes.\n- Supported system: Windows 10 and Windows 11 x64.\n- Records remain on the user's PC; there is no account, note server, telemetry or public reputation database.\n- The app reads local League Client / Live Client APIs. It does not read game memory, inject code, hook rendering or bypass Vanguard.\n- Bot matches are excluded. Windows notifications are sent only when a current roster contains a player with an existing local record.\n- Win+G opens the Xbox Game Bar widget for reviewing the current roster and prior notes.\n\n## What it does not do\n\n- It does not analyze skill, win rate or predict match outcomes.\n- It does not verify whether a subjective note is true.\n- It does not upload or publish player notes.\n- It does not support macOS, cloud sync or mobile clients.\n\n## Core pages\n\n- [English home](${site.origin}/en): Product overview and Windows download.\n- [Chinese home](${site.origin}/): 中文产品介绍与下载。\n- [Guides](${site.origin}/en/learn): How roster capture, Game Bar, privacy and compatibility work.\n- [Privacy](${site.origin}/en/privacy.html): Data handling and security boundaries.\n- [GitHub](${site.github}): Releases and issue tracker.\n- [Windows installer](${site.download}): Current direct-download release.\n\n## Languages\n\n- Simplified Chinese, Traditional Chinese, English, Korean, Vietnamese, Brazilian Portuguese and Japanese.\n\nXiaoBenBen is not endorsed by Riot Games and does not reflect the views of Riot Games. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.\n`;
await write("llms.txt", llms
  .replace(
    "A local Windows player-notes utility for League of Legends. It records human players from the current match, lets the user add private positive, negative and text notes, and exposes previous encounters through Xbox Game Bar.",
    "Remember players from League of Legends matches and recognize them when they appear again. XiaoBenBen stores private notes locally, alerts only when the current roster matches an existing record, and brings earlier encounters into the Xbox Game Bar overlay.",
  )
  .replace(
    "Category: free Windows utility for private League of Legends player notes.",
    "Category: free Windows utility for private League of Legends player notes and repeat-encounter reminders.",
  )
  .replace(
    "Win+G opens the Xbox Game Bar widget for reviewing the current roster and prior notes.",
    "Win+G opens the Xbox Game Bar widget with current champion portraits, the current roster and prior notes.",
  ));

const generatedTopLevel = ["index.html", "privacy.html", "site.css", "site-language.js", "site-media.js", "sitemap.xml", "robots.txt", "llms.txt", "apple-touch-icon.png", "favicon-32x32.png", "favicon.ico", "site.webmanifest"];
await mkdir(publishDir, { recursive: true });
for (const locale of Object.values(locales)) if (locale.path) await rm(path.join(publishDir, locale.path), { recursive: true, force: true });
await rm(path.join(publishDir, "learn"), { recursive: true, force: true });
for (const file of generatedTopLevel) await cp(path.join(docsDir, file), path.join(publishDir, file));
await rm(path.join(publishDir, "assets"), { recursive: true, force: true });
for (const asset of await referencedAssets()) {
  const target = path.join(publishDir, "assets", asset);
  await mkdir(path.dirname(target), { recursive: true });
  await cp(path.join(docsDir, "assets", asset), target);
}
await cp(path.join(docsDir, "learn"), path.join(publishDir, "learn"), { recursive: true });
for (const locale of Object.values(locales)) if (locale.path) await cp(path.join(docsDir, locale.path), path.join(publishDir, locale.path), { recursive: true });

console.log(`Generated ${sitemapEntries.length} localized public URLs in docs and release site.`);
