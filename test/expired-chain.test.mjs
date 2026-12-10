// A chain whose every expiration has passed, and the Brief tab with nothing built yet, rendered headlessly.   `node --test test/expired-chain.test.mjs`
// The feed stores a chain's nearest eight expirations. During the Cboe block of Nov 2026 the last good SPX read (Nov 19) outlived them all by
// Dec 2, and before 2026-12-07 the Skew tab then read "NaN DTE · ATM IV —" over "Implied volatility by strike — undefined", the Chain tab
// "0 strikes · ATM straddle 0.00", the Heatseeker a header row "across 0 expiries", and Positioning / Gamma profile a misleading "No strikes
// in range." — none said why. The Brief tab also printed a literal "null" under "No brief yet" (`box.append(card, null)`). Before 2026-12-08 the
// Contract flow tab and the Flow tab's per-contract card still said "Nothing has traded on the selected expirations yet … fills in once the
// session is under way" — flow that cannot come, since the tape is each contract's session volume on live expirations. Before 2026-12-10 the
// Institutions tab's options-flow lean showed "Prints 0" with no word on why.
// Needs the pre-installed Playwright; skipped where it is not resolvable (CI runs only the math tests).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const APP = new URL("../app.html", import.meta.url);

function expiredChain(now) {
  const day = ms => new Date(ms).toISOString().slice(0, 10);
  const exps = [day(now - 18 * 86400e3), day(now - 14 * 86400e3), day(now - 7 * 86400e3)]; // every one of them before today
  const spot = 7175.83, rows = [];
  for (const exp of exps) for (let K = 6900; K <= 7450; K += 25) {
    const d = Math.max(0.02, Math.min(0.98, 0.5 + (spot - K) / 300));
    rows.push([exp, "C", K, 500, 50, 0.18, 0, d, 10, 11, 10.5]);
    rows.push([exp, "P", K, 700, 60, 0.21, 0, d - 1, 9, 10, 9.5]);
  }
  return { symbol: "SPX", spot, asOf: new Date(now - 18 * 86400e3).toISOString().slice(0, 19).replace("T", " "), delayed: true, source: "cboe-delayed", change: -147.8, changePct: -2.02, rows, cols: 11, snapshotAt: now - 18 * 86400e3 };
}
function bars(now, step, n, spot = 7175.83) { // flat synthetic bars so the Institutions tab has something real to measure
  return { symbol: "SPX", bars: Array.from({ length: n }, (_, i) => { const t = now - (n - i) * step, px = spot + Math.sin(i) * 5; return [t, px - 1, px + 3, px - 3, px, 1e8 + (i % 7) * 1e7]; }) };
}

