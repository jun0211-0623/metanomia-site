// Build the archive search index (Pagefind) from data/openalex/works-*.jsonl
// plus the curated papers in data/archive.json.
//
// Runs on Vercel at deploy time (see vercel.json buildCommand), so the index
// itself is never committed. Locally:
//   npm install --prefix /tmp/pf pagefind@1.6.0 && PAGEFIND_PREFIX=/tmp/pf node scripts/build-archive-index.mjs
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const prefix = process.env.PAGEFIND_PREFIX || "/tmp/pf";
const pagefind = await import(pathToFileURL(join(prefix, "node_modules/pagefind/lib/index.js")).href);

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const norm = (s) => String(s ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function page({ title, authors, venue, year, date, cites, editorial, keywords = [], aliases = [], topics, oa, curated, type, lang, tab }) {
  const meta = (k, v) => (v === undefined || v === null || v === "" ? "" : `<span data-pagefind-meta="${k}:${esc(v)}"></span>`);
  return `<html lang="en"><body>
<h1>${esc(title)}</h1>
<p data-pagefind-weight="3">${esc(authors)}</p>
<p data-pagefind-weight="0.2">${esc(venue)}</p>
${editorial ? `<p>${esc(editorial)}</p>` : ""}
${aliases.length ? `<p data-pagefind-weight="7">${esc(aliases.join(", "))}</p>` : ""}
${keywords.length ? `<p data-pagefind-weight="3">${esc(keywords.join(", "))}</p>` : ""}
${topics ? `<p>${esc(topics)}</p>` : ""}
<div data-pagefind-ignore>
${meta("authors", authors)}${meta("venue", venue)}${meta("year", year)}${meta("cites", cites)}${meta("oa", oa)}${meta("tab", tab)}${meta("lang",lang || "xx")}${meta("topics", topics)}${meta("is_curated", curated ? "1" : "")}${meta("type", type)}
${meta("aliases", aliases.join("|"))}${meta("keywords", keywords.join("|"))}
${meta("unclassified", !curated && !tab ? "1" : "")}
<span data-pagefind-filter="year">${esc(year)}</span>
<span data-pagefind-filter="lang">${esc(lang || "xx")}</span>
${(tab || !curated) ? `<span data-pagefind-filter="tab">${esc(tab || "other")}</span>` : ""}
<span data-pagefind-filter="set">${curated ? "curated" : "all"}</span>
<span data-pagefind-sort="cites">${String(cites || 0).padStart(7, "0")}</span>
<span data-pagefind-sort="rank">${curated ? "9999999" : String(cites || 0).padStart(7, "0")}</span>
<span data-pagefind-sort="date">${esc(date || `${year}-01-01`)}</span>
</div>
</body></html>`;
}

const authorLine = (w) => {
  const names = (w.authors ?? []).slice(0, 5).join(", ").replace(/<\/?p>|<sup>\d+<\/sup>/gi, "");
  return w.n_authors > 5 ? `${names} et al.` : names;
};

function subjectLine(work) {
  const names = [...(work.keywords ?? []), ...(work.topics ?? []), work.oa_topic, work.oa_subfield];
  const unique = new Map();
  for (const name of names) {
    if (name && !unique.has(name.toLowerCase())) unique.set(name.toLowerCase(), name);
  }
  return Array.from(unique.values()).slice(0, 5).join(", ");
}

const { index, errors } = await pagefind.createIndex({ forceLanguage: "en", maxFragments: 2000 });
if (errors.length) throw new Error(errors.join("\n"));

// Curated papers first: they replace any OpenAlex duplicate with the same title.
const archive = JSON.parse(readFileSync(join(ROOT, "data/archive.json"), "utf8"));
const curatedTitles = new Set();
const seenUrls = new Set(); // Pagefind keeps one record per URL, so skip repeats ourselves
for (const p of archive.papers) {
  curatedTitles.add(norm(p.title));
  if (p.titleEn) curatedTitles.add(norm(p.titleEn));
  seenUrls.add(p.url);
  const aliases = [...(p.searchAliases ?? []), p.titleEn].filter(Boolean);
  const editorial = [p.cite, p.ko, p.en].filter(Boolean).join(" ").replace(/<[^>]+>/g, " ");
  const added = await index.addHTMLFile({
    url: p.url,
    content: page({ title: p.title, year: p.year, editorial, keywords: p.keywords, aliases, curated: true, type: p.type, lang: p.language || "en", tab: p.topic }),
  });
  if (added.errors.length) throw new Error(added.errors.join("\n"));
}

let n = 0;
const records = [];
const dir = join(ROOT, "data/openalex");
// Use the same editorial topic decisions as the archive page counts.
const overrides = JSON.parse(readFileSync(join(dir, "topic-overrides.json"), "utf8"));
const excluded = new Set(readFileSync(join(dir, "exclude.txt"), "utf8").split("\n")
  .map((line) => line.split("#", 1)[0].trim()).filter(Boolean));
const lines = readdirSync(dir).sort().filter((f) => /^works-\d+\.jsonl$/.test(f)).flatMap((f) => readFileSync(join(dir, f), "utf8").split("\n"));
for (const line of lines) {
  if (!line) continue;
  const w = JSON.parse(line);
  if (Object.hasOwn(w, "abstract") || Object.hasOwn(w, "abstract_inverted_index")) {
    throw new Error(`OpenAlex record ${w.id} contains an abstract field in the public dataset`);
  }
  if (excluded.has(w.id) || curatedTitles.has(norm(w.title)) || !w.url || seenUrls.has(w.url)) continue;
  seenUrls.add(w.url);
  records.push({ t: w.title, a: authorLine(w), v: w.venue || "", k: subjectLine(w),
    u: w.url, o: w.oa_url && w.oa_url !== w.url ? w.oa_url : "", y: Number(w.year),
    p: overrides[w.id] ?? w.tab ?? "other", l: w.lang || "xx", cites: w.cites || 0 });
  const res = await index.addHTMLFile({
    url: w.url,
    content: page({ title: w.title, authors: authorLine(w), venue: w.venue, year: w.year, date: w.date, cites: w.cites, topics: subjectLine(w), lang: w.lang, tab: overrides[w.id] ?? w.tab, oa: w.oa_url && w.oa_url !== w.url ? w.oa_url : "" }),
  });
  if (res.errors.length) throw new Error(res.errors.join("\n"));
  n += 1;
}

const out = await index.writeFiles({ outputPath: join(ROOT, "pagefind-archive") });
if (out.errors.length) throw new Error(out.errors.join("\n"));
console.log(`archive index: ${archive.papers.length} curated + ${n} OpenAlex works -> pagefind-archive/`);

  // An explicit field search should not read every matching Pagefind fragment.
  // Load just one column and the small filter table, then fetch visible records only.
  // A content-specific path prevents a refresh from mixing old and new row numbers.
  const block = 256;
  const id = createHash("sha256").update(JSON.stringify(records)).digest("hex").slice(0,16);
  const write = (name, data) => writeFileSync(join(ROOT,"pagefind-archive",name + ".json"), JSON.stringify(data));
  for (const key of ["a","t","v","k"]) write(id+"-"+key, records.map(r=>r[key]));
  write(id+"-meta", records.map(r=>[r.y,r.l,r.p,r.cites]));
  for (let i=0; i<records.length; i+=block) write(id+"-rows-"+(i/block), records.slice(i,i+block));
  write("fields", { id, block, count: records.length });

await pagefind.close();
