import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const site = "https://metanomia.org";
const home = { ko: site + "/ko", en: site + "/en", "x-default": site + "/ko" };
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
  return html.replace(/(<a\b[^>]*?\s+href=["'])\/(?=["'#?])/gi, "$1/en");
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
await writeFile(englishPage, homeMetadata(englishHomeLinks(english), "en"));
await writeFile(koreanPage, homeMetadata(englishHomeLinks(korean), "ko"));

for await (const path of htmlFiles(root)) {
  if (path === englishSource || path === englishPage || path === koreanPage) continue;
  const html = await readFile(path, "utf8");
  if (!/<html\b[^>]*\blang="en(?:-[\w]+)?"/i.test(html)) continue;
  const updated = englishHomeLinks(html);
  if (updated !== html) await writeFile(path, updated);
}
