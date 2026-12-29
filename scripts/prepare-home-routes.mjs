import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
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

const englishSource = join(root, "index.html");
const englishPage = join(root, "en.html");
const koreanPage = join(root, "ko", "index.html");

// Keep the existing source paths for the editorial and translation workflows.
const english = await readFile(englishSource, "utf8");
const korean = await readFile(koreanPage, "utf8");
const enHome = homeMetadata(englishHomeLinks(english), "en");
const koHome = homeMetadata(englishHomeLinks(korean), "ko");
const applyShell = siteShell(koHome, enHome);
await writeFile(englishPage, applyShell(enHome, englishHomePath));
await writeFile(koreanPage, applyShell(koHome, "/ko"));

for await (const path of htmlFiles(root)) {
  if (path === englishSource || path === englishPage || path === koreanPage) continue;
  const html = await readFile(path, "utf8");
  const route = "/" + relative(root, path).split(sep).join("/").slice(0, -5);
  const normalized = /<html\b[^>]*\blang="en(?:-[\w]+)?"/i.test(html) ? englishHomeLinks(html) : html;
  const updated = applyShell(normalized, route);
  if (updated !== html) await writeFile(path, updated);
}
