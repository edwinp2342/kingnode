// The macro job: BLS series → readings, EFFR → target range, FRED dates → releases, dedupe against the hand-verified calendar, and the
// whole fetch with the network stubbed (every source answering, then every source failing).  `node --test test/macro.test.mjs`
import test from "node:test";
import assert from "node:assert/strict";
import { blsSeriesToReadings, targetRangeFromEffr, fredDatesToReleases, dedupeReleases, fetchMacro, blsYears } from "../scripts/macro.mjs";

const series = (id, rows) => ({ seriesID: id, data: rows.map(([year, period, value]) => ({ year, period, periodName: period, value: String(value) })) });
const months = (id, start, vals) => { const out = []; let [y, m] = start.split("-").map(Number); for (const v of vals) { out.push([String(y), "M" + String(m).padStart(2, "0"), v]); m++; if (m > 12) { m = 1; y++; } } return series(id, out.reverse()); }; // BLS lists newest first

test("BLS series become CPI m/m and y/y, unemployment with its prior, payroll changes", () => {
  const cpi = months("CUSR0000SA0", "2025-09", [310, 311, 312, 313, 314, 315, 316, 317, 318, 319, 320, 321, 322]); // 13 months → y/y from the first
  const core = months("CUSR0000SA0L1E", "2025-09", [320, 321, 322, 323, 324, 325, 326, 327, 328, 329, 330, 331, 332]);
  const un = months("LNS14000000", "2026-07", [4.2, 4.3, 4.4]);
  const pay = months("CES0000000001", "2026-07", [159000, 159119, 159140]);
  const d = blsSeriesToReadings([cpi, core, un, pay, series("CES0500000003", [["2026", "M09", "36.5"], ["2026", "M08", "36.4"], ["2025", "M09", "35.2"]])], Date.parse("2026-11-03T16:00:00Z"));
  assert.equal(d.cpi.period, "2026-09"); assert.equal(d.cpi.index, 322); assert.equal(d.cpi.mom, +((322 / 321 - 1) * 100).toFixed(2)); assert.equal(d.cpi.yoy, +((322 / 310 - 1) * 100).toFixed(2)); assert.equal(d.cpi.coreYoy, +((332 / 320 - 1) * 100).toFixed(2));
  assert.deepEqual({ ...d.unemployment }, { period: "2026-09", rate: 4.4, prior: 4.3, src: "bls" });
  assert.equal(d.payrolls.change, 21); assert.equal(d.payrolls.priorChange, 119); assert.equal(d.payrolls.unit, "thousands");
  assert.equal(d.hourlyEarnings.yoy, +((36.5 / 35.2 - 1) * 100).toFixed(2)); assert.equal(d.asOf, "2026-11-03T16:00:00.000Z");
  assert.equal(blsSeriesToReadings([series("CUSR0000SA0", [["2026", "M13", "1"]])]).cpi, undefined, "annual averages (M13) are not months");
});

