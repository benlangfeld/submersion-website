// The /b page shows a buddy card, which describes a person. The card stays
// in the URL fragment, which never reaches a server, and the page reads it
// in the browser. Nothing else may run on the page that could read it too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../b.html", import.meta.url), "utf8");

test("b.html runs only its own page script", () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>/gi)].map((m) => m[0]);
  assert.deepEqual(scripts, ['<script type="module" src="/passport/b-page.js">']);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(html, /javascript:/i);
});

test("b.html stays out of search results and sends no referrer", () => {
  assert.match(html, /<meta name="robots" content="noindex" \/>/);
  assert.match(html, /<meta name="referrer" content="no-referrer" \/>/);
});

test("b.html offers the app on both stores", () => {
  assert.match(html, /href="https:\/\/apps\.apple\.com\/us\/app\/submersion-dive-log\/id6757456915"/);
  assert.match(html, /href="https:\/\/play\.google\.com\/store\/apps\/details\?id=app\.submersion"/);
  assert.match(html, /href="\/#download"/);
});

test("b.html embeds nothing that could load or send more", () => {
  assert.doesNotMatch(html, /<(base|iframe|frame|object|embed|form|portal)\b/i);
  assert.doesNotMatch(html, /rel="(modulepreload|prefetch|prerender|preload)"/i);
});

test("b.html has the browser enforce that the page sends nothing", () => {
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)" \/>/.exec(html);
  assert.ok(csp, "Content-Security-Policy meta");
  const directives = Object.fromEntries(
    csp[1].split(";").map((d) => d.trim().split(/\s+/)).map(([name, ...values]) => [name, values]),
  );
  assert.deepEqual(directives["default-src"], ["'none'"]);
  assert.deepEqual(directives["script-src"], ["'self'"]);
  assert.deepEqual(directives["connect-src"], ["'none'"]);
  assert.deepEqual(directives["base-uri"], ["'none'"]);
  assert.deepEqual(directives["form-action"], ["'none'"]);
  // It comes before anything it governs.
  assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf("<link"));
});

test("every state offers the app", () => {
  for (const id of ["card", "invalid", "info"]) {
    const section = new RegExp(`<section id="${id}"[\\s\\S]*?</section>`).exec(html)[0];
    assert.match(section, /class="actions"/, id);
  }
});

// The page script and every module it imports, by following imports.
function pageModules() {
  const seen = new Map();
  const visit = (url) => {
    if (seen.has(url.href)) return;
    const js = readFileSync(url, "utf8");
    seen.set(url.href, js);
    for (const [, spec] of js.matchAll(/^import\s[^;]*?from\s+"([^"]+)";/gms)) visit(new URL(spec, url));
  };
  visit(new URL("../passport/b-page.js", import.meta.url));
  return seen;
}

test("the page's scripts never send what they read anywhere", () => {
  const modules = pageModules();
  assert.ok(modules.size >= 5, [...modules.keys()].join(", "));
  const sends =
    /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|import\(|new Image|\.src\s*=|window\.open|location\s*=|location\.(assign|replace|href)|innerHTML|outerHTML|insertAdjacentHTML|document\.write|localStorage|sessionStorage|indexedDB|document\.cookie/;
  for (const [url, js] of modules) assert.doesNotMatch(js, sends, url);
});

test("another card opened in the same tab replaces the one shown", () => {
  // A link that differs only after the # does not reload the page.
  const js = readFileSync(new URL("../passport/b-page.js", import.meta.url), "utf8");
  assert.match(js, /addEventListener\("hashchange", \(\) => window\.location\.reload\(\)\)/);
});
