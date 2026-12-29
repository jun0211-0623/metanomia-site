// Run with node --test tests/test_site_shell.mjs before a release or after a template change.
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { siteShell } from "../scripts/site-shell.mjs";

const root = new URL("../", import.meta.url);
const read = name => readFileSync(new URL(name, root), "utf8");
const render = siteShell(read("ko/index.html"), read("index.html"));
const footer = /<footer\b[^>]*>[\s\S]*?<\/footer>/;
const switcher = /class="nav__lang" href="([^"]+)"/;

test("Home links and the no-script news edition keep their language after the deployment build", t => {
  const dir = mkdtempSync(join(tmpdir(), "metanomia-home-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "ko"));
  for (const name of ["index.html", "ko/index.html", "about.html", "ko/about.html"]) {
    writeFileSync(join(dir, name), read(name));
  }
  for (const [file, href] of [["absolute.html", "https://metanomia.org/#newsletter"], ["relative.html", "/"]]) {
    writeFileSync(join(dir, file), read("about.html").replace('<main id="main-content">',
      '<main id="main-content"><a class="cat-back" href="' + href + '">Back to Home</a>'));
  }
  mkdirSync(join(dir, "data"));
  const build = () => execFileSync(process.execPath,
    [fileURLToPath(new URL("scripts/prepare-home-routes.mjs", root))], { cwd: dir });
  const feeds = (dates) => {
    for (const lang of ["en", "ko"]) {
      const items = dates.map(([date_kst, slug]) => ({
        date_kst, slug, title: lang + " <" + slug + "> $&", metanomia_thought: lang + " 3.1 units. Next."
      }));
      writeFileSync(join(dir, "data", lang === "ko" ? "crypto-news.json" : "crypto-news.en.json"),
        JSON.stringify({ items }));
    }
  };
  const check = (name, lang, slugs) => {
    const grid = readFileSync(join(dir, name), "utf8").match(/<div class="newsgrid"[\s\S]*?<\/aside>/)[0];
    const prefix = lang === "ko" ? "/ko/crypto-news-" : "/crypto-news-";
    assert.deepEqual([...grid.matchAll(/href="([^"]+)"/g)].map(match => match[1]),
      [...slugs, slugs[0]].map(slug => prefix + slug));
    assert.ok(grid.includes("<small>" + lang + " &lt;" + slugs[0] + "&gt; $&amp;</small>"));
    assert.ok(grid.includes("<p>" + lang + " 3.1 units.</p>"));
    return grid;
  };
  feeds([["2026-12-28", "older"], ["2026-12-29", "z"], ["2026-12-29", "a"]]);
  build();
  const first = check("ko/index.html", "ko", ["z", "a"]);
  check("en.html", "en", ["z", "a"]);
  build();
  assert.equal(check("ko/index.html", "ko", ["z", "a"]), first);
  feeds([["2026-12-28", "z"], ["2026-12-28", "a"], ["2026-12-30", "new"]]);
  build();
  check("ko/index.html", "ko", ["new", "a"]);
  check("en.html", "en", ["new", "a"]);
  for (const [name, target] of [["about.html", "/en"], ["ko/about.html", "/ko"]]) {
    const page = readFileSync(join(dir, name), "utf8");
    assert.ok(page.includes('class="c3-brand" href="' + target + '"'), name);
    assert.equal(page.split('id="fix"').length - 1, 1, name);
    assert.ok(page.includes('href="mailto:libertas.hson@gmail.com?subject='), name);
  }
  for (const [name, target] of [["relative.html", "/en"], ["absolute.html", "/en#newsletter"]]) {
    assert.ok(readFileSync(join(dir, name), "utf8").includes('class="cat-back" href="' + target + '"'), name);
  }
});

for (const prefix of ["ko/", ""]) {
  const home = read(prefix + "index.html");
  test("Report correction link points to the matching overview for /" + prefix, () => {
    const links = home.match(footer)[0];
    assert.equal(links.split('href="/' + prefix + 'about#fix"').length - 1, 1);
    assert.ok(links.includes('href="mailto:libertas.hson@gmail.com"'));
  });
  const pages = [
    "about.html", "members.html", "contact.html", "publications.html", "papers.html",
    "archive.html", "crypto-news.html", "crypto-news-detail.html",
    ...["people/", "articles/", "papers/", "series/"].flatMap(folder =>
      readdirSync(new URL(prefix + folder, root)).filter(name => name.endsWith(".html"))
        .map(name => folder + name)),
    ...readdirSync(new URL(prefix || "./", root)).filter(name => /^crypto-news-\d.*\.html$/.test(name))
  ];
  test("Consistent site navigation for " + (prefix ? "Korean" : "English"), () => {
    for (const file of pages) {
      const path = prefix + file;
      const route = "/" + path.slice(0, -5);
      const input = read(path);
      const output = render(input, route);
      assert.ok(render(output, route) === output, "Repeated build changed " + path);
      assert.equal(output.match(footer)?.[0], home.match(footer)?.[0], path);
      assert.equal(output.match(switcher)?.[1], input.match(switcher)?.[1], path);
      for (const token of ['id="navToggle"', 'id="drawer"', 'id="c3-drop0"', 'id="c3-drop1"',
        'src="/js/front-nav.js', 'href="/css/site-shell.css', 'src="/js/search.js']) {
        assert.equal(output.split(token).length - 1, 1, path + " " + token);
      }
      assert.ok(!output.includes("getElementById('navToggle')"), path + " still has a legacy handler");
      const alerts = input.includes('id="newsletter"') ? "#newsletter" : "/" + prefix + "publications#newsletter";
      const header = output.match(/<header\b[^>]*id="siteNav"[^>]*>[\s\S]*?<\/header>/)[0];
      assert.equal(header.split('href="' + alerts + '"').length - 1, 1, path);
      const publicationLinks = header.match(/id="c3-drop1"[^>]*>([\s\S]*?)<\/div>/)[1];
      const researchLinks = header.match(/aria-labelledby="c3-group1"[^>]*>([\s\S]*?)<\/section>/)[1];
      for (const group of [publicationLinks, researchLinks]) {
        assert.deepEqual([...group.matchAll(/href="([^"]+)"/g)].map(match => match[1]),
          ["/" + prefix + "publications", "/" + prefix + "papers"], path);
      }
      const body = html => html.slice(html.indexOf("</header>"), html.indexOf("<footer"));
      assert.ok(body(input) === body(output), path + " content changed");
    }
  });
}

