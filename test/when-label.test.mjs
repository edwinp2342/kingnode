// The app's time labels, read out of app.html: a weekday name only places a moment inside the last week.   `node --test test/when-label.test.mjs`
// Before 2026-12-05 `whenLabel()` printed "Thu 5:21 PM" for a chain update fifteen days old (it read as this past Thursday) and `ageLabel()`
// fell back to the same string past 24 hours, so the chain-outage banner said "the last good chain update was Thu 5:21 PM (Thu 5:21 PM)".
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function appFns(names) {
  const html = fs.readFileSync(new URL("../app.html", import.meta.url), "utf8"); const js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  let src = "";
  for (const name of names) {
    const i = js.indexOf(`function ${name}(`); assert.ok(i >= 0, `${name} lives in app.html`); let j = js.indexOf("{", i), depth = 0;
    for (; j < js.length; j++) { if (js[j] === "{") depth++; else if (js[j] === "}") { depth--; if (!depth) break; } }
    src += js.slice(i, j + 1) + "\n";
  }
  const ctx = { Math }; vm.createContext(ctx);
  vm.runInContext(src + `\nthis.fns = { ${names.join(", ")} }; this.setNow = t => { Date.now = () => t; };`, ctx);
  return { ...ctx.fns, setNow: ctx.setNow };
}

const day = 86400e3;
const weekday = t => new Date(t).toLocaleDateString([], { weekday: "short" });
const monthDay = t => new Date(t).toLocaleDateString([], { month: "short", day: "numeric" });
const clock = t => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

test("app: whenLabel names the weekday inside the last week and the date beyond it, ageLabel counts days past a week, agoWhen never repeats itself", () => {
  const { whenLabel, ageLabel, agoWhen, setNow } = appFns(["marketDate", "whenLabel", "ageLabel", "agoWhen"]);
  // the night of 2026-12-05 00:10 ET, the Cboe outage's sixteenth calendar day: the last good chain write is 2026-11-19 17:21:50 ET
  const now = Date.UTC(2026, 11, 5, 5, 10), chain = 1795126910301; setNow(now);
  assert.equal(whenLabel(chain), `${weekday(chain)}, ${monthDay(chain)} ${clock(chain)}`, "fifteen days back carries the month and day, not a bare weekday");
  assert.equal(ageLabel(chain), "15d ago");
  assert.equal(agoWhen(chain), `15d ago (${whenLabel(chain)})`);
  // two days back (Thursday's close) is still "Thu 4:00 PM", and the age label stays that same string — but agoWhen says it once
  const thu = Date.UTC(2026, 11, 3, 21, 0);
  assert.equal(whenLabel(thu), `${weekday(thu)} ${clock(thu)}`); assert.equal(ageLabel(thu), whenLabel(thu)); assert.equal(agoWhen(thu), whenLabel(thu));
  // six days and 23 hours back is the last moment the weekday alone still places it; seven days back is not
  const almost = now - 7 * day + 3600e3, week = now - 7 * day;
  assert.equal(whenLabel(almost), `${weekday(almost)} ${clock(almost)}`); assert.equal(ageLabel(almost), whenLabel(almost));
  assert.equal(whenLabel(week), `${weekday(week)}, ${monthDay(week)} ${clock(week)}`); assert.equal(ageLabel(week), "7d ago");
  // last year carries the year instead of the weekday
  const lastYear = Date.UTC(2025, 10, 19, 22, 21);
  assert.match(whenLabel(lastYear), /2025/); assert.doesNotMatch(whenLabel(lastYear), new RegExp(`^${weekday(lastYear)}`));
  // the hours and minutes below a day are untouched
  assert.equal(ageLabel(now - 90e3), "2m ago"); assert.equal(ageLabel(now - 5 * 3600e3 - 3 * 60e3), "5h 3m ago"); assert.equal(ageLabel(0), "—");
  assert.equal(agoWhen(now - 5 * 3600e3 - 3 * 60e3), `5h 3m ago (${whenLabel(now - 5 * 3600e3 - 3 * 60e3)})`);
  // today is the clock time alone
  assert.equal(whenLabel(now - 60e3), clock(now - 60e3));
});
