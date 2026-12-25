// The app's first-Friday / third-Friday fallbacks respect the built-in calendar and the exchange holidays.   `node --test test/calendar-nfp.test.mjs`
// Before 2026-12-25 `autoEvents()` pushed "Jobs report (NFP)" on the first Friday of each of the next three months unless a jobs row sat on
// that exact date, so from Christmas on the events rail and the Calendar tab showed a jobs report on New Year's Day (a closed holiday, and
// checkEventAlerts would have rung for it at 08:00) next to the real 2027-01-08 release; the date keys also came from toISOString(), which is
// the previous day east of UTC.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function calendar(todayIso) {
  const html = fs.readFileSync(new URL("../app.html", import.meta.url), "utf8"); const js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const consts = ["NYSE_HOLIDAYS", "NYSE_HALF_DAYS", "HOLIDAY_NAMES", "FOMC_DATES"].map(n => { const m = js.match(new RegExp(`^const ${n} = .*?;`, "m")); assert.ok(m, `${n} lives in app.html`); return m[0]; });
  const cal = js.match(/^const MACRO_CAL = \[[\s\S]*?^\];/m); assert.ok(cal, "MACRO_CAL lives in app.html");
  let src = consts.join("\n") + "\n" + cal[0] + "\n";
  for (const name of ["macroTopic", "autoEvents"]) {
    const i = js.indexOf(`function ${name}(`); assert.ok(i >= 0, `${name} lives in app.html`); let j = js.indexOf("{", i), depth = 0;
    for (; j < js.length; j++) { if (js[j] === "{") depth++; else if (js[j] === "}") { depth--; if (!depth) break; } }
    src += js.slice(i, j + 1) + "\n";
  }
  // `now` inside autoEvents is `new Date()`: a Date whose no-argument form is the night under test (local midnight, so the keys are local dates)
  const [y, mo, d] = todayIso.split("-").map(Number);
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(y, mo - 1, d, 0, 10); } }
  const ctx = { Math, Date: FakeDate, MAC: { d: null } }; vm.createContext(ctx);
  vm.runInContext(src + "\nthis.autoEvents = autoEvents; this.MACRO_CAL = MACRO_CAL; this.NYSE_HOLIDAYS = NYSE_HOLIDAYS;", ctx);
  return { autoEvents: ctx.autoEvents, MACRO_CAL: ctx.MACRO_CAL, NYSE_HOLIDAYS: ctx.NYSE_HOLIDAYS, feedReleases: r => { ctx.MAC.d = { releases: r }; } };
}

test("app: autoEvents adds no first-Friday jobs report to a month the calendar already covers, and none on an exchange holiday", () => {
  const { autoEvents } = calendar("2026-12-25");
  const rows = autoEvents();
  const jan = rows.filter(e => e.date.startsWith("2027-01") && /jobs/i.test(e.name));
  assert.equal(jan.length, 1, `January 2027 has one jobs row: ${jan.map(e => e.date + " " + e.name).join(" / ")}`);
  assert.equal(jan[0].date, "2027-01-08", "the BLS date, not New Year's Day");
  assert.ok(!rows.some(e => e.date === "2027-01-01" && !/New Year/.test(e.name)), `nothing but the holiday on 2027-01-01: ${rows.filter(e => e.date === "2027-01-01").map(e => e.name).join(" / ")}`);
  for (const ym of ["2026-12", "2027-02"]) assert.equal(rows.filter(e => e.date.startsWith(ym) && /jobs/i.test(e.name)).length, 1, `${ym} has one jobs row`);
  for (const ym of ["2026-12", "2027-01", "2027-02"]) assert.equal(rows.filter(e => e.date.startsWith(ym) && /opex/i.test(e.name)).length, 1, `${ym} has one opex row`);
  for (const e of rows) assert.match(e.date, /^\d{4}-\d{2}-\d{2}$/, `${e.name} carries a date key`);
});

test("app: past the built-in calendar the fallbacks still fill the month — first Friday for jobs, third Friday for opex, the Thursday before when that Friday is a holiday", () => {
  // April 2027 is beyond MACRO_CAL: jobs 04-02 (a Friday, open), opex 04-16. Good Friday 2027 is 03-26 (a fourth Friday, so March keeps the
  // calendar's 03-19 quad witching); April 2026's Good Friday (04-03) was a first Friday and the BLS moved that release — the fallback guesses nothing then.
  const { autoEvents, MACRO_CAL } = calendar("2027-04-10");
  assert.ok(!MACRO_CAL.some(e => e.date.startsWith("2027-04") && /jobs|opex/i.test(e.name)), "the fixture month has no built-in jobs or opex row (extend the test if MACRO_CAL grew)");
  const rows = autoEvents();
  assert.equal(rows.filter(e => e.date.startsWith("2027-04") && /jobs|opex/i.test(e.name)).map(e => e.date + " " + e.name).sort().join(" | "), "2027-04-02 Jobs report (NFP) | 2027-04-16 Monthly opex"); // joined: the vm's arrays have their own prototype
  const { autoEvents: ae26 } = calendar("2026-03-20");
  const apr26 = ae26().filter(e => e.date.startsWith("2026-04") && /jobs|opex/i.test(e.name));
  assert.ok(!apr26.some(e => e.date === "2026-04-03"), `no jobs report guessed on Good Friday 2026: ${apr26.map(e => e.date + " " + e.name).join(" / ")}`);
  // no listed holiday falls on a third Friday, so one is planted: with 2027-05-21 closed, May's opex is Thursday 05-20
  const may = calendar("2027-05-01"); may.NYSE_HOLIDAYS.add("2027-05-21");
  assert.equal(may.autoEvents().filter(e => e.date.startsWith("2027-05") && /opex/i.test(e.name)).map(e => e.date).join(" | "), "2027-05-20");
});
