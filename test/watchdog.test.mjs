// Feed watchdog: stale means "longer than the loop's own cadence allows", not a fixed ten minutes.   `node --test test/watchdog.test.mjs`
import test from "node:test";
import assert from "node:assert/strict";
import { feedAge, feedIsStale, staleAfterMin } from "../scripts/watchdog.mjs";

const MIN = 60000;

test("watchdog: the stale threshold follows index.json's cadence, and a weekend heartbeat at 10.5 minutes is not a dead feed", () => {
  const now = Date.parse("2026-11-29T19:40:00Z");
  // market hours: the loop writes every minute → the floor of ten minutes applies
  assert.equal(staleAfterMin({ next: 60000 }), 10);
  assert.equal(feedIsStale({ at: now - 9.5 * MIN, next: 60000 }, now), false);
  assert.equal(feedIsStale({ at: now - 10 * MIN, next: 60000 }, now), true);
  // closed (weekend / holiday): the loop ticks every ten minutes → fifteen minutes before it counts as stale
  assert.equal(staleAfterMin({ next: 600000 }), 15);
  assert.equal(feedIsStale({ at: now - 10.8 * MIN, next: 600000 }, now), false, "the 10-minute closed-phase tick seen 2026-11-26 is healthy");
  assert.equal(feedIsStale({ at: now - 14.9 * MIN, next: 600000 }, now), false);
  assert.equal(feedIsStale({ at: now - 15 * MIN, next: 600000 }, now), true);
  // the fast tick's own timestamp counts as a write
  assert.equal(feedIsStale({ at: now - 20 * MIN, fast: { at: now - 2 * MIN }, next: 600000 }, now), false);
  // no index at all, or one without a cadence: the old ten-minute rule
  assert.equal(feedIsStale(null, now), true);
  assert.equal(feedAge(null, now).ageMin, Infinity);
  assert.equal(staleAfterMin({}), 10);
  assert.equal(feedIsStale({ at: now - 12 * MIN }, now), true);
  // the real 2026-11-29 outage: index.json last written 18:51:51Z while closed, checked at 19:42Z → stale
  const outage = { at: Date.parse("2026-11-29T18:51:51Z"), next: 600000, fast: { at: Date.parse("2026-11-29T18:49:34Z") } };
  assert.equal(feedIsStale(outage, Date.parse("2026-11-29T19:42:00Z")), true);
  assert.ok(feedAge(outage, Date.parse("2026-11-29T19:42:00Z")).ageMin > 50);
});
