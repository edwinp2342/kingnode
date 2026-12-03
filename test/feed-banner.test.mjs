// The app's chain-outage detector, read out of app.html: the loop is alive but the chain vendor is refusing every chain.   `node --test test/feed-banner.test.mjs`
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function appFn(name) {
  const html = fs.readFileSync(new URL("../app.html", import.meta.url), "utf8"); const js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const i = js.indexOf(`function ${name}(`); assert.ok(i >= 0, `${name} lives in app.html`); let j = js.indexOf("{", i), depth = 0; for (; j < js.length; j++) { if (js[j] === "{") depth++; else if (js[j] === "}") { depth--; if (!depth) break; } }
  const ctx = { Math }; vm.createContext(ctx); vm.runInContext(js.slice(i, j + 1) + `\nthis.fn = ${name};`, ctx); return ctx.fn;
}

test("app: chainOutage fires on a cycle of chains all refused with one error, stays quiet on the usual handful of misses", () => {
  const chainOutage = appFn("chainOutage");
  // the 2026-11-19/20 outage as index.json showed it: a tier-B cycle, a dozen 403s, the run started inside the outage so chainAt is 0
  const tierB = ["HWM", "VEEV", "WWD", "GLW", "ZS", "KMB", "SPCX", "SOXL", "SNDK", "TQQQ", "VOO", "GOOG"].map(s => `cb:${s}:http 403`);
  const o = chainOutage({ fail: ["b:ROKU", ...tierB], chainAt: 0 }, 1795126910301);
  assert.ok(o, "a dozen tier-B chains refused with the same status is an outage");
  assert.equal(o.error, "http 403"); assert.equal(o.n, 12); assert.equal(o.core, 0); assert.equal(o.tierB, 12); assert.equal(o.since, 1795126910301, "scan.json's write stands in for the loop's reset chainAt");
  // a core cycle: 79 of 80 names refused, one bar miss and a short-volume error in the list too
  const core = Array.from({ length: 79 }, (_, i) => `c:S${i}:http 403`);
  const c = chainOutage({ fail: ["b:ROKU", "sv:timeout", ...core, "cb:XLP:http 403"], chainAt: 1795100000000 }, 0);
  assert.equal(c.core, 79); assert.equal(c.tierB, 1); assert.equal(c.n, 80); assert.equal(c.since, 1795100000000, "the loop's own chainAt when it is newer than anything the app loaded");
  // the ordinary nights: one tier-B miss, a couple of 429s, the rate-limit marker — not an outage
  assert.equal(chainOutage({ fail: ["b:ROKU"] }), null);
  assert.equal(chainOutage({ fail: ["b:ROKU", "cb:ROKU:http 404", "cb:BRK.B:no options", "cb:ABC:http 429", "cb:rate-limited after 6"] }), null);
  assert.equal(chainOutage({ fail: [] }), null); assert.equal(chainOutage(null), null); assert.equal(chainOutage({}), null);
  // nine misses with mixed errors is still noise; the tenth with the same error tips it
  const mixed = Array.from({ length: 9 }, (_, i) => `cb:S${i}:${i % 2 ? "http 404" : "no options"}`);
  assert.equal(chainOutage({ fail: mixed }), null);
  assert.ok(chainOutage({ fail: Array.from({ length: 10 }, (_, i) => `cb:S${i}:http 403`) }));
  // no chain write anywhere yet → since is null rather than 0, so the banner leaves the "last good update" clause out
  assert.equal(chainOutage({ fail: tierB, chainAt: 0 }, 0).since, null);
});

