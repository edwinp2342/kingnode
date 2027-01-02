// Feed health check (scripts/health.mjs): the nightly step-3 checks as one pure function.   `node --test test/health.test.mjs`
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { assessHealth, assessRuns, formatHealth, FILES, calendarRunway } from "../scripts/health.mjs";
import { NYSE_HOLIDAYS, NYSE_HALF_DAYS } from "../scripts/market-clock.mjs";

const MIN = 60000, HOUR = 3600e3, DAY = 86400e3;
// Saturday 2026-12-19 23:58 ET (Sunday 04:58Z): the feed closed, the last session Friday 12-18, the values from the data branch that night
const NOW = Date.parse("2026-12-20T04:58:00Z");
const syms = {}; for (const s of ["SPX", "SPY", "QQQ", "NVDA"]) syms[s] = { n: 2512, at: NOW - 3.25 * DAY };
const pair = (date, outcome) => [{ date, label: "15:50", kind: "call", side: "BUY", grade: "B", outcome: { close: 727.33, ...outcome } }, { date, label: "15:58", kind: "final", side: "BUY", grade: "A", outcome: { close: 727.33, ...outcome } }];
function files(over = {}) {
  return {
    "index.json": { at: NOW - 9 * MIN, cycle: 11, phase: "closed", chainAt: NOW - 726 * HOUR, next: 600000, run: "50573934434",
      fail: ["cb:COF:http 403", "cb:LSCC:http 403"], fast: { at: NOW - 9 * MIN, n: 77, bars: 77, nFail: 0, r429: 0 },
      sweep: { at: NOW - 2 * HOUR, ms: 47259, n: 5032, ok: 5032, r429: 0 }, push: { n: 14, lastMs: 3431, slow: 0 }, history: { have: 77, total: 77 } },
    "close-read.json": { date: "2026-12-18", label: "15:58", side: "BUY", grade: "B", score: 52, factors: { flow: { total: 40668337182 }, market: { total: 147679442704 } },
      outcome: { close: 727.33, hit: true } },
    "close-reads.json": { reads: [...new Array(48), ...pair("2026-12-17", { hit: true, official: true, src: "daily" }), ...pair("2026-12-18", { hit: true })], // Thursday's pair settled Friday 09:30, Friday's owed Monday
      record: { all: { n: 15, hits: 9 }, byGrade: { C: { n: 10, hits: 4 }, B: { n: 3, hits: 3 } } } },
    "anomalies.json": { date: "2026-11-19", n: 40, counts: { A: 9, B: 31, C: 0 }, items: [...Array(40)].map((_, i) => ({ sym: i < 3 ? "XLP" : "S" + i })) },
    "hist/index.json": { syms },
    "macro.json": { at: NOW - 63 * MIN, sources: { calendar: "static · verified 2026-12-02", yields: "ok · 4/4", bls: "ok · cpi", nyfed: "ok · EFFR 4.14% on 2026-12-17" }, data: { cpi: { period: "2026-11" } } },
    "breadth.json": { at: NOW - 2 * HOUR, day: "2026-12-18", adv: 1828, dec: 890, above50: 39.6 },
    "scan.json": { at: NOW - 30 * DAY, core: [...Array(77)].map((_, i) => "C" + i), tierB: [...Array(150)].map((_, i) => "T" + i),
      rows: Object.fromEntries([...[...Array(77)].map((_, i) => "C" + i), ...[...Array(150)].map((_, i) => "T" + i), ...[...Array(110)].map((_, i) => "OLD" + i)].map(k => [k, {}])) },
    ...over,
  };
}
const byName = rows => Object.fromEntries(rows.map(r => [r.name, r]));

