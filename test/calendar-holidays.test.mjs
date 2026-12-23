// The app's calendar lists each exchange holiday once, read out of app.html.   `node --test test/calendar-holidays.test.mjs`
// Before 2026-12-23 `autoEvents()` pushed the built-in MACRO_CAL rows and then every HOLIDAY_NAMES row with no dedupe, so Christmas Eve and
// Christmas (Thanksgiving before them) sat twice on the Calendar tab, the events rail and in Ava's context — and the static copy carried no
// `holiday` flag, so `checkEventAlerts()` rang "Christmas — markets closed at the open" at 09:00 on a day the market was shut.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function calendar() {
  const html = fs.readFileSync(new URL("../app.html", import.meta.url), "utf8"); const js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const consts = ["NYSE_HOLIDAYS", "NYSE_HALF_DAYS", "HOLIDAY_NAMES", "FOMC_DATES"].map(n => { const m = js.match(new RegExp(`^const ${n} = .*?;`, "m")); assert.ok(m, `${n} lives in app.html`); return m[0]; });
  const cal = js.match(/^const MACRO_CAL = \[[\s\S]*?^\];/m); assert.ok(cal, "MACRO_CAL lives in app.html");
  let src = consts.join("\n") + "\n" + cal[0] + "\n";
  for (const name of ["macroTopic", "autoEvents"]) {
    const i = js.indexOf(`function ${name}(`); assert.ok(i >= 0, `${name} lives in app.html`); let j = js.indexOf("{", i), depth = 0;
    for (; j < js.length; j++) { if (js[j] === "{") depth++; else if (js[j] === "}") { depth--; if (!depth) break; } }
    src += js.slice(i, j + 1) + "\n";
  }
  const ctx = { Math, Date, MAC: { d: null } }; vm.createContext(ctx);
  vm.runInContext(src + "\nthis.autoEvents = autoEvents; this.HOLIDAY_NAMES = HOLIDAY_NAMES;", ctx);
  return { autoEvents: ctx.autoEvents, HOLIDAY_NAMES: ctx.HOLIDAY_NAMES, feedReleases: r => { ctx.MAC.d = { releases: r }; } };
}

test("app: autoEvents lists each exchange holiday once — the HOLIDAY_NAMES row, flagged so no alert rings on a closed day, timed 13:00 on a half day", () => {
  const { autoEvents, HOLIDAY_NAMES, feedReleases } = calendar();
  const rows = autoEvents();
  for (const [date, name] of Object.entries(HOLIDAY_NAMES)) {
    const onDate = rows.filter(e => e.date === date && /\bmarkets? clos(e|ed)\b|\b1:00 PM close\b|bond market closed/i.test(e.name));
    assert.equal(onDate.length, 1, `${date} has one closure row, not ${onDate.length}: ${onDate.map(e => e.name).join(" / ")}`);
    assert.equal(onDate[0].name, name, `${date} keeps the HOLIDAY_NAMES wording`);
  }
  // Christmas Eve (a 1 PM close): 13:00 so the rail says "13:00 ET" and the 30-minute heads-up before the close still fires; Christmas: closed, no alert
  const eve = rows.find(e => e.date === "2026-12-24" && /Christmas Eve/.test(e.name)), xmas = rows.find(e => e.date === "2026-12-25" && /Christmas/.test(e.name));
  assert.deepEqual([eve.time, eve.holiday, eve.impact], ["13:00", false, 1]);
  assert.deepEqual([xmas.time, xmas.holiday, xmas.impact], ["", true, 2]);
  // a feed row that announces the same closure is the duplicate too; an ordinary release on the half day stays
  feedReleases([{ date: "2026-12-24", name: "Christmas Eve — markets close at 1:00 PM", impact: 1 }, { date: "2026-12-24", time: "08:30", name: "Jobless claims (moved up for Christmas)", impact: 1 }]);
  const withFeed = autoEvents().filter(e => e.date === "2026-12-24");
  assert.equal(withFeed.filter(e => /close/i.test(e.name)).length, 1, withFeed.map(e => e.name).join(" / "));
  assert.ok(withFeed.some(e => /Jobless claims/.test(e.name)), "the claims release on the half day is kept");
});
