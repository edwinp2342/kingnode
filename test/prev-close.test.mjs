// The feed's previous close comes from Yahoo's raw `previousClose`, never the chart baseline first.   `node --test test/prev-close.test.mjs`
// 2026-12-18 (SPY's quarterly ex-dividend date): Yahoo's `chartPreviousClose` was 716.803 — the 12-17 close 719.14 less the dividend — while
// the daily series (closes.json) and Robinhood's bar carried 719.14. The feed read chartPreviousClose first, so the tape showed SPY +1.37%
// on a +1.04% day and the 09:30 settle re-judged both 12-17 closing reads against 716.80: the 15:58 BUY C (717.96 → 719.14, a hit) was
// flipped to a miss. `previousClose` is read first (the quote's own field; both are equal on an ordinary day) — but the run on this fix
// still read 716.803 after hours that night, so the settle itself leans on the daily series (test "closing read settle: the daily series'
// raw close …" in close-read.test.mjs); this file keeps the readers from going back to the chart baseline first.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { prevCloseOf, barlessPrev } from "../scripts/market.mjs";

test("prevCloseOf: the raw previousClose beats the dividend-adjusted chartPreviousClose, with sane fallbacks", () => {
  assert.equal(prevCloseOf({ chartPreviousClose: 716.803, previousClose: 719.14 }), 719.14, "ex-dividend day: the raw close");
  assert.equal(prevCloseOf({ chartPreviousClose: 689.81, previousClose: 689.81 }), 689.81, "ordinary day: equal either way");
  assert.equal(prevCloseOf({ chartPreviousClose: 7196.6 }), 7196.6, "an index without previousClose falls back to the chart baseline");
  assert.equal(prevCloseOf({ chartPreviousClose: 7196.6, previousClose: 0 }), 7196.6, "a zero previousClose is not a price");
  assert.equal(prevCloseOf({ chartPreviousClose: 716.803, previousClose: "719.14" }), 719.14, "a string is coerced");
  assert.equal(prevCloseOf({}), null); assert.equal(prevCloseOf(null), null);
});

test("no Yahoo reader puts chartPreviousClose ahead of previousClose", () => {
  for (const f of ["scripts/snapshot.mjs", "scripts/market.mjs", "api/_lib/data.js"]) {
    const src = fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
    assert.ok(!/chartPreviousClose\s*\?\?\s*(m|meta)\.previousClose/.test(src), `${f} reads the raw previous close first`);
  }
  const feed = fs.readFileSync(new URL("../scripts/snapshot.mjs", import.meta.url), "utf8");
  assert.match(feed, /prev = prevCloseOf\(m\)/, "the live quote's prev comes from prevCloseOf");
});

// 2026-12-26/27 (the weekend after the Christmas half day): Yahoo's 1d chart for ^VIX came back without candles, meta.regularMarketPrice
// 14.82 with regularMarketTime 12-24 12:15 ET, and chartPreviousClose 14.82 — the baseline of the empty session ahead, not the 12-23 close
// (15.68, which VIX-1m.json's session on the branch still carried for the same print). The tape showed VIX 0.00 all weekend. A bar-less
// quote whose prev equals its price takes the cached prev of the same print; everything else keeps Yahoo's number.
test("barlessPrev: a candle-less index quote with prev equal to its price takes the cached previous close of the same print", () => {
  const vix = { symbol: "VIX", price: 14.82, prev: 14.82, last: 14.82, t: 1798136100000, regT: 1798136100000 };
  const cached = { prev: 15.68, regT: 1798136100000 };
  assert.equal(barlessPrev(vix, 0, cached), 15.68, "the weekend case: 12-23's close, so the day change reads −0.86");
  assert.equal(barlessPrev(vix, 596, cached), 14.82, "with candles Yahoo's baseline stands, equal or not (an unchanged print at the open)");
  assert.equal(barlessPrev(vix, 0, { prev: 15.68, regT: 1798049700000 }), 14.82, "a cache from an earlier print is stale");
  assert.equal(barlessPrev(vix, 0, {}), 14.82, "nothing cached (a fresh run with no SYM-1m.json): Yahoo's number");
  assert.equal(barlessPrev(vix, 0, null), 14.82); assert.equal(barlessPrev(vix, 0, undefined), 14.82);
  assert.equal(barlessPrev({ ...vix, prev: 15.68 }, 0, { prev: 15.5, regT: 1798136100000 }), 15.68, "a bar-less quote with a real baseline keeps it");
  assert.equal(barlessPrev({ ...vix, price: 0, prev: 0 }, 0, cached), 0, "no price, nothing to fix");
  assert.equal(barlessPrev(null, 0, cached), undefined);
});

test("the fast tick caches the prev of every candle-bearing fetch by print and seeds the cache from SYM-1m.json", () => {
  const feed = fs.readFileSync(new URL("../scripts/snapshot.mjs", import.meta.url), "utf8");
  const tick = feed.slice(feed.indexOf("async function fastTick"), feed.indexOf("async function fastLoop"));
  assert.match(tick, /if \(d\.bars\.length\) lastPrev\[sym\] = \{ prev: d\.quote\.prev, regT: d\.quote\.regT \}; else d\.quote\.prev = barlessPrev\(d\.quote, 0, lastPrev\[sym\] \?\?= seedPrev\(sym\)\)/, "the worker fixes a bar-less quote before it is pushed");
  assert.match(feed, /const seedPrev = sym => \{ const s = readJSON\(`data\/\$\{sym\}-1m\.json`, null\)\?\.session; return s\?\.prevClose > 0 && s\.regularTime \? \{ prev: \+s\.prevClose, regT: s\.regularTime \} : \{\}; \}/, "the seed is the 1-minute file's session (prevClose by regularTime)");
  // the shape the seed reads is the shape the tick writes
  assert.match(tick, /session: d\.session, snapshotAt/, "SYM-1m.json carries the session block");
  assert.match(feed, /const session = \{ regularStart:[^}]*regularTime: m\.regularMarketTime \? m\.regularMarketTime \* 1000 : null, prevClose: prev \/ div/, "liveFetch's session has regularTime (= the quote's regT) and prevClose");
});