test("CPI y/y falls back to a labelled 13-month change when the prior-year month was never published", () => {
  // the October 2025 shutdown gap: Sep 2025 then Nov 2025 onward through Oct 2026 — no 2025-10 row, so y/y for 2026-10 has no base
  const gap = (id, sep25, rest) => series(id, [["2025", "M09", sep25], ...months(id, "2025-11", rest).data.map(d => [d.year, d.period, d.value])]);
  const cpi = gap("CUSR0000SA0", 310, [312, 313, 314, 315, 316, 317, 318, 319, 320, 321, 322, 323]); // 2025-11 … 2026-10
  const core = gap("CUSR0000SA0L1E", 320, [322, 323, 324, 325, 326, 327, 328, 329, 330, 331, 332, 333]);
  const d = blsSeriesToReadings([cpi, core]);
  assert.equal(d.cpi.period, "2026-10"); assert.equal(d.cpi.yoy, null, "a 13-month change is never passed off as y/y");
  assert.equal(d.cpi.yoy13, +((323 / 310 - 1) * 100).toFixed(2)); assert.equal(d.cpi.yoyFrom, "2025-09");
  assert.equal(d.cpi.coreYoy, null); assert.equal(d.cpi.coreYoy13, +((333 / 320 - 1) * 100).toFixed(2)); assert.equal(d.cpi.coreYoyFrom, "2025-09");
  assert.equal(d.cpi.mom, +((323 / 322 - 1) * 100).toFixed(2), "m/m is untouched");
  // once the prior-year month exists again the fallback fields disappear
  const full = blsSeriesToReadings([months("CUSR0000SA0", "2025-09", [310, 311, 312, 313, 314, 315, 316, 317, 318, 319, 320, 321, 322])]);
  assert.equal(full.cpi.yoy, +((322 / 310 - 1) * 100).toFixed(2)); assert.equal(full.cpi.yoy13, undefined); assert.equal(full.cpi.yoyFrom, undefined);
  // a series too short for either comparison just reports null
  assert.deepEqual({ ...blsSeriesToReadings([months("CUSR0000SA0", "2026-09", [321, 322])]).cpi }, { period: "2026-10", index: 322, mom: +((322 / 321 - 1) * 100).toFixed(2), yoy: null, src: "bls" });
});

test("the target range is the quarter-point band the effective rate sits in", () => {
  assert.equal(targetRangeFromEffr(3.88), "3.75–4.00%"); assert.equal(targetRangeFromEffr(4.33), "4.25–4.50%"); assert.equal(targetRangeFromEffr(5.33), "5.25–5.50%"); assert.equal(targetRangeFromEffr(0), null);
});

test("FRED release dates get an impact from their name; duplicates of hand-verified lines are dropped", () => {
  const rel = fredDatesToReleases({ release_dates: [{ release_name: "Consumer Price Index", date: "2026-11-10" }, { release_name: "Employment Situation", date: "2026-11-06" }, { release_name: "Producer Price Index", date: "2026-11-13" }, { release_name: "Weekly Natural Gas Storage", date: "2026-11-12" }, { date: "2026-11-12" }] });
  assert.deepEqual(rel.map(r => [r.name, r.impact]), [["Consumer Price Index", 3], ["Employment Situation", 3], ["Producer Price Index", 2], ["Weekly Natural Gas Storage", 1]]);
  const merged = dedupeReleases([{ date: "2026-11-10", time: "08:30", name: "CPI (October) + real earnings", impact: 3, src: "bls" }, ...rel, { date: "2026-11-12", time: "08:30", name: "Jobless claims", impact: 1, src: "static" }]);
  assert.ok(!merged.some(r => r.src === "fred" && /Consumer Price/.test(r.name)), "the FRED CPI line duplicates the verified BLS line");
  assert.ok(merged.some(r => r.src === "fred" && /Employment Situation/.test(r.name)), "a release only FRED knows stays");
  assert.equal(merged.filter(r => r.date === "2026-11-12").length, 2);
});