test("health: a clean Saturday night is green on every check, with the Cboe 403s and the chain age as notes", () => {
  const rows = assessHealth(files(), NOW), h = byName(rows);
  assert.equal(rows.filter(r => r.ok === false).length, 0, formatHealth(rows));
  for (const n of ["index", "fast", "sweep", "push", "close-read", "anomalies", "hist", "macro", "breadth", "scan"]) assert.equal(h[n].ok, true, n);
  assert.equal(h.fail.ok, null); assert.match(h.fail.note, /2 chain 403s/);
  assert.equal(h.chain.ok, null); assert.match(h.chain.note, /30\.\d d ago/);
  assert.match(h.index.note, /closed · cycle 11 · wrote 9\.0 min ago \(stale after 15 min/);
  assert.match(h["close-read"].note, /2026-12-18 15:58 BUY B \+52 · core \$40\.67B · market \$147\.68B · hit \(provisional\)/);
  assert.match(h.record.note, /52 reads · 9\/15 · C 4\/10 · B 3\/3/);
  assert.equal(h.settle.ok, true); assert.match(h.settle.note, /^2026-12-17 × 2 official \(daily\)$/, "Saturday night: Thursday's pair is the one owed, settled at Friday's open");
  assert.match(h.hist.note, /4 names · 77\/77 · oldest SPX 3\.25 d/);
  assert.match(h.scan.note, /337 rows · 77 core \+ 150 tier B \+ 110 carried from earlier tier-B lists · at 2026-11-20/);
  assert.equal(FILES.length, 9);
  assert.doesNotMatch(h.fast.note, /no bars/, "77/77 names nothing");
  assert.match(formatHealth(rows), /^ok {3}index/);
});

test("health: a fast tick short of bars names the names without them, from quotes.json", () => {
  // 2026-12-26 (Saturday after the Christmas holiday): index.json said "76/77 bars" and the night's log had to find out by hand that it was
  // VIX — Yahoo's 1d chart for ^VIX came back with no candles while its quote still had the 12-24 print
  const quotes = { phase: "closed", quotes: ["SPX", "SPY", "VIX", "QQQ"].map(symbol => ({ symbol, price: 1 })), bars: { SPX: [[1, 1, 1, 1, 1, 0]], SPY: [[1, 1, 1, 1, 1, 0]], QQQ: [[1, 1, 1, 1, 1, 0]] } };
  const f = files({ "quotes.json": quotes }); f["index.json"].fast = { at: NOW - 9 * MIN, n: 4, bars: 3, nFail: 0, r429: 0 };
  const h = byName(assessHealth(f, NOW));
  assert.equal(h.fast.ok, true, "a missing chart is a note, not a failure (the quote came)");
  assert.match(h.fast.note, /^3\/4 bars · 0 fails · 0× 429 · no bars: VIX$/);
  f["quotes.json"] = null; // quotes.json unreadable: the count stands alone
  assert.match(byName(assessHealth(f, NOW)).fast.note, /^3\/4 bars · 0 fails · 0× 429$/);
  f["index.json"].fast.bars = 4; f["quotes.json"] = quotes; // the count agrees: nothing to name, whatever quotes.json says
  assert.match(byName(assessHealth(f, NOW)).fast.note, /^4\/4 bars · 0 fails · 0× 429$/);
});

test("health: a stale loop, a trillion-dollar flow total, an unresolved read after the close, a stale history, a dominated anomaly list and a missing file go red", () => {
  // the loop stopped writing (the 2026-11-29 outage shape): 50 minutes old on the ten-minute cadence
  let h = byName(assessHealth(files({ "index.json": { ...files()["index.json"], at: NOW - 50 * MIN, fast: { at: NOW - 50 * MIN, n: 77, bars: 77, nFail: 0 } } }), NOW));
  assert.equal(h.index.ok, false); assert.match(h.index.note, /wrote 50\.0 min ago/);
  // flow totals in trillions (the unit bug the manual check looks for)
  const cr = files()["close-read.json"];
  h = byName(assessHealth(files({ "close-read.json": { ...cr, factors: { flow: { total: 4.07e13 }, market: { total: 1.5e11 } } } }), NOW));
  assert.equal(h["close-read"].ok, false); assert.match(h["close-read"].note, /not in billions/);
  // Friday 16:30 ET: the 15:58 read exists but was never resolved
  const fri1630 = Date.parse("2026-12-18T21:30:00Z");
  h = byName(assessHealth(files({ "close-read.json": { ...cr, outcome: undefined } }), fri1630));
  assert.equal(h["close-read"].ok, false); assert.match(h["close-read"].note, /NOT RESOLVED/);
  // Friday 15:55 ET: the 15:50 call is not judged yet, and that is fine
  h = byName(assessHealth(files({ "close-read.json": { ...cr, label: "15:50", kind: "call", outcome: undefined } }), Date.parse("2026-12-18T20:55:00Z")));
  assert.equal(h["close-read"].ok, true);
  // a balanced read is never judged, so a missing outcome after the close is not an error
  h = byName(assessHealth(files({ "close-read.json": { ...cr, side: "BALANCED", grade: "D", score: -14, outcome: undefined } }), fri1630));
  assert.equal(h["close-read"].ok, true);
  // Thursday's read still showing on Friday night
  h = byName(assessHealth(files({ "close-read.json": { ...cr, date: "2026-12-17" } }), NOW));
  assert.equal(h["close-read"].ok, false); assert.match(h["close-read"].note, /not the 2026-12-18 session's/);
  // a history name past the weekly refresh
  h = byName(assessHealth(files({ "hist/index.json": { syms: { ...syms, NVDA: { n: 2512, at: NOW - 7.5 * DAY } } } }), NOW));
  assert.equal(h.hist.ok, false); assert.match(h.hist.note, /oldest NVDA 7\.50 d/);
  // one symbol is a third of the anomaly list
  h = byName(assessHealth(files({ "anomalies.json": { date: "2026-11-19", items: [...Array(30)].map((_, i) => ({ sym: i < 12 ? "XLP" : "S" + i })) } }), NOW));
  assert.equal(h.anomalies.ok, false); assert.match(h.anomalies.note, /top XLP ×12 · one symbol dominates/);
  // breadth from the wrong day, macro with a dead source, scan short of the chain list, a file that could not be read
  h = byName(assessHealth(files({ "breadth.json": { at: NOW, day: "2026-12-17", adv: 1828, dec: 890, above50: 39.6 },
    "macro.json": { ...files()["macro.json"], sources: { yields: "failed · 0/4" } }, "scan.json": { ...files()["scan.json"], rows: { C0: {} } }, "hist/index.json": null }), NOW));
  assert.equal(h.breadth.ok, false); assert.equal(h.macro.ok, false); assert.equal(h.scan.ok, false); assert.equal(h.hist.ok, false);
  assert.match(h.scan.note, /1 rows · 77 core \+ 150 tier B · MISSING C1, C2, C3, C4, C5, C6…/);
  assert.match(h.hist.note, /missing or unreadable/);
  assert.match(formatHealth([h.scan]), /^RED {2}scan/);
});

test("health: on a trading day during the session the loop's one-minute cadence applies and today's read is the one expected", () => {
  // Friday 2026-12-18 14:00 ET: index written 9 minutes ago is stale at the one-minute cadence (10-minute floor)
  const fri1400 = Date.parse("2026-12-18T19:00:00Z"), idx = { ...files()["index.json"], at: fri1400 - 9.5 * MIN, next: 60000, phase: "regular", fast: { at: fri1400 - 9.5 * MIN, n: 77, bars: 77, nFail: 0 } };
  let h = byName(assessHealth(files({ "index.json": idx, "close-read.json": { ...files()["close-read.json"], date: "2026-12-17" }, "breadth.json": { ...files()["breadth.json"], day: "2026-12-18" } }), fri1400));
  assert.equal(h.index.ok, true, "9.5 minutes is under the 10-minute floor");
  assert.equal(h["close-read"].ok, true, "at 14:00 Friday's first read has not landed: Thursday's is the read expected");
  h = byName(assessHealth(files({ "index.json": { ...idx, at: fri1400 }, "close-read.json": { ...files()["close-read.json"], date: "2026-12-16" } }), fri1400));
  assert.equal(h["close-read"].ok, false, "Wednesday's read is two sessions old"); assert.match(h["close-read"].note, /not the 2026-12-17 session's/);
  // 15:52: the 15:50 read is owed now, so Thursday's file is red; today's 15:50 read, unresolved, is green until 16:03
  const fri1552 = Date.parse("2026-12-18T20:52:00Z");
  h = byName(assessHealth(files({ "index.json": { ...idx, at: fri1552 }, "close-read.json": { ...files()["close-read.json"], date: "2026-12-17" } }), fri1552));
  assert.equal(h["close-read"].ok, false, "after 15:50 the previous session's read is no longer the one expected");
  h = byName(assessHealth(files({ "index.json": { ...idx, at: fri1552 }, "close-read.json": { ...files()["close-read.json"], label: "15:50", outcome: undefined } }), fri1552));
  assert.equal(h["close-read"].ok, true, "today's 15:50 read, not yet judged, is fine before 16:03");
  h = byName(assessHealth(files({ "index.json": { ...idx, at: fri1400 - 11 * MIN, fast: { at: fri1400 - 11 * MIN, n: 77 } } }), fri1400));
  assert.equal(h.index.ok, false, "11 minutes at the one-minute cadence is a dead loop");
  // a fast tick with failures or rate limits is red on its own line
  h = byName(assessHealth(files({ "index.json": { ...idx, at: fri1400, fast: { at: fri1400, n: 77, bars: 75, nFail: 2, r429: 3 } } }), fri1400));
  assert.equal(h.fast.ok, false); assert.match(h.fast.note, /75\/77 bars · 2 fails · 3× 429/);
});

test("health: a 1 PM half day — the reads land at 12:50 / 12:58 and the verdict is owed from 13:03, not 16:03", () => {
  // Wednesday 2026-12-24 (Christmas Eve, NYSE closes 13:00). Index written a minute ago on the one-minute cadence throughout.
  const at = h => Date.parse("2026-12-24T" + h + ":00Z"), base = files()["index.json"], idx = t => ({ ...base, at: t - MIN, next: 60000, phase: "regular", fast: { at: t - MIN, n: 77, bars: 77, nFail: 0 } });
  const read = (date, label, outcome) => ({ ...files()["close-read.json"], date, label, outcome });
  // 12:30 ET: no read owed yet, Tuesday's is the one expected
  let t = at("17:30"), h = byName(assessHealth(files({ "index.json": idx(t), "close-read.json": read("2026-12-23", "15:58", { close: 1, hit: true }) }), t));
  assert.equal(h["close-read"].ok, true, "before 12:50 on a half day Tuesday's read is the one expected");
  // 12:55 ET: the 12:50 call is owed and not yet judged
  t = at("17:55"); h = byName(assessHealth(files({ "index.json": idx(t), "close-read.json": read("2026-12-24", "12:50", undefined) }), t));
  assert.equal(h["close-read"].ok, true, "the 12:50 call, unresolved before 13:03, is green");
  h = byName(assessHealth(files({ "index.json": idx(t), "close-read.json": read("2026-12-23", "15:58", { close: 1, hit: true }) }), t));
  assert.equal(h["close-read"].ok, false, "after 12:50 Tuesday's read is stale"); assert.match(h["close-read"].note, /not the 2026-12-24 session's/);
  // 13:10 ET: the verdict was owed at 13:03 — an unjudged 12:58 read is red, a judged one green
  t = at("18:10"); h = byName(assessHealth(files({ "index.json": { ...idx(t), phase: "post" }, "close-read.json": read("2026-12-24", "12:58", undefined) }), t));
  assert.equal(h["close-read"].ok, false, "13:03 has passed on a half day and the read is unjudged");
  h = byName(assessHealth(files({ "index.json": { ...idx(t), phase: "post" }, "close-read.json": read("2026-12-24", "12:58", { close: 1, hit: false }) }), t));
  assert.equal(h["close-read"].ok, true); assert.match(h["close-read"].note, /2026-12-24 12:58 .* miss \(provisional\)/);
  // 15:30 ET on the half day: still the 12:58 read, judged — not 16:03's business
  t = at("20:30"); h = byName(assessHealth(files({ "index.json": { ...idx(t), phase: "post" }, "close-read.json": read("2026-12-24", "12:58", { close: 1, hit: true }) }), t));
  assert.equal(h["close-read"].ok, true); assert.match(h["close-read"].note, /hit \(provisional\)/);
});

test("health: the feed workflow — one loop in progress is green, none is red, two failures in the last three loops are red, a failed watchdog tick and a successor not yet in index.json are noted", () => {
  // tonight's list, 2026-12-21 00:15 ET: the live loop 50707189606, two handoffs (cancelled), one loop that ran out its 5.5 hours (success), hourly ticks
  const NOW2 = Date.parse("2026-12-21T05:15:00Z");
  const run = (id, event, status, conclusion, h) => ({ databaseId: id, event, status, conclusion, createdAt: new Date(NOW2 - h * HOUR).toISOString() });
  const tonight = [run(50712967387, "schedule", "completed", "success", 3), run(50707189606, "workflow_dispatch", "in_progress", "", 3.85),
    run(50688817125, "schedule", "completed", "success", 6.7), run(50669600414, "workflow_dispatch", "completed", "cancelled", 9.8),
    run(50634607759, "workflow_dispatch", "completed", "success", 15.2), run(50602533803, "workflow_dispatch", "completed", "cancelled", 20.7)];
  const idx = { run: "50707189606" };
  let h = byName(assessRuns(tonight, idx, NOW2));
  assert.equal(h.runs.ok, true); assert.match(h.runs.note, /50707189606 in_progress \(dispatched 3\.9 h ago\)/); assert.match(h.runs.note, /last loops cancelled, success, cancelled/);
  assert.doesNotMatch(h.runs.note, /names|failure|two loops/);
  assert.equal(h.watchdog.ok, true); assert.match(h.watchdog.note, /3\.0 h ago · success/);
  // the runner was lost (11-30): no loop in progress, the last loop ended in failure — red, with the one failure noted
  const lost = tonight.map(r => r.databaseId === 50707189606 ? { ...r, status: "completed", conclusion: "failure" } : r);
  h = byName(assessRuns(lost, idx, NOW2));
  assert.equal(h.runs.ok, false); assert.match(h.runs.note, /^NO LOOP RUNNING/); assert.match(h.runs.note, /1 of the last 3 loops ended in failure \(50707189606\)/);
  // failing in a loop: a fresh dispatch is up but the two before it crashed
  const looping = [run(1, "workflow_dispatch", "in_progress", "", 0.1), run(2, "workflow_dispatch", "completed", "failure", 0.3), run(3, "workflow_dispatch", "completed", "failure", 0.5), run(4, "workflow_dispatch", "completed", "cancelled", 5)];
  h = byName(assessRuns(looping, { run: "1" }, NOW2));
  assert.equal(h.runs.ok, false); assert.match(h.runs.note, /2 of the last 3 loops ended in failure \(2, 3\)/);
  // a handoff caught mid-flight: the successor is live, index.json still names the predecessor — green, noted, two loops noted
  const handoff = [run(9, "workflow_dispatch", "queued", "", 0.01), run(50707189606, "workflow_dispatch", "in_progress", "", 5.5), run(50712967387, "schedule", "completed", "failure", 3)];
  h = byName(assessRuns(handoff, idx, NOW2));
  assert.equal(h.runs.ok, true); assert.match(h.runs.note, /two loops at once/); assert.doesNotMatch(h.runs.note, /names 50707189606/);
  h = byName(assessRuns([run(9, "workflow_dispatch", "in_progress", "", 0.01), run(50712967387, "schedule", "completed", "failure", 3)], idx, NOW2));
  assert.equal(h.runs.ok, true); assert.match(h.runs.note, /index\.json names 50707189606, not a live run/);
  assert.equal(h.watchdog.ok, false); assert.match(h.watchdog.note, /failure/);
  // gh unavailable: a note, nothing judged, no watchdog row
  const rows = assessRuns(null, idx, NOW2);
  assert.equal(rows.length, 1); assert.equal(rows[0].ok, null); assert.match(rows[0].note, /not checked/);
  assert.match(formatHealth(rows), /^     runs {8}feed workflow not checked/);
});

test("health: a session's reads still provisional an hour after the next open mean the official settle did not run", () => {
  // Monday 2026-12-21 10:00 ET: Friday's pair is owed at 09:30 but the hour of grace has not passed, Thursday's is still the one judged
  let h = byName(assessHealth(files(), Date.parse("2026-12-21T15:00:00Z")));
  assert.equal(h.settle.ok, true); assert.match(h.settle.note, /^2026-12-17 × 2 official/);
  // Monday 10:31 ET: Friday's pair is due and still provisional — red, named
  const mon1031 = Date.parse("2026-12-21T15:31:00Z");
  h = byName(assessHealth(files(), mon1031));
  assert.equal(h.settle.ok, false); assert.equal(h.settle.note, "2026-12-18 × 2 · 2 still provisional after the 2026-12-21 open");
  // one of them was never judged at all (the 16:03 pass missed it): the settle judges it for the first time, so it is late the same way
  const crs = files()["close-reads.json"];
  h = byName(assessHealth(files({ "close-reads.json": { ...crs, reads: crs.reads.map(r => r?.date === "2026-12-18" && r.label === "15:58" ? { ...r, outcome: undefined } : r) } }), mon1031));
  assert.equal(h.settle.ok, false); assert.match(h.settle.note, /2 still unjudged after the 2026-12-21 open/);
  // settled (against the daily close, the final by the quote): green, both sources named; Monday night and Tuesday pre-open alike
  const settled = { ...crs, reads: crs.reads.map(r => r?.date === "2026-12-18" ? { ...r, outcome: { ...r.outcome, official: true, src: r.label === "15:50" ? "daily" : "quote", settledAt: mon1031 } } : r) };
  h = byName(assessHealth(files({ "close-reads.json": settled }), mon1031));
  assert.equal(h.settle.ok, true); assert.equal(h.settle.note, "2026-12-18 × 2 official (daily, quote)");
  h = byName(assessHealth(files({ "close-reads.json": settled }), Date.parse("2026-12-22T13:10:00Z")));
  assert.equal(h.settle.ok, true); assert.match(h.settle.note, /^2026-12-18 × 2 official/, "Tuesday 08:10 ET: Monday's open has passed but not by an hour, so Friday's pair is still the one owed");
  // Monday 2026-12-28 00:10 ET, after the Christmas week: the last open was the 12-24 half day, so the pair owed is 12-23's — the holiday is skipped, the half day is not
  h = byName(assessHealth(files({ "close-reads.json": { ...crs, reads: [...pair("2026-12-23", { hit: true, official: true, src: "daily" }), ...pair("2026-12-24", { hit: false })] } }), Date.parse("2026-12-28T05:10:00Z")));
  assert.equal(h.settle.ok, true); assert.equal(h.settle.note, "2026-12-23 × 2 official (daily)");
  // no reads for the session owed (the feed was down that afternoon): a note, nothing to judge
  h = byName(assessHealth(files({ "close-reads.json": { ...crs, reads: pair("2026-12-16", { hit: true, official: true, src: "daily" }) } }), NOW));
  assert.equal(h.settle.ok, null); assert.equal(h.settle.note, "no reads dated 2026-12-17 to settle");
  assert.match(formatHealth(assessHealth(files(), mon1031)), /^RED {2}settle {6}2026-12-18 × 2 · 2 still provisional/m);
});

test("health: the newest session's call and final built from one tape (the 2026-12-28 stale-clock rebuild) go red unless the call is marked rebuilt", () => {
  // Tuesday 2026-12-29 00:10 ET, the values on file that night: the "15:50" call written at 15:58:19 from the 15:58 tape, identical to the final
  const tape = { flow: { net: 2241484844, total: 19449109123 }, market: { total: 74935956080 }, breadth: { at: 1798491494762 } };
  const call = { date: "2026-12-28", label: "15:50", kind: "call", side: "BUY", grade: "C", score: 38, at: 1798491499210, factors: tape };
  const fin = { date: "2026-12-28", label: "15:58", kind: "final", side: "BUY", grade: "C", score: 38, at: 1798491507993, factors: tape };
  const at = Date.parse("2026-12-29T05:10:00Z"), withReads = reads => files({ "close-reads.json": { reads: [...pair("2026-12-24", { hit: true, official: true, src: "daily" }), ...reads] } });
  let h = byName(assessHealth(withReads([call, fin]), at));
  assert.equal(h.pair.ok, false); assert.equal(h.pair.note, "2026-12-28 15:50 BUY +38 / 15:58 BUY +38 · SAME TAPE (call rebuilt from the final's data)");
  // the call written after the final, on a different tape, is red too
  h = byName(assessHealth(withReads([{ ...call, at: fin.at + 1000, factors: { ...tape, breadth: { at: 1 } } }, fin]), at));
  assert.equal(h.pair.ok, false); assert.match(h.pair.note, /call written after the final$/);
  // the repaired file (run 47): the call carries `rebuilt` — noted, green
  h = byName(assessHealth(withReads([{ ...call, rebuilt: "built at 15:58 with the final" }, fin]), at));
  assert.equal(h.pair.ok, true); assert.match(h.pair.note, /call marked rebuilt$/);
  // 2026-12-29, the fix on a live close: two reads, two tapes, the call first — green
  h = byName(assessHealth(withReads([{ ...call, date: "2026-12-29", side: "BALANCED", score: 6, at: 1798577416811, factors: { flow: { total: 13678588171 }, market: { total: 46376018741 }, breadth: { at: 1798577095736 } } },
    { ...fin, date: "2026-12-29", side: "SELL", score: -26, at: 1798577883753, factors: { flow: { total: 20289489141 }, market: { total: 66449772212 }, breadth: { at: 1798577802767 } } }]), at));
  assert.equal(h.pair.ok, true); assert.equal(h.pair.note, "2026-12-29 15:50 BALANCED +6 / 15:58 SELL -26");
  assert.match(formatHealth(assessHealth(withReads([call, fin]), at)), /^RED {2}pair {8}2026-12-28/m);
});

test("health: the hand-kept NYSE calendar — a runway line that goes red inside 90 days, and the app's copy matches the feed's", () => {
  // the real list on the fixture night: through 2027-12-24, green
  const h = byName(assessHealth(files(), NOW));
  assert.equal(h.calendar.ok, true); assert.match(h.calendar.note, /^NYSE holidays listed through 2027-12-24 \(\d+ d\)$/);
  // run out: late September 2027 is inside 90 days of the last listed date and says where to add the next year
  let r = calendarRunway([...NYSE_HOLIDAYS, ...NYSE_HALF_DAYS], Date.parse("2027-09-30T16:00:00Z"));
  assert.equal(r.ok, false); assert.equal(r.last, "2027-12-24"); assert.match(r.note, /\(84 d\) · add next year's dates to scripts\/market-clock\.mjs and app\.html$/);
  r = calendarRunway(["2027-11-26", "2027-01-01"], Date.parse("2027-06-01T16:00:00Z")); assert.deepEqual([r.ok, r.last], [true, "2027-11-26"], "the latest date counts, in any order");
  assert.equal(calendarRunway([], NOW).ok, false);
  // the app carries its own copy (app.html): a year added to one and not the other would split the feed's sessions from the app's
  const html = fs.readFileSync(new URL("../app.html", import.meta.url), "utf8");
  for (const [name, set] of [["NYSE_HOLIDAYS", NYSE_HOLIDAYS], ["NYSE_HALF_DAYS", NYSE_HALF_DAYS]]) {
    const m = html.match(new RegExp(`const ${name} = new Set\\(\\[([^\\]]*)\\]\\)`)); assert.ok(m, `${name} lives in app.html`);
    assert.deepEqual(m[1].match(/\d{4}-\d\d-\d\d/g).sort(), [...set].sort(), `${name}: app.html and scripts/market-clock.mjs agree`);
  }
});
