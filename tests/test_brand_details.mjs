import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { addReportCitation as render } from "../scripts/report-citation.mjs";
const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");


test('The public menu is quiet for guests and signed-in visitors can still sign out', () => {
  let session, events = 0;
  const listeners = {};
  const element = () => ({ dataset: {}, setAttribute() {}, appendChild(){}, append(){}, insertBefore(){},
    querySelector(){return null}, addEventListener(name, cb){listeners[this.textContent + ':' + name] = cb} });
  let added = 0;
  const right = Object.assign(element(), {insertBefore(){added++}});
  const auth = {onAuthStateChange(fn){session = fn}};
  const env = {
    document: {documentElement:{lang:'ko'},querySelector:()=>right,createElement:element,
      dispatchEvent(){events++}, addEventListener(){}},
    createClient:()=>({ auth }), CustomEvent:class {}
  };
  const script = read('js/auth.js').replace(/^import .+$/m,'').replace(/^export /gm,'');
  runInNewContext(script,env);
  session('INITIAL_SESSION',null);
  assert.equal(added,0);
  session('SIGNED_IN',{user:{email:'test@example.org'}});
  assert.equal(added,1);
  assert.equal(events,2);
  assert.equal(typeof listeners['로그아웃:click'], 'function');
  assert.doesNotMatch(script,/\/store-test/);
});

test('Editorial credits, bibliographies and links are generated once per language', () => {
  for (const prefix of ['ko/','']) {
    const folder=prefix+'articles/';
    const names=readdirSync(new URL('../'+folder,import.meta.url)).filter(s=>s.endsWith('.html'));
    assert.ok(names.length > 0);
    for (const file of names) {
      const route='/'+folder+file.slice(0,-5);
      const html=render(read(folder+file),route);
      assert.equal((html.match(/class="report-citation__entry"/g)||[]).length,1);
      const entry=html.match(/<p class="report-citation__entry".*?<\/p>/)[0];
      assert.ok(entry.includes('https://metanomia.org'+route+'</span>.'),route);
      if(html.includes('class="rb-credit"')) assert.doesNotMatch(html,/class="rb-credit".*?(AI 연구원|AI Researcher)/i);
      assert.equal(render(html,route),html);
      if(file==='bitcoin-quantum-computing.html') {
        assert.ok(entry.includes(prefix?'김연경, 손혜민.':'Kim, Yonkyung, and Hyemin Son.'));
        assert.ok(entry.includes(prefix?'2026년 5월':'May 2026'));
        assert.doesNotMatch(entry,/Taemin|오태민/);
      }
    }
  }
});

test('Member directory has the same profile sequence in both languages', () => {
  const paths = prefix => Array.from(read(prefix+'members.html').matchAll(/class="person__profile"[^>]*href="\/(?:ko\/)?people\/([^"]+)"/g),m=>m[1]);
  const ko=paths('ko/');
  assert.ok(ko.length>0);
  assert.deepEqual(ko,paths(''));
  assert.equal(ko.length,new Set(ko).size);
});