test("app: anomalyStaleness says when suspicious flow is a past session's tape, stays quiet while the file is current or the open is minutes old", () => {
  const anomalyStaleness = appFn("anomalyStaleness");
  // Sunday 2026-11-22 during the Cboe outage: anomalies.json still dated Thursday, the tape's session is Friday
  const st = anomalyStaleness({ date: "2026-11-19", at: 1795126910323 }, "2026-11-20");
  assert.ok(st, "a file one session behind is stale");
  assert.equal(st.date, "2026-11-19"); assert.equal(st.session, "2026-11-20"); assert.equal(st.days, 1);
  assert.match(st.title, /Thu, Nov 19 session's tape/); assert.match(st.note, /one day before the current session/);
  // Monday with chains still blocked: two sessions behind, said in days
  assert.match(anomalyStaleness({ date: "2026-11-19" }, { date: "2026-11-23", openMin: 45 }).note, /4 days before/);
  // the ordinary weekend: Friday's file over Friday's session is current; so is today's file during the day
  assert.equal(anomalyStaleness({ date: "2026-11-20" }, "2026-11-20"), null);
  assert.equal(anomalyStaleness({ date: "2026-11-23" }, { date: "2026-11-23", openMin: 120 }), null);
  // 9:35 on a trading day: yesterday's file is simply the last pass — the first chain refresh rewrites it within minutes
  assert.equal(anomalyStaleness({ date: "2026-11-20" }, { date: "2026-11-23", openMin: 5 }), null);
  assert.ok(anomalyStaleness({ date: "2026-11-20" }, { date: "2026-11-23", openMin: 25 }), "twenty minutes in with no pass is stale");
  // nothing to compare → nothing said
  assert.equal(anomalyStaleness(null, "2026-11-20"), null); assert.equal(anomalyStaleness({ date: "2026-11-20" }, null), null); assert.equal(anomalyStaleness({ date: "today" }, "2026-11-20"), null);
});

test("app: closeReadStaleness judges the Data health row by session — Friday's read is current all weekend, a read that skipped a session is behind", () => {
  const html = fs.readFileSync(new URL("../app.html", import.meta.url), "utf8"); const js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const fn = name => { const i = js.indexOf(`function ${name}(`); assert.ok(i >= 0, `${name} lives in app.html`); let j = js.indexOf("{", i), depth = 0; for (; j < js.length; j++) { if (js[j] === "{") depth++; else if (js[j] === "}") { depth--; if (!depth) break; } } return js.slice(i, j + 1); };
  const line = start => { const i = js.indexOf(start); assert.ok(i >= 0, `${start} lives in app.html`); return js.slice(i, js.indexOf("\n", i)); };
  const ctx = { Math, Date, Intl, String }; vm.createContext(ctx);
  vm.runInContext([line("const NYSE_HOLIDAYS ="), line("const NYSE_HALF_DAYS ="), fn("sessionCloseMinOf"), fn("marketDate"), fn("prevTradingDay"), fn("closeReadExpectedDate"), fn("closeReadStaleness")].join("\n")
    + "\nthis.o = { closeReadExpectedDate, closeReadStaleness };", ctx);
  const { closeReadExpectedDate, closeReadStaleness } = ctx.o; const et = (d, h, m) => Date.UTC(2026, 10, d, h + 5, m); // November: ET + 5h = UTC
  // Saturday 2026-11-28 00:10 ET (tonight): Friday's half-day read is the one expected
  assert.equal(closeReadExpectedDate(et(28, 0, 10)), "2026-11-27"); assert.equal(closeReadStaleness({ date: "2026-11-27" }, et(28, 0, 10)), null);
  // the half day: Thursday was a holiday, so until 13:05 the expected read is Wednesday's; from 13:05 it is Friday's own
  assert.equal(closeReadExpectedDate(et(27, 13, 4)), "2026-11-25"); assert.equal(closeReadExpectedDate(et(27, 13, 6)), "2026-11-27");
  // a normal Tuesday: Monday's read until 16:05, then today's
  assert.equal(closeReadExpectedDate(et(24, 16, 4)), "2026-11-23"); assert.equal(closeReadExpectedDate(et(24, 16, 6)), "2026-11-24");
  // Monday morning: Friday's; Sunday: Friday's
  assert.equal(closeReadExpectedDate(et(23, 10, 0)), "2026-11-20"); assert.equal(closeReadExpectedDate(et(22, 12, 0)), "2026-11-20");
  // today's 3:50 call during the session is never behind; a read that skipped a session is, and the note names the missed session
  assert.equal(closeReadStaleness({ date: "2026-11-24" }, et(24, 15, 52)), null);
  const st = closeReadStaleness({ date: "2026-11-25" }, et(28, 0, 10)); assert.ok(st, "Wednesday's read on Saturday means Friday's close went unread");
  assert.equal(st.expected, "2026-11-27"); assert.match(st.note, /no read for the Fri, Nov 27 session/);
  assert.equal(closeReadStaleness(null, et(28, 0, 10)), null); assert.equal(closeReadStaleness({ date: "today" }, et(28, 0, 10)), null);
  // anomalyStaleness now carries the session label the Data health row prints
  assert.equal(appFn("anomalyStaleness")({ date: "2026-11-19" }, "2026-11-27").label, "Thu, Nov 19");
});

test("app: chainStaleness judges the Chain row by session — the outage's nine-day-old chain is red, Friday's chain is current all weekend; minsLabel reads as a person does", () => {
  const html = fs.readFileSync(new URL("../app.html", import.meta.url), "utf8"); const js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const fn = name => { const i = js.indexOf(`function ${name}(`); assert.ok(i >= 0, `${name} lives in app.html`); let j = js.indexOf("{", i), depth = 0; for (; j < js.length; j++) { if (js[j] === "{") depth++; else if (js[j] === "}") { depth--; if (!depth) break; } } return js.slice(i, j + 1); };
  const line = start => { const i = js.indexOf(start); assert.ok(i >= 0, `${start} lives in app.html`); return js.slice(i, js.indexOf("\n", i)); };
  const ctx = { Math, Date, Intl, String }; vm.createContext(ctx);
  vm.runInContext([line("const NYSE_HOLIDAYS ="), fn("marketDate"), fn("prevTradingDay"), fn("anomalyStaleness"), fn("tapeSessionDate"), fn("chainStaleness"), fn("minsLabel")].join("\n")
    + "\nthis.o = { chainStaleness, minsLabel };", ctx);
  const { chainStaleness, minsLabel } = ctx.o; const et = (d, h, m) => Date.UTC(2026, 10, d, h + 5, m); // November: ET + 5h = UTC
  const outageChain = 1795126910301; // scan.json's chainAt: Thu 2026-11-19 5:15 PM ET, the last chain Cboe served
  // Sunday 2026-11-29 00:15 ET: the tape's session is Friday, the chain is Thursday's — stale, 8 days, and the note names the session
  const st = chainStaleness(outageChain, et(29, 0, 15)); assert.ok(st, "a chain from before the last session is stale");
  assert.equal(st.date, "2026-11-19"); assert.equal(st.session, "2026-11-27"); assert.equal(st.days, 8); assert.equal(st.label, "Thu, Nov 19");
  assert.match(st.note, /Thu, Nov 19 session's chain — 8 days behind/);
  // Friday 11-20 at 9:35: Thursday's chain is simply the last one — the first refresh after the open rewrites it; by 9:55 it is a session behind
  assert.equal(chainStaleness(outageChain, et(20, 9, 35)), null);
  assert.match(chainStaleness(outageChain, et(20, 9, 55)).note, /a session behind/);
  // the ordinary weekend: a chain written at Friday's 3:55 PM is current on Saturday, Sunday and Monday before the open
  const fridayChain = et(27, 12, 55); // the half day's last chain
  assert.equal(chainStaleness(fridayChain, et(28, 10, 0)), null); assert.equal(chainStaleness(fridayChain, et(30, 9, 0)), null);
  assert.ok(chainStaleness(fridayChain, et(30, 10, 30)), "Monday mid-morning on Friday's chain is stale");
  // a chain written after the close belongs to that session: Thursday 5:15 PM over Thursday's session is current
  assert.equal(chainStaleness(outageChain, et(19, 20, 0)), null);
  // nothing to judge → nothing said
  assert.equal(chainStaleness(null), null); assert.equal(chainStaleness(0), null); assert.equal(chainStaleness(NaN), null);
  // minutes as a person reads them
  assert.equal(minsLabel(45), "45m"); assert.equal(minsLabel(89), "89m"); assert.equal(minsLabel(200), "3h 20m"); assert.equal(minsLabel(2115), "35h 15m");
  assert.equal(minsLabel(13379), "9.3d"); assert.equal(minsLabel(null), "—"); assert.equal(minsLabel(NaN), "—"); assert.equal(minsLabel(0), "0m");
});

test("app: the Market sweep row follows the feed's sweep cadence — a 13-minute-old overnight sweep is not STALE, a 13-minute-old regular-hours one is", () => {
  const html = fs.readFileSync(new URL("../app.html", import.meta.url), "utf8"); const js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const fn = name => { const i = js.indexOf(`function ${name}(`); assert.ok(i >= 0, `${name} lives in app.html`); let j = js.indexOf("{", i), depth = 0; for (; j < js.length; j++) { if (js[j] === "{") depth++; else if (js[j] === "}") { depth--; if (!depth) break; } } return js.slice(i, j + 1); };
  const line = start => { const i = js.indexOf(start); assert.ok(i >= 0, `${start} lives in app.html`); return js.slice(i, js.indexOf("\n", i)); };
  const ctx = { Math, Date, Intl, String }; vm.createContext(ctx);
  vm.runInContext([line("const NYSE_HOLIDAYS ="), line("const NYSE_HALF_DAYS ="), fn("sessionCloseMinOf"), fn("marketDate"), fn("marketPhase"), fn("sweepEveryMin"), fn("sweepStaleMin")].join("\n")
    + "\nthis.o = { sweepEveryMin, sweepStaleMin, marketPhase };", ctx);
  const { sweepEveryMin, sweepStaleMin, marketPhase } = ctx.o; const et = (d, h, m) => Date.UTC(2026, 11, d, h + 5, m); // December: ET + 5h = UTC
  // the feed's cadences (snapshot.mjs CADENCE.sweep), plus seven minutes of grace
  assert.deepEqual(["regular", "pre", "post", "overnight", "closed"].map(sweepEveryMin), [5, 10, 10, 30, 360]);
  // Thu 2026-12-03 00:10 ET, overnight: the sweep written at 23:57 is 13 minutes old — on time, not stale (the flat 12-minute rule called it STALE)
  const night = et(3, 0, 10); assert.equal(marketPhase(night), "overnight"); assert.equal(sweepStaleMin(et(2, 23, 57), night), 37);
  assert.ok(13 < sweepStaleMin(et(2, 23, 57), night), "13 minutes between 30-minute sweeps is healthy"); assert.ok(40 > sweepStaleMin(et(2, 23, 30), night), "40 minutes overnight is a missed sweep");
  // Thu 10:00 ET, regular hours: a 5-minute sweep is stale at 13 minutes, as before
  const day = et(3, 10, 0); assert.equal(marketPhase(day), "regular"); assert.equal(sweepStaleMin(et(3, 9, 47), day), 12);
  // pre and post market: 10-minute sweeps, stale past 17
  assert.equal(sweepStaleMin(et(3, 8, 0), et(3, 8, 5)), 17); assert.equal(sweepStaleMin(et(3, 17, 0), et(3, 17, 5)), 17);
  // 4:02 AM: the phase is pre but the last sweep was the overnight one at 3:40 — the longer cadence stands until the first pre-market sweep lands
  assert.equal(marketPhase(et(3, 4, 2)), "pre"); assert.equal(sweepStaleMin(et(3, 3, 40), et(3, 4, 2)), 37);
  // 4:05 PM: post, the 3:58 regular sweep is judged on the post cadence (the longer of the two)
  assert.equal(sweepStaleMin(et(3, 15, 58), et(3, 16, 5)), 17);
  // no write time: the current phase alone
  assert.equal(sweepStaleMin(0, day), 12); assert.equal(sweepStaleMin(null, night), 37);
});
