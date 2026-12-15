// The app's built-in symbol universe and the feed's bar list stay clean: no name that no longer trades, no duplicates, and the
// halal exclusions name symbols the universe knows.   `node --test test/universe.test.mjs`
// 2026-12-15: ROKU stopped trading on 2026-11-07 (its last bar) and the feed logged `b:ROKU` every cycle for a month; Block has traded
// as XYZ since January 2025 but the app still listed SQ (Robinhood has neither symbol); ORCL was in the universe twice. The feed builds
// its bar list from the universe (scripts/snapshot.mjs, `fromApp`), so a retired name here costs a failed request every cycle.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const app = fs.readFileSync(new URL("../app.html", import.meta.url), "utf8");
const feed = fs.readFileSync(new URL("../scripts/snapshot.mjs", import.meta.url), "utf8");

// tickers that no longer trade under that symbol — keep this list short and dated
const RETIRED = { ROKU: "last bar 2026-11-07", SQ: "Block trades as XYZ since 2025-01" };

const universe = () => {
  const src = app.slice(app.indexOf("const UNIVERSE = ["), app.indexOf("];", app.indexOf("const UNIVERSE = [")));
  return [...src.matchAll(/\["([A-Z.]{1,6})","([^"]+)"\]/g)].map(m => m[1]);
};
const barList = () => {
  const m = feed.match(/process\.env\.BAR_SYMBOLS \|\| "([A-Z.,]+)"/); assert.ok(m, "the default bar list is in scripts/snapshot.mjs");
  return m[1].split(",");
};
const halalExcluded = () => {
  const src = app.slice(app.indexOf("const HALAL_EXCLUDED = {"), app.indexOf("};", app.indexOf("const HALAL_EXCLUDED = {")));
  return [...src.matchAll(/(?:^|[{ ])([A-Z.]{1,6}):"/g)].map(m => m[1]);
};

test("universe: no retired ticker, no duplicate, and every halal exclusion is a universe name", () => {
  const u = universe(); assert.ok(u.length > 150, `universe parsed (${u.length})`);
  for (const [sym, why] of Object.entries(RETIRED)) assert.ok(!u.includes(sym), `${sym} is retired (${why}) but still in UNIVERSE`);
  const dup = u.filter((s, i) => u.indexOf(s) !== i); assert.deepEqual(dup, [], "duplicate universe entries");
  assert.ok(u.includes("XYZ"), "Block is listed under its current ticker");
  const missing = halalExcluded().filter(s => !u.includes(s)); assert.deepEqual(missing, [], "halal exclusions outside the universe");
});

test("feed: the default bar list carries no retired ticker and no duplicate", () => {
  const b = barList(); assert.ok(b.length > 100, `bar list parsed (${b.length})`);
  for (const [sym, why] of Object.entries(RETIRED)) assert.ok(!b.includes(sym), `${sym} is retired (${why}) but still in BAR_SYMBOLS`);
  const dup = b.filter((s, i) => b.indexOf(s) !== i); assert.deepEqual(dup, [], "duplicate bar-list entries");
});