test("app: a chain whose expirations have all passed says so on every chain and flow tab, and the Brief tab prints no stray null", async (t) => {
  let pw; try { pw = createRequire(import.meta.url)("playwright"); } catch { t.skip("playwright not installed"); return; }
  const app = fs.readFileSync(APP, "utf8");
  const now = Date.now();
  const index = JSON.stringify({ at: now - 30e3, cycle: 7, phase: "overnight", chainAt: now - 18 * 86400e3, next: 60000, ok: [], fail: [], fast: { at: now - 30e3, n: 77, nFail: 0, r429: 0 } });
  const chain = JSON.stringify(expiredChain(now));
  const daily = JSON.stringify(bars(now, 86400e3, 40)), intra = JSON.stringify(bars(now, 300e3, 60));
  const br = await pw.chromium.launch(); const pg = await br.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = []; pg.on("pageerror", e => errs.push(String(e).slice(0, 200)));
  try {
    await pg.route("**/*", route => {
      const url = route.request().url();
      if (url.startsWith("https://raw.githubusercontent.com/")) return route.abort("connectionfailed");
      if (url.startsWith("http://t/app.html")) return route.fulfill({ status: 200, contentType: "text/html", body: app });
      if (url.startsWith("http://t/data/index.json")) return route.fulfill({ status: 200, contentType: "application/json", body: index });
      if (url.startsWith("http://t/data/SPX.json")) return route.fulfill({ status: 200, contentType: "application/json", body: chain });
      if (url.startsWith("http://t/data/SPX-daily.json")) return route.fulfill({ status: 200, contentType: "application/json", body: daily });
      if (url.startsWith("http://t/data/SPX-bars.json")) return route.fulfill({ status: 200, contentType: "application/json", body: intra });
      if (url.includes("/api/")) return route.fulfill({ status: 502, contentType: "application/json", body: '{"error":"x"}' });
      return route.fulfill({ status: 404, body: "" });
    });
    await pg.goto("http://t/app.html"); await pg.waitForTimeout(2500);
    const open = async (group, tab) => {
      const ok = await pg.evaluate(([g, t]) => { const gb = [...document.querySelectorAll("#tabs .tabs-primary button")].find(x => x.textContent.trim() === g); if (!gb) return "no group " + g; gb.click(); const b = [...document.querySelectorAll("#tabs .tabs-secondary .tab")].find(x => x.textContent.trim() === t); if (!b) return "no tab " + t; b.click(); return "ok"; }, [group, tab]);
      assert.equal(ok, "ok"); await pg.waitForTimeout(500);
      return pg.evaluate(() => document.querySelector("#panel").innerText.replace(/\s+/g, " "));
    };
    const live = await pg.evaluate(() => { const S = window.__kn.S; return { demo: S.demo, exps: S.allExps.length, rows: S.chain?.rows?.length }; });
    assert.equal(live.demo, false, `the synthetic chain was taken as the real feed's, not a placeholder: ${JSON.stringify(live)}`);
    assert.equal(live.exps, 0, "every expiration in it has passed");
    const why = /Every expiration in the last chain read has passed — the latest was \d{4}-\d\d-\d\d, and the chain was read 18d ago/;
    for (const [g, tab] of [["Map", "Skew & expected move"], ["Map", "Chain"], ["Map", "Heatseeker"], ["Map", "Positioning"], ["Map", "Gamma profile"]]) {
      const txt = await open(g, tab);
      assert.match(txt, why, `${tab} says why there is nothing to price: ${txt.slice(0, 300)}`);
      assert.doesNotMatch(txt, /NaN|undefined|No strikes in range|0 strikes|across 0 expir/, `${tab} prints nothing broken: ${txt.slice(0, 300)}`);
    }
    for (const [g, tab] of [["Flow", "Contract flow"], ["Flow", "Flow"]]) { // the per-contract flow is each contract's session volume on live expirations — none here
      const txt = await open(g, tab);
      assert.match(txt, /Every expiration in the last chain read has passed — the latest was \d{4}-\d\d-\d\d, and the chain was read 18d ago \(.*No flow to show until the feed reads a fresh chain\./, `${tab} says why there is no flow: ${txt.slice(-400)}`);
      assert.doesNotMatch(txt, /Nothing has traded on the selected expirations|fills in once the session is under way/, `${tab} does not promise flow that cannot come: ${txt.slice(-400)}`);
    }
    const inst = await open("Flow", "Institutions"); // the options-flow lean counts the same prints — "Prints 0" alone said nothing about why (2026-12-10)
    assert.match(inst, /Prints 0 Every expiration in the last chain read has passed — the latest was \d{4}-\d\d-\d\d, and the chain was read 18d ago \(.*No prints to lean on until the feed reads a fresh chain\./, `Institutions says why the flow lean has no prints: ${inst.slice(0, 700)}`);
    assert.doesNotMatch(inst, /From today's volume per contract/, `no "from today's volume" note on a card with no prints: ${inst.slice(0, 700)}`);
    await pg.evaluate(() => document.getElementById("helpBtn").click()); await pg.waitForTimeout(400); // Help off folds long hints inside cards away — a state message is not help text
    const instNoHelp = await pg.evaluate(() => document.querySelector("#panel").innerText.replace(/\s+/g, " "));
    assert.match(instNoHelp, /Prints 0 Every expiration in the last chain read has passed/, `the note stays with Help off: ${instNoHelp.slice(0, 700)}`);
    await pg.evaluate(() => document.getElementById("helpBtn").click()); await pg.waitForTimeout(400);
    const seeker = await open("Map", "Heatseeker");
    assert.match(seeker, /Session map/, "the Heatseeker keeps its controls above the note, so the Session map stays reachable");
    assert.doesNotMatch(seeker, /chain \d{1,2}:\d\d [AP]M ·/, `the Heatseeker's chain time carries the date once the chain is days old: ${seeker.slice(0, 400)}`);
    const rail = await pg.evaluate(() => ["#regime", "#levels", "#read"].map(q => document.querySelector(q).innerText.replace(/\s+/g, " ")).join(" | "));
    assert.match(rail, /No live expirations/, `the rail's regime names the state instead of a gamma sign read off nothing: ${rail}`);
    assert.doesNotMatch(rail, /Negative gamma|Positive gamma|GEX \$0|is in negative gamma/, `no regime or read built from an empty book: ${rail}`);
    const brief = await open("Desk", "Brief");
    assert.match(brief, /No brief yet\. Press Build now\./);
    assert.doesNotMatch(brief, /\bnull\b/, `no stray "null" text node under the empty brief: ${brief}`);
    assert.deepEqual(errs, []);
  } finally { await br.close(); }
});
