// Chicago 18, notes and bibliography. These are standalone reports, not journal articles.
// The citation remains readable without scripts. Use the complete title and direct
// byline of this edition, never its shorter card text or the corresponding-author line.
const style = '<link rel="stylesheet" href="/css/report-citation.css?v=20261229">';
const script = '<script src="/js/report-citation.js?v=20261229" defer></script>';
const entities = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };
const esc = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const clean = s => String(s || "").replace(/[\u200B\u00ad]/g, "").replace(/\s+/g, " ").trim();
const plain = html => clean((html || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "")
  .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, k) => {
    if (!k.startsWith("#")) return entities[k] ?? all;
    return String.fromCodePoint(k[1].toLowerCase() === "x" ? parseInt(k.slice(2), 16) : Number(k.slice(1)));
  }));

function byline(authors, ko) {
  const names = authors.map(person => clean(person.name ?? person));
  if (!ko) {
    const first = authors[0];
    // Western display order in English. Prefer explicit name components for
    // compound surnames. Family-first names and organizations remain intact.
    if (first["@type"] !== "Organization" && !names[0].includes(",")) {
      if (first.familyName && first.givenName) {
        const family = clean(first.familyName);
        if (!names[0].startsWith(family + " ")) names[0] = family + ", " + clean(first.givenName);
      } else {
        names[0] = names[0].replace(/^(.+) (\S+)$/, "$2, $1");
      }
    }
  }
  if (ko || names.length === 1) return names.join(", ");
  return names.slice(0, -1).join(", ") + ", and " + names.at(-1);
}

function issueDate(html, article, ko) {
  // The cover's issue month wins over legacy sorting dates and approval dates.
  const meta = html.match(/<span class="article__meta">([\s\S]*?)<\/span>/)?.[1];
  const raw = meta?.match(/<time\b[^>]*datetime="([^"]+)"/)?.[1] || plain(meta) || clean(article.datePublished);
  const iso = raw.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?(?:T.*)?$/);
  if (!iso) return raw;
  const [, year, month, day] = iso;
  if (ko) return year + "년 " + Number(month) + "월" + (day ? " " + Number(day) + "일" : "");
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC", year: "numeric", month: "long", ...(day && { day: "numeric" })
  }).format(new Date(Date.UTC(Number(year), Number(month) - 1, Number(day || 1))));
}

export function addReportCitation(html, route) {
  if (!/^\/(?:ko\/)?articles\/[^/]+$/.test(route)) return html;
  // Use the characters' brand names in the directory and their actual role on the report.
  html = html
    .replace(/내레이션 <strong>AI 연구원 (노아|미아)<\/strong>/g, "AI 내레이션 · <strong>$1</strong>")
    .replace(/Narrated by <strong>(Noah|Mia), Metanomia AI Researcher<\/strong>/g, "AI narration · <strong>$1</strong>");
  const ko = route.startsWith("/ko/");
  const label = (kr, en) => ko ? kr : en;
  const url = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  const article = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map(m => JSON.parse(m[1])).flatMap(a => a["@graph"] || a)
    .find(a => ["Article", "Report", "ScholarlyArticle"].includes(a["@type"])) || {};
  const mast = html.split('class="rb-by"')[0];
  const title = clean(article.headline) || plain(mast.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1]);
  const subtitle = plain(mast.match(/<p class="rb-sub">([\s\S]*?)<\/p>/)?.[1]) || clean(article.alternativeHeadline);
  const full = !subtitle || title.endsWith(subtitle) ? title : title + (/[?!:。？！]$/.test(title) ? " " : ": ") + subtitle;
  const by = html.match(/class="article__author-name">([\s\S]*?)<\/div>/)?.[1];
  const writers = [...(by || "").matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map(m => plain(m[1])).filter(Boolean);
  const people = [article.author || []].flat();
  // Trust the credited byline if a source reused stale structured metadata.
  const visible = writers.length ? writers : plain(by).split(/[,·]/).map(clean).filter(Boolean);
  const sameByline = visible.length === people.length && visible.every((n,i) => n === clean(people[i]?.name));
  const authors = sameByline || !visible.length ? people : visible;
  const date = issueDate(html, article, ko);
  if (url !== "https://metanomia.org" + route || !date || !title || !authors.length ||
      authors.some(n => !clean(n.name ?? n)) || !html.includes("</article>")) {
    throw new Error("Incomplete report citation for " + route);
  }
  const publisher = label("메타노미아", "Metanomia");
  const dot = /[.?!。？！]$/.test(full) ? "" : ".";
  const entry = esc(byline(authors, ko)) + ". <cite>" + esc(full) + "</cite>" + dot +
    " " + publisher + ", " + esc(date) + '. <span dir="ltr">' + esc(url) + "</span>.";
  const block = [
    '<!-- report-citation:start -->',
    '      <details class="rb-width report-citation">',
    '        <summary>' + label("이 보고서 인용하기", "Cite this report") + '</summary>',
    '        <div class="report-citation__body">',
    '          <div class="report-citation__format">' + label("시카고 18판 · 참고문헌", "Chicago 18 · Bibliography") + '</div>',
    '          <p class="report-citation__entry" tabindex="-1" dir="ltr">' + entry + '</p>',
    '          <div class="report-citation__actions"><button type="button" hidden>' + label("인용 복사", "Copy citation") + '</button><span role="status" aria-live="polite"></span></div>',
    '        </div>',
    '      </details>',
    '      <!-- report-citation:end -->'
  ].join("\n");
  if (!html.includes(style)) html = html.replace("</head>", "  " + style + "\n</head>");
  if (!html.includes(script)) html = html.replace("</head>", "  " + script + "\n</head>");
  const existing = /<!-- report-citation:start -->[\s\S]*?<!-- report-citation:end -->/;
  return existing.test(html) ? html.replace(existing, () => block) :
    html.replace("</article>", () => "  " + block + "\n    </article>");
}
