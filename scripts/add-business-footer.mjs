// Adds the seller information line and a support link to every page footer.
// Runs during the Vercel build (vercel.json buildCommand) so that every page,
// including news pages published later, carries the same details from
// scripts/business-info.json. The local dev server applies the same transform.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const info = JSON.parse(readFileSync(join(here, "business-info.json"), "utf8"));
const ignored = new Set(["node_modules", "pagefind", "pagefind-archive", "tmp"]);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function bizBlock(d) {
  const items = [d.name, d.ceo, d.regNo];
  if (d.mailOrderNo) items.push(d.mailOrderLabel + " " + d.mailOrderNo);
  items.push(d.address, d.phone, d.email, d.hosting);
  return '\n      <div class="footer__biz">' + items.map((t) => "<span>" + esc(t) + "</span>").join("") + "</div>";
}

export function addBusinessFooter(html) {
  if (!html.includes('class="footer__bottom"')) return html;
  const d = /<html[^>]*\blang="ko"/i.test(html) ? info.ko : info.en;
  let out = html.replace(/\s*<div class="footer__biz">[\s\S]*?<\/div>/g, "");
  out = out.replace(/(<div class="footer__legal">)([\s\S]*?)(\s*<\/div>)/, (m, open, links, close) =>
    links.includes('href="' + d.support.href + '"') ? m
      : open + links + (links.includes("\n") ? "\n          " : "") + '<a href="' + d.support.href + '">' + esc(d.support.label) + "</a>" + close);
  return out.replace(/<div class="footer__bottom">[\s\S]*?<\/div>\s*<\/div>/, (m) => m + bizBlock(d));
}

async function* htmlFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || ignored.has(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(path);
    if (entry.isFile() && entry.name.endsWith(".html")) yield path;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.argv[2] || process.cwd();
  let changed = 0;
  for await (const file of htmlFiles(root)) {
    const html = await readFile(file, "utf8");
    const next = addBusinessFooter(html);
    if (next !== html) { await writeFile(file, next); changed++; }
  }
  console.log("[business-footer] updated " + changed + " pages");
}