test("fetchMacro: every source answers; then every source fails and the file still carries the calendar", async () => {
  const realFetch = globalThis.fetch;
  const answers = {
    bls: { status: "REQUEST_SUCCEEDED", Results: { series: [series("CUSR0000SA0", [["2026", "M09", "322"], ["2026", "M08", "321"], ["2025", "M09", "310"]]), series("LNS14000000", [["2026", "M09", "4.3"], ["2026", "M08", "4.3"]])] } },
    nyfed: { refRates: [{ effectiveDate: "2026-11-02", type: "EFFR", percentRate: 3.88 }] },
    yahoo: sym => ({ chart: { result: [{ meta: { regularMarketPrice: sym.includes("TNX") ? 4.11 : sym.includes("IRX") ? 3.92 : 4.4, chartPreviousClose: 4.0 }, indicators: sym.includes("TYX") ? undefined : { quote: [{ close: [4.0, 4.02, null, 4.05, 4.11] }] } }] } }),
  };
  globalThis.fetch = async (url) => { const u = String(url); const ok = body => ({ ok: true, status: 200, json: async () => body }); if (u.includes("api.bls.gov")) return ok(answers.bls); if (u.includes("newyorkfed")) return ok(answers.nyfed); if (u.includes("finance.yahoo")) return ok(answers.yahoo(u)); if (u.includes("stlouisfed")) return ok({ release_dates: [{ release_name: "Employment Situation", date: "2026-12-04" }] }); return { ok: false, status: 404, json: async () => ({}) }; };
  try {
    const doc = await fetchMacro({ now: Date.parse("2026-11-03T16:00:00Z"), fredKey: "test" });
    assert.equal(doc.data.cpi.yoy, +((322 / 310 - 1) * 100).toFixed(2)); assert.equal(doc.data.unemployment.rate, 4.3);
    assert.equal(doc.data.effr.rate, 3.88); assert.equal(doc.data.fedFunds.range, "3.75–4.00%"); assert.equal(doc.data.fedFunds.src, "inferred from EFFR");
    assert.equal(doc.data.yields.t10y, 4.11); assert.equal(doc.data.yields.t3m, 3.92);
    assert.equal(doc.data.yields.t10yPrev, 4.05, "prev is the session before the last bar, not the close before the 5-day range"); assert.equal(doc.data.yields.t30yPrev, 4.0, "no bars: falls back to the meta close");
    assert.match(doc.sources.bls, /^ok/); assert.match(doc.sources.nyfed, /^ok/); assert.match(doc.sources.yields, /^ok · 4\/4/); assert.match(doc.sources.fred, /^ok/); assert.match(doc.sources.calendar, /^static/);
    assert.ok(doc.releases.some(r => r.date === "2026-11-03" && /midterm/i.test(r.name)), "election day is on the calendar");
    assert.ok(doc.releases.some(r => r.date === "2026-11-10" && /CPI/.test(r.name)) && !doc.releases.some(r => r.date === "2026-11-01"), "past dates drop off, CPI Nov 10 is there");
    assert.ok(doc.releases.every((r, i, a) => i === 0 || a[i - 1].date <= r.date), "sorted by date");
    assert.ok(doc.fomc.includes("2026-12-09") && doc.fomc.includes("2027-12-08"));
    globalThis.fetch = async () => { throw new Error("offline"); };
    const dark = await fetchMacro({ now: Date.parse("2026-11-03T16:00:00Z"), fredKey: "" });
    assert.match(dark.sources.bls, /^error/); assert.match(dark.sources.nyfed, /^error/); assert.match(dark.sources.yields, /^error/); assert.equal(dark.sources.fred, undefined);
    assert.equal(dark.data.cpi, undefined); assert.equal(dark.data.fedFunds.src, "static"); assert.equal(dark.data.fedFunds.range, "3.75–4.00%");
    assert.ok(dark.releases.length > 20, "the verified calendar is always there");
  } finally { globalThis.fetch = realFetch; }
});

