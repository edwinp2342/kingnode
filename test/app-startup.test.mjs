// Startup order in app.html: the feed-health read waits for the host's data base to be chosen.   `node --test test/app-startup.test.mjs`
// Before 2026-12-04 `loadFeedStatus()` fired before `detectServer()` had resolved, so the first index.json read always went to the
// raw-GitHub CDN copy — on a same-origin host (Railway, the desktop server) or the bundled preview that meant a minute of "no index yet"
// (or the live loop's status next to a bundled snapshot) before the 60-second retry read the right file. Needs the pre-installed
// Playwright; skipped where it is not resolvable (CI runs only math.test.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const APP = new URL("../app.html", import.meta.url);

test("app: the first index.json read goes to the host's own data/ once it is there, and the Data status card knows the loop at once", async (t) => {
  let pw; try { pw = createRequire(import.meta.url)("playwright"); } catch { t.skip("playwright not installed"); return; } // require, not import: the pre-installed copy resolves through NODE_PATH
  const app = fs.readFileSync(APP, "utf8");
  const now = Date.now();
  const index = JSON.stringify({ at: now - 30e3, cycle: 7, phase: "overnight", chainAt: now - 3600e3, next: 60000, ok: [], fail: [], fast: { at: now - 30e3, n: 77, nFail: 0, r429: 0 } });
  const hits = [];
  const br = await pw.chromium.launch(); const pg = await br.newPage();
  const errs = []; pg.on("pageerror", e => errs.push(String(e).slice(0, 200)));
  try {
    await pg.route("**/*", route => {
      const url = route.request().url(); if (url.includes("index.json")) hits.push(url);
      if (url.startsWith("http://t/app.html")) return route.fulfill({ status: 200, contentType: "text/html", body: app });
      if (url.startsWith("http://t/data/index.json")) return route.fulfill({ status: 200, contentType: "application/json", body: index });
      if (url.includes("/api/")) return route.fulfill({ status: 502, contentType: "application/json", body: '{"error":"x"}' });
      return route.fulfill({ status: 404, body: "" });
    });
    await pg.goto("http://t/app.html"); await pg.waitForTimeout(1500);
    assert.ok(hits.length >= 2, `the detector and the feed-health read both asked for index.json (${hits.length} requests)`);
    assert.ok(hits.every(u => u.startsWith("http://t/data/index.json")), `every index.json read used the same-origin data/ base, none the GitHub CDN: ${hits.join(" ")}`);
    const row = await pg.evaluate(() => { const cells = [...document.querySelectorAll("#dstatus *")].map(e => e.textContent.trim()); const i = cells.indexOf("Feed loop"); return i >= 0 ? cells[i + 1] : null; });
    assert.ok(row && !/no index yet/.test(row), `the Feed loop row carries the loop's phase and write time on the first paint, not "no index yet": ${row}`);
    assert.match(row, /overnight/);
    assert.deepEqual(errs, []);
  } finally { await br.close(); }
});

test("app: every feed file read at startup waits for the host's data/ — the Macro tab shows readings on a same-origin host whose CDN route is dead", async (t) => {
  let pw; try { pw = createRequire(import.meta.url)("playwright"); } catch { t.skip("playwright not installed"); return; }
  // Before 2026-12-06 only the feed-health read awaited `detectServer()`; `load()` fired in the same tick, so macro.json, market.json, breadth.json,
  // the symbol snapshot and the universe went to the raw-GitHub CDN first. When that route is unreachable (a desktop server offline, a Railway box
  // behind an egress rule), the miss was remembered — the Macro tab said "The feed has not written macro.json yet" for five minutes beside a feed that had.
  const app = fs.readFileSync(APP, "utf8");
  const now = Date.now();
  const index = JSON.stringify({ at: now - 30e3, cycle: 7, phase: "overnight", chainAt: now - 3600e3, next: 60000, ok: [], fail: [], fast: { at: now - 30e3, n: 77, nFail: 0, r429: 0 } });
  const macro = JSON.stringify({ at: now - 600e3, sources: { yields: "ok · 4/4", nyfed: "ok", bls: "ok" }, data: { fedFunds: { range: "3.75–4.00%", asOf: "2026-12-03", src: "inferred from EFFR" }, effr: { date: "2026-12-03", rate: 3.89 }, unemployment: { period: "2026-11", rate: 4, prior: 4.1 }, asOf: new Date(now).toISOString() }, releases: [] });
  const cdn = [];
  const br = await pw.chromium.launch(); const pg = await br.newPage();
  const errs = []; pg.on("pageerror", e => errs.push(String(e).slice(0, 200)));
  try {
    await pg.route("**/*", route => {
      const url = route.request().url();
      if (url.startsWith("https://raw.githubusercontent.com/")) { cdn.push(url.replace(/\?.*/, "").split("/data/")[1]); return route.abort("connectionfailed"); }
      if (url.startsWith("http://t/app.html")) return route.fulfill({ status: 200, contentType: "text/html", body: app });
      if (url.startsWith("http://t/data/index.json")) return route.fulfill({ status: 200, contentType: "application/json", body: index });
      if (url.startsWith("http://t/data/macro.json")) return route.fulfill({ status: 200, contentType: "application/json", body: macro });
      if (url.includes("/api/")) return route.fulfill({ status: 502, contentType: "application/json", body: '{"error":"x"}' });
      return route.fulfill({ status: 404, body: "" });
    });
    await pg.goto("http://t/app.html"); await pg.waitForTimeout(1500);
    assert.deepEqual(cdn, [], `no feed file was asked of the CDN once the host had its own data/: ${cdn.join(" ")}`);
    await pg.evaluate(() => { for (const g of document.querySelectorAll("#tabs .tabs-primary button")) { g.click(); const b = [...document.querySelectorAll("#tabs .tabs-secondary .tab")].find(x => x.textContent.trim() === "Macro"); if (b) { b.click(); return; } } throw new Error("no Macro tab"); });
    await pg.waitForTimeout(600);
    const readings = await pg.evaluate(() => { const h2 = [...document.querySelectorAll("#panel h2")].find(e => /latest readings/i.test(e.textContent)); return h2 ? h2.parentElement.innerText.replace(/\s+/g, " ") : null; });
    assert.ok(readings, "the Macro tab has its Latest readings card");
    assert.match(readings, /Unemployment 4%/, `the readings come from the host's macro.json on the first open: ${readings}`);
    assert.doesNotMatch(readings, /has not written macro\.json/);
    assert.deepEqual(errs, []);
  } finally { await br.close(); }
});
