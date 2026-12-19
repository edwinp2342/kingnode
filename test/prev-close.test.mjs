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
import { prevCloseOf } from "../scripts/market.mjs";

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