test("the verified calendar runs through March 2027 on the publishers' dates, and the app's built-in copy matches the feed's", async () => {
  const fs = await import("node:fs"); const vm = await import("node:vm");
  const cal = JSON.parse(fs.readFileSync(new URL("../data-static/macro-calendar.json", import.meta.url), "utf8"));
  const html = fs.readFileSync(new URL("../app.html", import.meta.url), "utf8"); const js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const i = js.indexOf("const MACRO_CAL = ["); const j = js.indexOf("\n];", i); assert.ok(i >= 0 && j > i, "MACRO_CAL lives in app.html");
  const app = vm.runInNewContext(js.slice(i + "const MACRO_CAL = ".length, j + 3));
  const key = r => `${r.date} ${r.time} ${r.name}|${r.impact}|${r.src}`;
  const appKeys = new Set(app.filter(r => r.src).map(key)); const feedKeys = new Set(cal.releases.map(key));
  assert.deepEqual([...feedKeys].filter(k => !appKeys.has(k)), [], "every feed entry is in the app");
  assert.deepEqual([...appKeys].filter(k => !feedKeys.has(k)), [], "every sourced app entry is in the feed");
  // BLS 2027 schedule (bls.gov/schedule/2027) and BEA 2027 schedule (bea.gov/news/schedule/next-year), read 2026-12-02
  const on = (date, re) => cal.releases.some(r => r.date === date && re.test(r.name));
  for (const [d, re] of [["2027-01-08", /Employment Situation \(December\)/], ["2027-02-05", /Employment Situation \(January\)/], ["2027-03-05", /Employment Situation \(February\)/],
    ["2027-01-13", /^CPI \(December\)/], ["2027-02-11", /^CPI \(January\)/], ["2027-03-10", /^CPI \(February\)/], ["2027-01-14", /^PPI \(December\)/],
    ["2027-01-28", /GDP Q4 advance.*PCE inflation \(December\)/], ["2027-02-25", /GDP Q4 second.*PCE inflation \(January\)/], ["2027-03-31", /GDP Q4 third.*PCE inflation \(February\)/],
    ["2027-01-05", /JOLTS.*\(November\)/], ["2027-03-30", /JOLTS.*\(February\)/], ["2027-01-15", /Monthly opex \(January\)/], ["2027-02-19", /Monthly opex \(February\)/], ["2027-03-19", /Quad witching/],
    ["2027-01-18", /MLK/], ["2027-02-15", /Presidents/], ["2027-03-26", /Good Friday/]]) assert.ok(on(d, re), `${d} ${re}`);
  assert.ok(!cal.releases.some(r => r.date === "2027-01-08" && r.src === "static"), "the January jobs report carries its BLS source now");
  const last = cal.releases.filter(r => r.src !== "fed").map(r => r.date).sort().pop(); assert.ok(last >= "2027-03-31", `the non-FOMC calendar reaches ${last}`);
  assert.ok(cal.releases.every((r, k, a) => k === 0 || a[k - 1].date <= r.date), "sorted by date");
  assert.ok(cal.releases.every(r => new Date(r.date + "T12:00:00Z").getUTCDay() % 6 !== 0), "no release on a weekend");
  assert.equal(cal.verified, "2026-12-02");
});

test("BLS is asked for three years, so January's y/y still finds last year's month (2026-12-31 19:00 ET, the UTC year has turned)", async () => {
  assert.deepEqual(blsYears(Date.parse("2027-01-01T00:30:00Z")), { startyear: "2024", endyear: "2026" }, "still 2026 in ET");
  assert.deepEqual(blsYears(Date.parse("2027-01-15T15:00:00Z")), { startyear: "2025", endyear: "2027" });
  // a BLS stand-in that answers only the years asked for, the way the real API does
  const all = [["2026", "M11", "330"], ["2026", "M10", "329"], ["2025", "M11", "320"], ["2025", "M09", "318"]];
  const realFetch = globalThis.fetch; let asked = null;
  globalThis.fetch = async (url, opts) => { const u = String(url); if (!u.includes("api.bls.gov")) throw new Error("offline");
    asked = JSON.parse(opts.body); const rows = all.filter(r => r[0] >= asked.startyear && r[0] <= asked.endyear);
    return { ok: true, status: 200, json: async () => ({ status: "REQUEST_SUCCEEDED", Results: { series: [{ seriesID: "CUSR0000SA0", data: rows.map(([year, period, value]) => ({ year, period, value })) }] } }) }; };
  try {
    const doc = await fetchMacro({ now: Date.parse("2027-01-05T15:00:00Z"), fredKey: "" });
    assert.equal(asked.startyear, "2025");
    assert.equal(doc.data.cpi.period, "2026-11");
    assert.equal(doc.data.cpi.yoy, 3.13, "Nov 2026 against Nov 2025 — not blank because the base year was never requested");
  } finally { globalThis.fetch = realFetch; }
});
