import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { addReportCitation } from "./report-citation.mjs";
import { siteShell } from "./site-shell.mjs";

const site = "https://metanomia.org";
const home = { ko: site + "/ko", en: site + "/en", "x-default": site + "/ko" };
const englishHomePath = new URL(home.en).pathname;
const root = process.cwd();
const ignored = new Set(["node_modules", "pagefind", "tmp"]);

async function* htmlFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || ignored.has(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(path);
    if (entry.isFile() && entry.name.endsWith(".html")) yield path;
  }
}

function englishHomeLinks(html) {
  // Match both forms of this site's root without changing other paths or dropping fragments.
  return html.replace(/(<a\b[^>]*?\s+href=["'])([^"'?#]+)(?=["'#?])/gi,
    (match, prefix, href) => ["/", site, site + "/"].includes(href) ? prefix + englishHomePath : match);
}

function homeMetadata(html, language) {
  return html
    .replace(/(<link rel="canonical" href=")[^"]+/g, "$1" + home[language])
    .replace(/(<link rel="alternate" hreflang="(ko|en|x-default)" href=")[^"]+/g,
      (_, tag, locale) => tag + home[locale])
    .replace(/(<meta property="og:url" content=")[^"]+/g, "$1" + home[language])
    .replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/g,
      (_, start, source, end) => {
        const schema = JSON.parse(source);
        for (const entry of schema["@graph"] ?? [schema]) {
          if (entry["@type"] === "WebSite") {
            entry.url = home[language];
            entry["@id"] = home[language] + "#website";
          }
        }
        return start + JSON.stringify(schema) + end;
      });
}

// Keep the no-script edition current even when front-home.js cannot fetch the feed.
async function homeNews(html, language) {
  const ko = language === "ko";
  const file = join(root, "data", ko ? "crypto-news.json" : "crypto-news.en.json");
  const { items } = JSON.parse(await readFile(file, "utf8"));
  // Stable ties preserve the published editorial order from the cutover onward.
  const top = items.sort((a, b) => b.date_kst.localeCompare(a.date_kst) ||
    (a.date_kst < "2026-12-29" ? a.slug.localeCompare(b.slug) : 0)).slice(0, 2);
  if (!top.length || top.some(item => !item.title || !/^[\w-]+$/.test(item.slug) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(item.date_kst))) throw new Error("Invalid home news in " + file);

  const text = value => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const href = item => (ko ? "/ko" : "") + "/crypto-news-" + item.slug;
  const first = top[0];
  const thought = (first.metanomia_thought || "").trim();
  // Same first-sentence boundary as front-home.js, including abbreviations and decimals.
  const sentence = thought.match(ko ? /^.+?[.!?](?=\s|$)/ : /^.+?[a-z0-9)"’”][.!?](?=\s+[A-Z“"0-9]|$)/);
  const grid = html.match(/<div class="newsgrid"[^>]*>[\s\S]*?<\/aside>/)?.[0];
  const arrow = grid?.match(/class="story">[\s\S]*?(<svg\b[\s\S]*?<\/svg>)/)?.[1];
  const slots = /(<div class="stories">)[\s\S]*?(<\/div>\s*)<aside(?: hidden)?>([\s\S]*?)<small>[\s\S]*?<a href="[^"]+" class="textlink">/;
  if (!arrow || !slots.test(grid)) throw new Error("Missing home news template for " + language);
  const stories = top.map(item =>
    '<a href="' + href(item) + '" class="story"><time datetime="' + item.date_kst + '">' +
    item.date_kst.replaceAll("-", ".") + '</time><h3>' + text(item.title) + '</h3>' + arrow + '</a>');
  return html.replace(grid, () => grid.replace(slots, (_, start, end, label) =>
    start + stories.join("\n") + end + (thought ? "<aside>" : "<aside hidden>") + label +
    "<small>" + text(first.title) + "</small><p>" + text(sentence?.[0] || thought) +
    '</p><a href="' + href(first) + '" class="textlink">'));
}

const englishSource = join(root, "index.html");
const englishPage = join(root, "en.html");
const koreanPage = join(root, "ko", "index.html");

// Keep the existing source paths for the editorial and translation workflows.
const english = await readFile(englishSource, "utf8");
const korean = await readFile(koreanPage, "utf8");
const enHome = await homeNews(homeMetadata(englishHomeLinks(english), "en"), "en");
const koHome = await homeNews(homeMetadata(englishHomeLinks(korean), "ko"), "ko");
const applyShell = siteShell(koHome, enHome);
await writeFile(englishPage, applyShell(enHome, englishHomePath));
await writeFile(koreanPage, applyShell(koHome, "/ko"));

for await (const path of htmlFiles(root)) {
  if (path === englishSource || path === englishPage || path === koreanPage) continue;
  const html = await readFile(path, "utf8");
  const route = "/" + relative(root, path).split(sep).join("/").slice(0, -5);
  const normalized = /<html\b[^>]*\blang="en(?:-[\w]+)?"/i.test(html) ? englishHomeLinks(html) : html;
  const updated = addReportCitation(applyShell(normalized, route), route);
  if (updated !== html) await writeFile(path, updated);
}
