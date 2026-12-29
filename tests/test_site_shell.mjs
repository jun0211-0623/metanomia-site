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

test("Home links in both About pages keep their language after the deployment build", t => {
  const dir = mkdtempSync(join(tmpdir(), "metanomia-home-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "ko"));
  for (const name of ["index.html", "ko/index.html", "about.html", "ko/about.html"]) {
    writeFileSync(join(dir, name), read(name));
  }
  writeFileSync(join(dir, "absolute.html"), read("about.html").replace(
    /class="cat-back" href="[^"]+"/, 'class="cat-back" href="https://metanomia.org/#newsletter"'));
  execFileSync(process.execPath, [fileURLToPath(new URL("scripts/prepare-home-routes.mjs", root))], { cwd: dir });
  for (const [name, target] of [["about.html", "/en"], ["ko/about.html", "/ko"], ["absolute.html", "/en#newsletter"]]) {
    assert.ok(readFileSync(join(dir, name), "utf8").includes('class="cat-back" href="' + target + '"'), name);
  }
});

for (const prefix of ["ko/", ""]) {
  const home = read(prefix + "index.html");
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

