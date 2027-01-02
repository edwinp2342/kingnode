# Maintenance log

A scheduled session runs every night at 12:00 AM ET: health checks on the feed and the app, the test suite, bug fixes, and at
most one small improvement from the backlog when everything is clean. Each run appends an entry here (newest first) and pushes.

## How a run works
1. `cd /home/claude/kingnode || git clone https://github.com/edwinp2342/kingnode /home/claude/kingnode`; `git checkout main` (the clone can be left
   on a detached HEAD — on 2026-12-26 it was, so `git pull --ff-only origin main` moved HEAD but not `main` and the first push was rejected as
   behind); `git pull --ff-only origin main`; `npm install`.
2. `npm test` and `python3 test/smoke.py` — both must be green before anything else is touched.
3. Health, from the data branch (`https://raw.githubusercontent.com/edwinp2342/kingnode/data/…`, add `?x=<timestamp>` to dodge the CDN).
   `node scripts/health.mjs` runs the checks below as one command, the feed workflow included (one line per check, `RED` where something
   is wrong, exit 1; `DATA_DIR=<local copy of the data branch>` reads files instead, `NO_RUNS=1` skips `gh run list`) — still read the
   lines, it judges the shape, not the sense of the numbers:
   `index.json` (fresh within the last 10 minutes during market hours, within a few hours otherwise; `status.*` sane),
   the feed workflow (`gh run list --workflow=data.yml --limit 3` — one run in progress, not failing in a loop),
   `close-read.json` (on a trading day: a 15:50/15:58 read exists — 12:50/12:58 on a 1 PM half day — flow totals in the billions not trillions,
   an outcome after 16:03 / 13:03; run by hand before the first read lands, the previous session's read is the one expected),
   `settle` (the pair of the session before the last open went `official` by 10:30 ET of that open; red when still provisional),
   `pair` (the newest session's call and final built from two tapes, the call written first; red on twins unless the call is marked `rebuilt`),
   `anomalies.json` (counts sane, no single symbol dominating), `hist/index.json` (coverage climbing toward the whole core list,
   no symbol older than 7 days), `macro.json` (readings dated this month or last), `breadth.json`, `scan.json` (rows for the chain list),
   `calendar` (the hand-kept NYSE holiday list runs more than 90 days past today; red means add next year's dates to
   `scripts/market-clock.mjs` and `app.html` — test/health.test.mjs keeps the two copies equal).
4. Fix what the checks and tests reveal. Small, safe, tested changes only: no architecture rewrites, keep the single-file app,
   keep tests green, add a test for every bug fixed.
5. When `app.html` changed: bump `KN_VERSION`, the `CACHE` name in `sw.js`, and "Personal build · vNN" in `index.html`;
   `node scripts/inline-lab.mjs` if `scripts/lab.mjs` changed. When feed code changed (`scripts/*.mjs` used by `snapshot.mjs`):
   cancel the in-progress feed run, wait for it to finish, redispatch
   (`gh api -X POST repos/edwinp2342/kingnode/actions/workflows/data.yml/dispatches -f ref=main -f 'inputs[loop_minutes]=330'`).
6. Commit with the attribution trailer, push `main`, republish the preview artifact when the app changed, append the entry below.

## Rules
- Never print, log, commit or paste a token or key. Keys live in ⚙ Settings in the browser or in Railway Variables.
- No live trading, no orders, no purchases, no changes to the other scheduled tasks.
- Prefer finishing one small thing over starting a big one. A risky or large change becomes a proposal in the Backlog, not a commit.
- Say plainly in the entry what was not checked or could not be verified.

## Backlog (pick at most one per clean night)
- Lab: ten-year history for the rest of the chain list (see docs/LAB.md milestone 3). Size settled 2026-12-01: 137 KB a name, 46 MB for the
  whole chain list on a 14.5 MB repo — fine. Since 2026-12-01 the repo variable `HIST_SYMBOLS` (Settings → Secrets and variables → Actions →
  Variables; comma-separated) adds names without a code change; the tier-B list is re-picked from the sweep every 15 minutes, so a static
  list of the names Edwin researches most is the sane first step. Making the feed follow the tier-B list on its own is a feed change for a
  night when Edwin says so.
- Suspicious flow: per-sector roll-up (which sectors are drawing the money today).
- Macro tab: FRED series as Lab features once a FRED key is configured.
- Docs: keep README's feature list and test counts current.
- Question for Edwin (2026-12-19): the app's Robinhood quote path prefers `adjusted_previous_close` over `previous_close` (app.html, `rhQuote`),
  so on an ex-dividend day the broker tape's day change is against the dividend-adjusted close (Robinhood's own convention), while the feed's
  settle now uses the raw close. Swapping the order fixes dividends but would break the day on a split (Robinhood's `previous_close` is
  unadjusted there). Leave as is unless Edwin wants the raw convention everywhere; a reply in the nightly session settles it.
- Proposal (needs Edwin): **the Cboe 403 is a request-shape block, answered by the probe on 2026-11-24** (run 45331499016, `probe/probe.json` on the
  `probe` branch): the SPY chain returns 403 (a Cloudflare "Attention Required" page) for the feed's user agent, an empty one, curl's and a plain
  browser UA alike, and 200 with the real 5.7 MB chain once the browser-shaped headers go with it (`accept: application/json`, `accept-language`,
  `referer: https://www.cboe.com/`, `origin: https://www.cboe.com`, `sec-fetch-dest: empty`, `sec-fetch-mode: cors`, `sec-fetch-site: same-site`);
  same for `_SPX` and the intraday chart; the symbol directory and Yahoo were never affected. So the runner's IP is fine and the fix is one fetch
  line in `api/_lib/data.js` (the chain fetch, line 28) sending those headers — but it is a block on non-browser clients, so whether to send them is
  Edwin's call, not a nightly run's. The alternative stays a provider switch via `DATA_PROVIDER` + a Tradier sandbox or Polygon key in the repo's
  Actions secrets (docs/MARKET-DATA.md), no code change. A reply of "send the browser headers" or "switch to Tradier/Polygon" in the nightly
  session, or a note here, settles it.
- Question for Edwin (2026-12-24): the 15:58 **final** read is judged like the 15:50 call — SPY from the read's print to the 16:03 price,
  ±0.03% is "flat", and flat is a miss for a BUY or SELL (`resolveCloseRead`, close-read.mjs line 161–163). Five minutes rarely moves SPY
  0.03%, so the finals on 12-21 (C), 12-22 (A, −0.01% official) and 12-23 (A, +0.023%) all show "✗" in the Data status row and the
  closing-read card although two of the three went the called way; the record is unaffected (`isCallRead` keeps the finals out of it,
  and the app's per-kind record at app.html line 1618 counts them separately). Options: (a) a final whose move is flat gets `hit: null`
  (unjudged, no mark), (b) the final is judged against the next session's open instead of the 16:03 price, (c) leave it — the mark is
  honest about what the read predicted. (a) is a one-line feed change plus a test; (b) changes what the read means. A reply in the nightly
  session settles it; nothing changed meanwhile.
- Suspicious flow per-sector roll-up needs a symbol → sector map the repo does not have (only the halal universe carries sectors). Proposal:
  the feed's weekly `symbols` pass could pull `sector` from Yahoo's quoteSummary (`assetProfile`) for the chain list and write `sectors.json`;
  the card then sums premium by sector. Two nights' work (feed + app), not one. Measured 2026-12-14: the halal universe's 110 names cover 51
  of the 77 core names, 32 of the 150 tier-B names and 10 of the 40 items in anomalies.json (ETFs, indexes and the ADRs are the gap), so an
  app-only roll-up from that map is not worth shipping — the feed-side map is the real first step.

## Entries

### 2027-01-02 — scheduled run 51
- Checked: 107 tests and smoke green before changes (no commits or issues from Edwin since run 50). Friday night after New Year's Day,
  feed in the `closed` phase: loop in progress on `2a776c2` (run 53224795582, dispatched 19:44 ET 01-01, cycle 25, index.json 8.6 min old;
  fast 76/77 bars — VIX bar-less again, the Yahoo closed-day gap of 12-26, quote still right: 17.69 vs prev 16.82, the real 12-31 move;
  0 fails, 0 429s; sweep 5027/5027 in 56 s, push 4.3 s, 0 slow of 31; `fail` 12 chain 403s). Watchdog tick 4.4 h earlier, success; last
  loops cancelled ×3 (handoffs). close-read.json "2026-12-31 15:58 BALANCED D −15 · core $23.27B · market $65.88B · unjudged (provisional)";
  `pair` 15:50 SELL −26 / 15:58 BALANCED −15; `settle` "2026-12-30 × 2 official (quote)". Record 68 reads, 12/21. breadth `day: 2026-12-31`.
  anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77, oldest SPX 2.25 d. macro ok (CPI 2026-11, EFFR 4.14% on 12-30). scan
  337 rows, `at` 11-19 (frozen); chainAt 43.3 d — the Cboe block's forty-fourth day. health.mjs all green.
- Found: no bugs. Swept for the next year-rollover trap after runs 49–50: the NYSE holiday and half-day lists in scripts/market-clock.mjs and
  app.html are identical and run through 2027-12-24 / 2027-11-26; app FOMC dates run through 2027-12-08.
- Improvement (c5c5c2a): health.mjs `calendar` line — how far the hand-kept holiday list runs (356 d tonight), red inside 90 days with
  where to add the next year; new test in test/health.test.mjs for the runway and for app.html's copy matching the feed's. README count 108;
  step 3 above names the check. Not feed code (no redispatch); app.html unchanged (v82 stays, no artifact publish).
- State: 108 tests green, smoke clean.
- Not verified: github.io (unreachable from here); Monday 01-04's first 2027 session (expect the 12-31 pair official by 10:30). Backlog
  questions for Edwin (Cboe headers, ex-dividend convention, flat finals, Lab names) still open.

### 2027-01-01 — scheduled run 50
- Checked: **npm test red before changes, 106/107** (no commits or issues from Edwin since run 49); smoke clean. New Year's Day (market
  closed), feed in the `closed` phase: loop in progress on `f88979a` (run 53079129332, dispatched 21:58 ET, cycle 100, index.json 1.4 min old;
  fast 77/77 bars, 0 fails, 0 429s; sweep 5027/5027 in 43 s, push 3.6 s, 0 slow of 221; `fail` 12 chain 403s). Watchdog tick 2.4 h earlier,
  success; last loops cancelled ×3 (handoffs). close-read.json "2026-12-31 15:58 BALANCED D −15 · core $23.27B · market $65.88B · unjudged
  (provisional)"; `pair` 15:50 SELL −26 / 15:58 BALANCED −15 (two tapes); `settle` "2026-12-30 × 2 official (quote)". Record 68 reads, 12/21
  (C 4/11, B 5/6, D 3/4). breadth `day: 2026-12-31` (615 up / 2095 down, 32.5% above the 50-day). anomalies.json 2026-11-19 (frozen, 40 items,
  XLP 3). hist 77/77, oldest SPX 1.25 d. macro ok, EFFR 4.14% on 12-30. **Run 49's BLS fix verified on a post-rollover refresh:** macro.json
  written 1.4 min before the check still carries cpi 2026-11 y/y 3.73%, core 2.93%, hourly earnings y/y 2.97%. scan 337 rows, `at` 11-19
  (frozen); chainAt 42.3 d — the Cboe block's forty-third day, no decision on the Backlog proposal. health.mjs all green.
- Found 1 bug (app, year rollover): `whenLabel()` took the seven-day cut from `Date.now()` but the same-year test from `new Date()` — two
  reads of the clock. In a browser they agree, but test/when-label.test.mjs pins `Date.now()` to 2026-12-05, so from 2027-01-01 the
  Nov 19 2026 stamp printed "Nov 19, 2026 5:21 PM" instead of "Thu, Nov 19 5:21 PM" and the suite went red.
- Fixed (d84795e): the year comes from `new Date(Date.now())`. The existing test is the regression test (fails on v81 today, passes on v82).
  App v82 (KN_VERSION, sw.js CACHE, index.html). Not feed code, loop left running. Preview artifact updated (version 53, two-line edit of the
  live page; capabilities and the 94 bundled data files carried). The publisher warns the page offers a plain download link viewers cannot
  use inside the artifact viewer (pre-existing; a `downloads` capability would fix it in the preview — a candidate, not urgent).
- State: 107 tests green, smoke clean. No backlog item taken — the night went to the bug.
- Not verified: github.io (unreachable from here); the preview in a browser; Monday 01-04's first 2027 session (expect the 12-31 pair to
  settle official by 10:30). Backlog questions for Edwin (Cboe headers, ex-dividend convention, flat finals, Lab names) still open.

### 2026-12-31 — scheduled run 49
- Checked: 106 tests and smoke green before changes (no commits or issues from Edwin since run 48). Wednesday night, feed in the `overnight`
  phase: loop in progress on `5ffe754` (run 52873569762, cycle 204, index.json 0.6 min old at 00:10 ET; fast 77/77 bars, 0 fails, 0 429s;
  sweep 5033/5033 in 56 s, push 4.1 s, 0 slow of 472; `fail` 12 chain 403s). Schedule tick success 5.5 h earlier; last loops cancelled ×3
  (handoffs). close-read.json "2026-12-30 15:58 BUY B +43 · core $22.77B · market $64.80B · miss (provisional)"; `pair` 15:50 BUY +49 /
  15:58 BUY +43 (two tapes — run 47's fix holding a second close); `settle` "2026-12-29 × 2 official (daily)" (the Wednesday settle run 48
  could not verify happened). Record 66 reads, 12/20 (C 4/10, B 5/6, D 3/4). breadth `day: 2026-12-30` (411 up / 2319 down, 37.5% above the
  50-day). anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77, oldest SPX 0.25 d. macro (EFFR 4.14% on 12-29, yields 4/4, BLS 4
  series, CPI 2026-11 y/y 3.73%, core 2.93%, AHE y/y 2.97%) ok. scan 337 rows, `at` 11-19 (frozen); chainAt 41.3 d — the Cboe block's
  forty-second day, no decision on the Backlog proposal. health.mjs all green. Year-end sweep: NYSE holiday lists (feed and app) run through
  2027-12-24 and mark 2027-01-01 closed; 12-31 is a full session.
- Found 1 bug (feed, year rollover): `blsReadings` asked BLS for `startyear = UTC year − 1`. From 19:00 ET tonight that is 2026–2027, and
  the latest month (2026-11, then 2026-12 from mid-January) has no year-earlier month in the answer, so CPI, core CPI and hourly-earnings y/y
  (and the `yoy13` fallback) would have gone blank on the Macro tab and in Ava until the 2027 data covered twelve months.
- Fixed (f88979a): `blsYears(now)` — the ET year and the two before it (BLS v1 allows ten). New test in test/macro.test.mjs with a BLS
  stand-in that answers only the years asked (fails on the old code); README count 107. Feed code, so run 52873569762 was cancelled
  (completed cancelled) and 52906732667 dispatched on f88979a (330 min).
- State: 107 tests green, smoke clean; app.html unchanged (v81 stays; no artifact publish). No backlog item taken — the night went to the bug.
- Not verified: github.io (unreachable from here); the fix on a real January request (the first macro refresh after 19:00 ET 12-31 —
  expect `cpi.yoy` still set for 2026-11); `HIST_SYMBOLS` on a real run (still unset). Backlog questions for Edwin (Cboe headers,
  ex-dividend convention, flat finals, Lab names) still open.

### 2026-12-30 — scheduled run 48
- Checked: 105 tests and smoke green before changes (no commits or issues from Edwin since run 47). Tuesday night, feed in the `overnight`
  phase: loop in progress on `dd732c3` (run 52667735643, dispatched 22:03 ET, cycle 100, index.json 0.2 min old at 00:10 ET; fast 77/77 bars,
  0 fails, 0 429s; sweep 5033/5033 in 44 s, push 3.5 s, 0 slow of 225; `fail` 89 chain 403s). Schedule tick 20:57 ET success; last loops
  cancelled ×3 (handoffs). **Run 47's fix verified on a live close:** 12-29 has two distinct reads — 15:50 call BALANCED D +6 written 15:50:16
  ($13.68B core / $46.38B market), 15:58 final SELL C −26 written 15:58:03 ($20.29B / $66.45B), different breadth stamps; close-read.json
  "2026-12-29 15:58 SELL C −26 · miss (provisional)". `settle` "2026-12-28 × 2 official (daily)" (the rebuilt call unjudged as repaired).
  Record 64 reads, 12/19 (C 4/10, B 5/5, D 3/4). breadth `day: 2026-12-29` (1103 up / 1619 down, 45.1% above the 50-day). anomalies.json
  2026-11-19 (frozen, 40 items, XLP 3). hist 77/77, oldest SPX 6.25 d. macro (EFFR 4.14% on 12-28, yields 4/4, BLS, cpi 2026-11) ok. scan 337
  rows, `at` 11-19 (frozen); chainAt 40.3 d — the Cboe block's forty-first day, no decision on the Backlog proposal. health.mjs all green.
- Found 0 bugs.
- Changed (one improvement, e87ed06): `scripts/health.mjs` gains a `pair` line — the newest session's call and final must be built from two
  tapes (flow total, market total, breadth stamp) with the call written first; red on twins or a late call unless the call carries `rebuilt`.
  This is the check that would have caught run 47's bug in step 3 instead of by hand. One new test in test/health.test.mjs replaying the 12-28
  twins, the repaired file and the 12-29 pair (fails on the old script); README count 106; step 3 above lists it. Not feed code, loop left running.
- State: 106 tests green, smoke clean; app.html unchanged (v81 stays; no artifact publish).
- Not verified: github.io (unreachable from here); 12-29's official settle at Wednesday 09:30 (tomorrow's `settle` line); `HIST_SYMBOLS` on a
  real run (still unset). Backlog questions for Edwin (Cboe headers, ex-dividend convention, flat finals, Lab names) still open.

### 2026-12-29 — scheduled run 47
- Checked: 104 tests and smoke green before changes (no commits or issues from Edwin since run 46). Monday night, feed in the `overnight`
  phase: loop in progress on `e6bcb09` (run 52419759311, dispatched 19:47 ET, cycle 210, index.json 0.7 min old at 00:12 ET; fast 77/77 bars,
  0 fails, 0 429s — VIX has candles again, as run 46 expected; sweep 5029/5029 in 41 s, push 3.5 s, 0 slow of 486; `fail` 89 chain 403s).
  Schedule ticks 23:40 and 17:35 ET, success; last loops cancelled ×3 (handoffs). `settle` **"2026-12-24 × 2 official (daily)"** — the Monday
  09:30 settle run 46 could not verify happened (12-24 12:50 SELL D and 12:58 SELL C both official, `src: daily`, 740.23). breadth
  `day: 2026-12-28` (1173 up / 1542 down, 46.2% above the 50-day). anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77, oldest
  SPX 5.25 d. macro (EFFR 4.14% on 12-24, yields 4/4, BLS November, cpi 2026-11) ok. scan 337 rows, `at` 11-19 (frozen); chainAt 39.3 d —
  the Cboe block's fortieth day, no decision on the Backlog proposal. `node scripts/health.mjs` all green, exit 0 — but reading the numbers:
  close-read.json "2026-12-28 15:58 BUY C +38 · core $19.45B · market $74.94B · miss (provisional)", and close-reads.json showed the 12-28
  **15:50 and 15:58 reads identical** (same flow $2.24B / $19.45B, same market $74.94B, same breadth.at, SPY 738.67), the "15:50" one written
  at 15:58:19 ET. The run's log (job 161974912901) has the real sequence: 15:50:01 `closing read 15:50: SELL C (−32)` ($158M net on $12.67B),
  15:58:03 `15:58: SELL C (−21)`, 15:58:14 market sweep done, **15:58:19 `15:50: BUY C (38)`**, 15:58:28 `15:58: BUY C (38)`, 16:03 resolved
  "2 read(s) · record 11/19".
- Found 1 bug (feed): **the market loop's closingRead() ran with a stale clock and rebuilt both reads after the final.** `marketLoop` reads
  `t = etNow()` at the top of its iteration, then sweeps for ~29 s, then called `closingRead(ph, t)`: at 15:58:19 its clock said 15:57 while
  `CR.done` was already "15:58", and `closeReadDue`'s call branch tested `done !== "15:50"` — true — so the call was rebuilt from the 15:58
  tape, `CR.done` went back to "15:50", and the fast loop owed the final again nine seconds later. The real call and final were overwritten
  by BUY C +38 twins (the record judged the rebuilt call a flat miss; the real SELL C −32 would have been a flat miss too, so the count did
  not move, but the read on file was wrong). The `rebuilt` marker resolveCloseRead() honours since run 30 was only ever set by hand.
- Fixed (dd732c3): `closeReadDue` owes the call only when nothing is on file (`done == null`), nothing but the verdict once the final is;
  the market loop passes a fresh `etNow()`; a call built alongside the final (the 15:50 tick missed) carries `rebuilt: "built at HH:MM with
  the final — the 15:50 tick was missed"` so it gets the move but no verdict. New test in test/close-read.test.mjs replaying the 12-28 minute
  (fails on the old code: the old script owes the call again), two assertions updated for the marker. README count 105.
- Data repaired on the `data` branch (0cdc7fe, between the cancel and the redispatch): the 12-28 15:50 read marked `rebuilt` (the note names
  the real call, SELL C −32 at 15:50:01, from the run log — its factors and text are lost), outcome `hit: null` / `notJudged`, record
  recomputed with the repo's `closeReadRecord()` → **11/18** (C 4/10, B 5/5, D 2/3); the 15:58 BUY C +38 left as the day's final (a genuine
  15:58-minute read, 25 s after the one it replaced). Feed run 52419759311 cancelled, 52455057140 dispatched on dd732c3 (00:15 ET, 5.5 h).
- State: 105 tests green, smoke clean; app.html unchanged (v81 stays; no artifact publish). No backlog item taken — the night went to the bug.
- Not verified: github.io (unreachable from here); the fix on a live close (Tuesday 15:50 / 15:58 — expect two different reads, the final's
  factors on a later tape than the call's, and `settle` "2026-12-28 × 2" with the call unjudged and the final official on Wednesday morning);
  `HIST_SYMBOLS` on a real run (still unset).

### 2026-12-28 — scheduled run 46
- Checked: 103 tests and smoke green before changes (no commits or issues from Edwin since run 45). Sunday night into Monday, feed in the
  `overnight` phase (the 24-hour session opened 20:00 ET): loop in progress on `fbe586c` (run 52213667825, the 5.5-hour handoff dispatched
  22:01 ET, cycle 104–105, index.json 0.3 min old at 00:10 ET on the one-minute cadence, loopEnd 03:31 ET; fast 77 quotes, 0 fails, 0 429s,
  **76/77 bars — VIX still bar-less**; sweep 5034/5034 in 28 s, push 3.9 s, 0 slow of 232; `fail` the tier-B dozen `cb:*:http 403`).
  Schedule ticks 21:53 and 17:23 ET, success; last loops cancelled ×3 (handoffs). **Run 45's fix verified again on live data:** quotes.json
  VIX `price 14.82, prev 15.68` for the 12-24 12:15 print (the −0.86 day) through the handoff into this run — the cache seeded from
  VIX-1m.json as designed; SPY 740.23 / prev 734.44, QQQ 680.84 / 677.26 with their 12-24 candles. close-read.json still the 2026-12-24 12:58
  SELL C −25 ($19.45B core / $50.78B market, `hit: false` provisional, 740.21 at 13:03) — right until Monday's 09:30 settle; the 12-23 pair
  official (`src: daily`, 734.44). Record 60 reads, 11/18 (C 4/10, B 5/5, D 2/3). breadth `day: 2026-12-24` (2059 up / 660 down, 47.6%
  above the 50-day). anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77, oldest SPX 4.25 d. macro (EFFR 4.14% on 12-23, yields
  4/4, BLS November, cpi 2026-11, wrote 5 min ago) ok. scan 337 rows, `at` 11-19 (frozen); chainAt 38.3 d old — the Cboe block's
  thirty-ninth day, no decision on the Backlog proposal. `node scripts/health.mjs` all green, exit 0. Rendered app.html headlessly against a
  shallow clone of tonight's data branch served as `data/` with the CDN unreachable, in America/New_York: all 5 groups and every secondary
  tab (32 views), no page errors, `__knErrors` empty, 0 CDN requests, every panel grepped for NaN / undefined / null / [object Object] /
  Infinity — clean; Data status "overnight · wrote 1m ago · push 3.9s", Closing read "2026-12-24 · 12:58 SELL C ✗ (provisional)"; the events
  rail "New Year's Day — market closed · in 4d · JOLTS … in 8d · … Jobs report — Employment Situation (December) 08:30 ET · in 11d" (the
  01-08 release, nothing on 01-01).
- Found 0 bugs. Noted: SPX's quote carries `regT` 13:41 ET against a last candle at 13:00 on the half day (Yahoo publishes the index's
  settled print later) — the feed takes the later of the two, as before; not a bug.
- Changed (one improvement): `scripts/health.mjs` gains a `settle` line after `record` — the reads of the session before the last opened
  session (10:30 ET of that open, an hour past the 09:30 settle pass in snapshot.mjs) must carry `outcome.official`; red when still provisional
  or never judged, a note when no read is dated that session; holidays skipped, the half day counted. Tonight it reads "2026-12-23 × 2 official
  (daily)"; from 10:30 Monday it judges the 12-24 pair, so a settle that silently fails shows up in step 3 instead of in a by-hand check
  ("owed Monday 09:30" in runs 43–45). Fixture `pair()` and one new test in test/health.test.mjs (fails on the old script). README count 104,
  step 3 above lists the check. Commit 0d37d6f. health.mjs is not feed code, so the loop was left running.
- State: 104 tests green, smoke clean; app.html and scripts/*.mjs used by snapshot.mjs unchanged (v81 stays; no artifact publish). Nothing
  taken from the Backlog proper (the Cboe headers, the ex-dividend quote convention, the flat-final question and the Lab names still need
  Edwin, FRED needs a key, the sector map is a feed night).
- Not verified: github.io (unreachable from here); the 12-24 pair's official settle at Monday 09:30 — tomorrow's `settle` line is the check
  (expect "2026-12-24 × 2 official (daily)"); Monday's open on live data: VIX's bar-less −0.86 should give way to Yahoo's baseline once
  candles print; the handoff at 03:31 ET tonight; `HIST_SYMBOLS` on a real run (still unset); the running run's boot log.

### 2026-12-27 — scheduled run 45
- Checked: 101 tests and smoke green before changes (no commits or issues from Edwin since run 44). Sunday night, feed in the `closed` phase:
  loop in progress on `c7b447e` (run 52055062237, the 5.5-hour handoff dispatched 23:11 ET, cycle 5, index.json 6.5 min old at 00:10 ET on
  the closed-phase 10-minute cadence; fast 77 quotes, 0 fails, 0 429s, **76/77 bars — VIX again**, the health line names it; sweep 5035/5035
  in 26 s, push 3.5 s, 0 slow of 7; `fail` 12 `cb:*:http 403`, the Cboe block). Schedule ticks 21:38 and 17:49 ET, success; last loops
  cancelled ×3 (handoffs). close-read.json still the 2026-12-24 12:58 SELL C −25 ($19.45B core / $50.78B market, `hit: false` provisional,
  740.21 at 13:03) — right for the weekend; the official settle is owed Monday 12-28 at 09:30. Record 60 reads, 11/18 (C 4/10, B 5/5, D 2/3).
  breadth `day: 2026-12-24` (2059 up / 660 down, 47.6% above the 50-day). anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77,
  oldest SPX 3.25 d. macro (EFFR 4.14% on 12-23, yields 4/4, BLS November, cpi 2026-11, wrote 57 min ago) ok. scan 337 rows, `at` 11-19
  (frozen); chainAt 37.3 d old — the Cboe block's thirty-eighth day, no decision on the Backlog proposal. `node scripts/health.mjs` all green,
  exit 0.
- **Found 1 bug (feed, the tape's VIX day change), the one run 44 said to watch.** quotes.json on the branch: VIX `price 14.82, prev 14.82,
  t/regT 12-24 12:15 ET` — a 0.00 day all weekend — while VIX-1m.json's `session` for the same print (`regularTime` 1798136100000) still
  carried `prevClose 15.68` (12-23's close; hist/VIX.json agrees). So Yahoo's 1d chart for ^VIX came back without candles on the closed
  weekend after the half day and its meta's `chartPreviousClose` was the last print itself (the baseline of the empty session ahead; indices
  have no `previousClose`), and `prev = prevCloseOf(m) ?? price` took it. SPY/SPX/NDX/RUT kept their 12-24 candles, so only VIX was hit.
  Yahoo is unreachable from here, so the response itself was not seen; the diagnosis is from the two files' disagreement on the same print.
- Changed: `barlessPrev(quote, nBars, cached)` in scripts/market.mjs — a bar-less quote whose prev equals its price takes the prev the last
  candle-bearing fetch of the same print (`regT`) saw; a quote with candles, a different print or nothing cached keeps Yahoo's number. The fast
  tick (snapshot.mjs) caches `{ prev, regT }` per name from every fetch that had candles and seeds the cache from `data/SYM-1m.json`'s session
  after a restart, so the fix holds across handoffs. Two new tests in test/prev-close.test.mjs (fail on the old code); an offline `--once`
  cycle against test/fake-net.mjs ran clean (the fake's weekend quotes are bar-less with no matching cache, so they keep their number). README
  count 103. Commit 431b4a2. Feed code changed, so run 52055062237 was cancelled (completed cancelled in ~20 s) and the loop redispatched on
  main (run 52061506232, 330 min). **Verified on live data:** the new run's first closed-phase push (quotes.json `at` 00:15 ET) reads VIX
  `price 14.82, prev 15.68` for the same 12-24 12:15 print — the −0.86 day is back; the cache was seeded from VIX-1m.json. Step 1's detached-HEAD trap bit again (the scheduled prompt has no `git checkout main`): `main` was moved
  to the commit and pushed.
- State: 103 tests green, smoke clean; app.html unchanged (v81 stays; no artifact publish). Nothing taken from the Backlog proper (the Cboe
  headers, the ex-dividend quote convention, the flat-final question and the Lab names still need Edwin, FRED needs a key, the sector map is a
  feed night).
- Not verified: github.io (unreachable from here); the 12-24 pair's official settle (Monday 09:30); the Monday pre-open: a bar-less VIX with the 12-24 print should
  read −0.86 until 09:30 (Yahoo's own quote-page convention), then Yahoo's baseline once candles print; `HIST_SYMBOLS` on a real run.

### 2026-12-26 — scheduled run 44
- Checked: 100 tests and smoke green before changes (no commits or issues from Edwin since run 43). Saturday night after the Christmas holiday,
  feed in the `closed` phase: loop in progress on `69ad449` (run 51874208081, the 5.5-hour handoff dispatched 19:58 ET Friday, cycle 24,
  index.json 5.8 min old at 00:10 ET on the closed-phase 10-minute cadence, loopEnd 01:28 ET; fast 77 quotes with 0 fails but **76/77 bars —
  VIX**, see below; sweep 5033/5033 in 42 s at 19:59 ET, 0 429s, push 3.6 s, 0 slow of 30; `fail` is 89 `c:*:http 403` entries because cycle 24
  was a chain cycle — the core list's Cboe 403s, the same block). Schedule ticks 19:09 and 14:55 ET, success; last loops cancelled ×3 (handoffs).
  close-read.json still the 2026-12-24 12:58 SELL C −25 ($19.45B core / $50.78B market, `hit: false` provisional, 740.21 at 13:03) — right for a
  closed Friday and Saturday; the official settle is owed Monday 12-28 at 09:30 (run 43's note). Record 60 reads, 11/18 (C 4/10, B 5/5, D 2/3).
  breadth `day: 2026-12-24` (2058 up / 660 down, 47.6% above the 50-day). anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77,
  oldest SPX 2.25 d. macro (EFFR 4.14% on 12-23, yields 4/4, BLS November, cpi 2026-11, wrote 5.8 min ago) ok. scan 337 rows, `at` 11-19
  (frozen); chainAt 36.3 d old — the Cboe block's thirty-seventh day, no decision on the Backlog proposal. `node scripts/health.mjs` all green,
  exit 0. Rendered app.html headlessly against a shallow clone of tonight's data branch served as `data/` with the CDN unreachable, in
  America/New_York: all 22 tabs, no page errors, `__knErrors` empty, 0 CDN requests (one blocked font stylesheet), every panel grepped for NaN /
  undefined / null / [object Object] / Infinity — clean. **Run 43's fix verified on live data:** the events rail reads "Christmas — market closed
  · yesterday · New Year's Day — market closed · in 6d · JOLTS … in 10d · Trade balance … in 12d · Jobs report — Employment Situation (December)
  08:30 ET · in 13d" — the 01-08 release, nothing on 01-01. README's test count current.
- Found 0 bugs. Noted while checking: the fast tick got no 1-minute bars for VIX tonight (`fast.bars` 76 of 77) — Yahoo's 1d chart for ^VIX
  came back without candles on the closed Saturday while its quote still carried the 12-24 print (14.82, `t` 12-24 12:15 ET), with `prev`
  equal to the price, so the tape's VIX day change reads 0.00 this weekend instead of 12-24's −0.86; VIX-1m.json on the branch still holds the
  12-24 session (596 bars). A Yahoo quirk on a holiday weekend, not feed code; Yahoo is unreachable from here so it could not be reproduced.
  Watch Sunday night: if VIX is still bar-less in the overnight phase, that is worth a look at `liveFetch` (snapshot.mjs line 67).
- Changed (one improvement): `scripts/health.mjs` names the names a fast tick got no bars for — quotes.json joins the files it reads, and when
  `fast.bars` is short of `fast.n` the fast line ends "· no bars: VIX" (first six names, a count past that; the count stands alone when
  quotes.json is unreadable; nothing named when the counts agree; a missing chart stays a note, not a failure). New case in test/health.test.mjs
  (fails on the old script). README count 101. Commit cf3231b. Step 1 above now says `git checkout main` first: the clone was on a detached
  HEAD tonight, so `git pull --ff-only origin main` moved HEAD but not `main` and the first push was rejected as behind; `main` was moved to
  the commit and pushed.
- State: 101 tests green, smoke clean; app.html and scripts/*.mjs used by snapshot.mjs unchanged (v81 stays; no artifact publish, loop left
  running). Nothing taken from the Backlog proper (the Cboe headers, the ex-dividend quote convention, the flat-final question and the Lab
  names still need Edwin, FRED needs a key, the sector map is a feed night).
- Not verified: github.io (unreachable from here); the 12-24 pair's official settle (Monday 09:30); the handoff at 01:28 ET tonight; whether
  VIX's bars come back on Sunday's overnight phase; `HIST_SYMBOLS` on a real run (still unset); the running run's boot log.

### 2026-12-25 — scheduled run 43
- Checked: 98 tests and smoke green before changes (no commits or issues from Edwin since run 42). Christmas night, market closed Friday, feed in
  the `closed` phase: loop in progress on `a99a41d` (run 51715029403, the 5.5-hour handoff dispatched 22:11 ET, cycle 87, index.json 9.7 min old
  at 00:10 ET on the closed-phase 10-minute cadence, loopEnd 03:42 ET; fast 77/77 with 0 fails, sweep 5033/5033 in 37 s, 0 429s, push 4.1 s,
  0 slow of 193; `fail` is the tier-B dozen `cb:*:http 403`). Schedule tick 5.6 h ago (18:31 ET), success; last loops cancelled ×3 (handoffs).
  **Run 42's open items are closed:** the half day ran as designed — close-read.json carries the 2026-12-24 12:50 call (SELL D −18, SPY 739.22)
  and the 12:58 final (SELL C −25, $19.45B core / $50.78B market, 72 names, −6% skew, SPY 739.35) judged from 13:03 (`resolvedAt` = at + 5 min,
  close 740.21, +0.116% up → both `hit: false`, provisional — a real miss, not a flat one); the record counted the 12:50 call (D 2/3; 60 reads,
  11/18, C 4/10, B 5/5); and the 12-23 pair settled official at Thursday 09:30 (`settledAt` 1798122603153, `close` 734.44, `src: daily`, the
  15:50 BUY B a hit, the 15:58 BUY A a flat miss, verdicts kept). breadth `day: 2026-12-24` (2058 up / 660 down, 47.6% above the 50-day).
  anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77, oldest SPX 1.25 d (the Wednesday refresh). macro (EFFR 4.14% on 12-23,
  yields 4/4, BLS November, cpi 2026-11, wrote 57 min ago) ok. scan 337 rows, `at` 11-19 (frozen); chainAt 35.3 d old — the Cboe block's
  thirty-sixth day, no decision on the Backlog proposal. `node scripts/health.mjs` all green, exit 0, matched the by-hand numbers. Rendered
  app.html headlessly against a shallow clone of tonight's data branch served as `data/` with the CDN unreachable, in America/New_York: all 5
  groups and every secondary tab, no page errors, `__knErrors` empty, 0 CDN requests (one blocked font stylesheet), every panel grepped for NaN /
  undefined / null / [object Object] / Infinity — clean; Closing read "2026-12-24 · 12:58 SELL C ✗ (provisional) · 11h 13m ago"; the events rail
  "Christmas Eve — 1:00 PM close · yesterday · Christmas — market closed · today · New Year's Day — market closed · in 7d", one row each.
- **Found 1 bug (app, calendar + a stray alert).** The rail went on "Jobs report (NFP) 08:30 ET · in 7d" — a jobs report on New Year's Day.
  `autoEvents()` pushed "Jobs report (NFP)" on the first Friday of each of the next three months unless a jobs row sat on that exact date, so
  from Christmas (January entered the three-month window) the rail, the Calendar tab and Ava's context listed 2027-01-01 next to the real
  2027-01-08 release (BLS moves it when the first Friday is the holiday), and `checkEventAlerts` would have rung for it at 08:00 on a closed
  day; the date keys also came from `toISOString()`, the previous day east of UTC.
- Changed: a month that already carries a jobs row (built-in or feed) keeps it; a first Friday that is an exchange holiday gets no guess (the
  BLS date is irregular then — a Thursday before July 4, the next Friday after New Year's); opex on a third-Friday holiday is the Thursday
  before; keys are local dates. New test/calendar-nfp.test.mjs (January 2027 has one jobs row, 01-08, nothing but the holiday on 01-01; April
  2027 past the calendar gets 04-02 / 04-16; nothing on Good Friday 2026; a planted third-Friday holiday moves May 2027's opex to 05-20; fails
  on v80). App v81 (KN_VERSION, sw.js CACHE, index.html). README count 100. Commit 048335a.
- State: 100 tests green, smoke clean; scripts/*.mjs unchanged so the loop was left running; preview artifact updated (version 52, the live
  page was the v80 app.html inside the publisher's wrapper; capabilities carried forward; the 94 bundled snapshot files left in place). Nothing
  taken from the Backlog (the Cboe headers, the ex-dividend quote convention, the flat-final question and the Lab names still need Edwin, FRED
  needs a key, the sector map is a feed night).
- Not verified: github.io (unreachable from here); the 12-24 pair's official settle — Friday is closed, so expect it Monday 12-28 at 09:30
  (`src: daily` against closes.json's close), and Saturday / Sunday / Monday nights' close-read line should keep naming the 12-24 session;
  the handoff at 03:42 ET tonight; `HIST_SYMBOLS` on a real run (still unset); the running run's boot log; the fix on a live browser's
  Calendar tab (the headless render showed the rail only).

### 2026-12-24 — scheduled run 42
- Checked: 98 tests and smoke green (no commits or issues from Edwin since run 41). Wednesday night, feed in the overnight phase: loop in
  progress on `a7eb980` (run 51468453013, the 5.5-hour handoff dispatched 18:58 ET, cycle 247, index.json 0.2 min old at 00:10 ET, loopEnd
  00:29 ET so the next handoff was minutes away; fast 77/77 with 0 fails, sweep 5036/5036 in 45 s, 0 429s, push 3.3 s, 0 slow of 648; `fail`
  is the tier-B dozen `cb:*:http 403`). Schedule tick 1.8 h ago (22:23 ET), success; last loops cancelled ×3 (handoffs). **Run 41's open item
  is closed:** the 12-22 pair went `official: true` at Wednesday 09:30 (`settledAt` 1798036214873, `close` 728.70, `src: daily`; the 15:50
  BUY B stays a hit at +0.11%, the 15:58 BUY A a miss at −0.01% flat, both provisional verdicts kept) and the afternoon sweep left them alone.
  Tonight's session: close-read.json 2026-12-23 15:58 BUY A +85 ($20.94B core / $68.29B market, 72 names, 24% skew; SPY 734.29 → 734.46 at
  16:03, +0.023% = flat → `hit: false`, provisional; the 15:50 call BUY B +47, 733.79 → 734.46, `hit: true`). close-reads.json 58 reads,
  record 11/17 (C 4/10, B 5/5, D 2/2 — the 12-23 B counted; the A finals are not in the record by design, see the Backlog question).
  breadth `day: 2026-12-23` (1802 up / 928 down, 43.1% above the 50-day). anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77,
  **oldest SPX 0.25 d — the Wednesday weekly refresh ran** (bars through 12-23, `remaining: 0`). macro (EFFR 4.14% on 12-22, yields 4/4,
  BLS November, cpi 2026-11, wrote 5 min ago) ok. scan 337 rows, `at` 11-19 (frozen); chainAt 34.3 d old — the Cboe block's thirty-fifth
  day, no decision on the Backlog proposal. `node scripts/health.mjs` all green, exit 0, matched the by-hand numbers. Rendered app.html
  headlessly against a shallow clone of tonight's data branch served as `data/` with the CDN unreachable, in America/New_York: all 5 groups
  and every secondary tab, no page errors, `__knErrors` empty, 0 CDN requests, every panel grepped for NaN / undefined / null / [object
  Object] / Infinity — clean; Data status "overnight · wrote 2m ago · push 3.4s", Closing read "2026-12-23 · 15:58 BUY A ✗ (provisional) ·
  8h 14m ago". Run 41's holiday fix on live data: the events rail lists "GDP … yesterday · Christmas Eve — 1:00 PM close 13:00 ET today ·
  Christmas — market closed tomorrow", one row each; the Calendar tab shows Christmas Eve once in the grid ("1pm close"), once in "This
  month, in order" — no duplicate. README's test count (98) current.
- Found 0 bugs. Nothing taken from the Backlog (every item needs Edwin, a key or a feed night). Noted while checking: the 15:58 finals have
  been marked "✗" three sessions running on flat 5-minute moves, two of them in the called direction — a semantics question, not a bug, so
  it is written up as a Backlog question for Edwin rather than changed.
- State: 98 tests green, smoke clean; app.html and scripts/*.mjs unchanged (v80 stays; no artifact publish, loop left running). Docs only.
- Not verified: github.io (unreachable from here); the half day on live data — Friday 00:10 check close-read.json carries a 12-24 12:50 call
  and 12:58 final judged from 13:03 ("closes 1:00 PM" badge, the 12:30 heads-up before the 1 PM close), the record counted the 12:50 call,
  and the 12-23 pair settled official at Thursday 09:30 (Friday 12-25 is closed, so the 12-24 pair's official settle is Monday 12-28 09:30);
  the handoff at 00:29 ET tonight; `HIST_SYMBOLS` on a real run (still unset); the running run's boot log.

### 2026-12-23 — scheduled run 41
- Checked: 97 tests and smoke green before changes (no commits or issues from Edwin since run 40). Tuesday night, feed in the overnight phase:
  loop in progress on `eef5223` (run 51225552765, the 5.5-hour handoff dispatched 21:11 ET, cycle 142, index.json 0.4 min old at 00:10 ET;
  fast 77/77 with 0 fails, sweep 5025/5025 in 45 s, 0 429s, push 4.3 s, 0 slow of 315; `fail` is the tier-B dozen `cb:*:http 403`). Schedule
  tick 2.7 h ago, success; last loops cancelled ×3 (handoffs). **Run 40's open item is closed:** the 12-21 pair went `official: true` at
  Tuesday 09:30 (`settledAt` 1797949808675, `close` 731.48, `src: daily`, the 15:58 BUY C stays a miss, −0.033%; the 15:50 BALANCED unjudged)
  and the afternoon sweep left them alone. Tonight's session: close-read.json 2026-12-22 15:58 BUY A +60 ($21.89B core / $86.68B market, SPY
  728.77 → 728.57 at 16:03, −0.028% = flat → `hit: false`, provisional — the first A-grade read; the 15:50 call BUY B +42, 727.90 → 728.57,
  `hit: true`). close-reads.json 56 reads, record 10/16 (C 4/10, B 4/4, D 2/2 — the 12-22 B counted). breadth `day: 2026-12-22` (1282 up /
  1425 down, 41.5% above the 50-day). anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77, oldest SPX 6.25 d (the weekly refresh
  is Wednesday ~17:50 ET — inside the 7-day line tonight, and Thursday night's check expects it refreshed). macro (EFFR 4.14% on 12-21, yields
  4/4, BLS November, cpi 2026-11) ok. scan 337 rows, `at` 11-19 (frozen); chainAt 33.3 d old — the Cboe block's thirty-fourth day, no decision
  on the Backlog proposal. `node scripts/health.mjs` all green, exit 0, matched the by-hand numbers. Simulated its closing-read line with
  tonight's files at Wed 12:30, Thu 00:10, Fri 00:10 and Sat 00:10 ET: it expects the 12-23 read at Wednesday noon and 12-24's on the three
  nights after (12-25 skipped as a holiday) — correct. (Note: 12-24 is a Thursday, 12-25 a Friday; run 40's entry called the half day
  "Wednesday".) Rendered app.html headlessly against a shallow clone of tonight's data branch served as `data/` with the CDN unreachable: all
  tabs, no page errors, `__knErrors` empty, 0 CDN requests, every panel grepped for NaN / undefined / null / [object Object] / Infinity —
  clean; Data status "overnight · wrote 1m ago · push 4.7s", Closing read "2026-12-22 · 15:58 BUY A ✗ (provisional) · 8h 13m ago".
- **Found 1 bug (app, cosmetic + a stray alert).** The Calendar tab listed Dec 24 twice ("Christmas Eve — 1:00 PM close" and "Christmas Eve —
  markets close 1:00 PM") and Dec 25 twice — `autoEvents()` pushed the built-in `MACRO_CAL` rows and then every `HOLIDAY_NAMES` row with no
  dedupe (Thanksgiving had the same pair on 11-26), so the events rail and Ava's calendar context carried both; and the static copy had no
  `holiday` flag, so `checkEventAlerts()` would ring "Christmas — markets closed at the open ET" from 09:00 on a day the market is shut.
- Changed: the `HOLIDAY_NAMES` row now replaces a built-in or feed row on its date that says the market closes (`/markets? clos(e|ed)|1:00 PM
  close/`); a half day keeps `time: "13:00"` and no `holiday` flag, so the 30-minute heads-up before the 1 PM close still fires; a full closure
  is flagged and silent. New test/calendar-holidays.test.mjs (every HOLIDAY_NAMES date has one closure row with its wording; Christmas Eve
  13:00 / unflagged / impact 1, Christmas flagged / impact 2; a feed release announcing the same closure is the duplicate too, an ordinary
  release on the half day stays; fails on v79). App v80 (KN_VERSION, sw.js CACHE, index.html). README count 98. Commit b3e894a.
- State: 98 tests green, smoke clean; scripts/*.mjs unchanged so the loop was left running; preview artifact updated (version 51, the live
  page was the v79 app.html inside the publisher's wrapper; capabilities carried forward; the 94 bundled snapshot files left in place). Nothing
  taken from the Backlog (the Cboe headers, the ex-dividend quote convention and the Lab names still need Edwin, FRED needs a key, the sector
  map is a feed night).
- Not verified: github.io (unreachable from here); the 12-22 reads' official settle at Wednesday 09:30 (expect `src: daily` against
  closes.json's close); the half day on live data — Thursday night (Friday 00:10) check close-read.json carries a 12-24 12:58 read judged from
  13:03, the record counted the 12:50 call, and hist/index.json refreshed Wednesday; the 12:30 "Event in 30 min" alert before the 1 PM close
  on a live browser; `HIST_SYMBOLS` on a real run (still unset); the running run's boot log.

### 2026-12-22 — scheduled run 40
- Checked: 96 tests and smoke green before changes (no commits or issues from Edwin since run 39). Monday night, feed in the overnight phase:
  loop in progress on `9292f87` (run 50973543791, the 5.5-hour handoff dispatched 23:37 ET, cycle 25, index.json 1.0 min old at 00:10 ET;
  fast 77/77 with 0 fails, sweep 5030/5030 in 69 s, 0 429s, push 3.5 s; `fail` is the tier-B dozen `cb:*:http 403`). Schedule tick 3.7 h ago,
  success; last loops cancelled ×3 (handoffs). **Run 37's open item is closed:** the 12-18 pair went `official: true` at Monday 09:30
  (`settledAt` 1797863403199, `close` 727.39, `src: daily`, both `hit: true`, the 727.33 verdict kept as `provisional`) and the afternoon sweep
  left them alone. Tonight's session: close-read.json 2026-12-21 15:58 BUY C +20 ($22.59B core / $102.71B market, SPY 731.72 → 731.53 at
  16:03, −0.026% = flat → `hit: false`, provisional; the 15:50 read D −2 BALANCED, `hit: null`) — the official settle is Tuesday's 09:30.
  close-reads.json 54 reads, record 9/15 (C 4/10, B 3/3, D 2/2; official reads only, unchanged). breadth `day: 2026-12-21` (1635 up / 1084
  down, 41.5% above the 50-day). anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77, oldest SPX 5.25 d (bars through 12-16; the
  weekly refresh is Wednesday's, inside the 7-day line). macro (EFFR 4.14% on 12-18, yields 4/4, BLS November, cpi 2026-11) ok. scan 337
  rows, `at` 11-19 (frozen); chainAt 32.3 d old — the Cboe block's thirty-third day, no decision on the Backlog proposal. `node scripts/health.mjs`
  all green on its first trading-day night, exit 0, its numbers matched the by-hand ones. Rendered app.html headlessly against a shallow
  clone of tonight's data branch served as `data/` with the CDN unreachable: all 22 tabs, no page errors, `__knErrors` empty, 0 CDN requests,
  every panel grepped for NaN / undefined / null / [object Object] / Infinity — clean; Data status "overnight · wrote 1m ago · push 3.4s",
  Closing read "2026-12-21 · 15:58 BUY C ✗ (provisional) · 8h 14m ago". Wednesday 12-24 is a 13:00 half day: market-clock.mjs, snapshot.mjs,
  close-read.mjs and the app all key on `sessionCloseMin` (reads at 12:50/12:58, verdict from 13:03, "closes 1:00 PM" badge) — ready.
- Found 0 bugs. Improvement (the night's one, seen while checking): health.mjs's closing-read check called the previous session's read RED
  any time before 15:50 on a trading day (test 3 asserted it), so by hand mid-session the line was always red; and the check, written after
  the 11-27 half day, had never been tested on one. Now **the read expected before the session's first read lands (15:50, 12:50 on a half
  day) is the previous trading day's** (`prevTradingDay`), the note names that date, and test/health.test.mjs has a 12-24 half-day test
  (12:30 Tuesday's read is fine; 12:55 the 12:50 call unjudged is green and Tuesday's is stale; 13:10 an unjudged 12:58 read is red, a judged
  one green with "miss (provisional)"; 15:30 still the 12:58 read) plus the 14:00 / 15:52 cases on the Friday. health.mjs is not used by
  snapshot.mjs, so the loop was left running. README count 97, step 3 above updated. Commit 61731e3.
- State: 97 tests green, smoke clean; app.html unchanged (v79 stays; no artifact publish). Nothing else taken from the Backlog (the Cboe
  headers, the ex-dividend quote convention and the Lab names still need Edwin, FRED needs a key, the sector map is a feed night).
- Not verified: github.io (unreachable from here); the 12-21 reads' official settle at Tuesday 09:30 (should match 12-18's shape: `official:
  true`, `src: daily`, closes.json's close); the running run's boot log; `HIST_SYMBOLS` on a real run (still unset); the half day itself on
  live data — check Wednesday night (Thursday 00:10) that close-read.json carries a 12:58 read judged from 13:03 and the record counted it.

### 2026-12-21 — scheduled run 39
- Checked: 95 tests and smoke green before changes (no commits or issues from Edwin since run 38). Sunday night, feed in the overnight phase:
  loop in progress on `0d51f8b` (run 50707189606, the 5.5-hour handoff dispatched 20:23 ET Sunday, cycle 181, index.json 0.7 min old at 00:10 ET;
  fast 77/77 with 0 fails, sweep 5032/5032 in 39 s, 0 429s, macro hourly ok, push 4.3 s; `fail` is the tier-B dozen `cb:*:http 403`). The
  schedule fired Sunday 13:31, 17:30 and 21:15 ET (success) — no false restart. close-read.json is still Friday 12-18's 15:58 final (BUY B +52,
  $40.67B core / $147.68B market, SPY 726.61 → 727.33 at 16:03, `hit: true`, provisional — the official-close settle is this morning's 09:30,
  run 37's check item stays open for tonight). close-reads.json 52 reads, record 9/15 (C 4/10, B 3/3, D 2/2); the 12-17 pair unchanged since run
  37's repair (`close` 719.14, `src: daily`, `resettled: 6`). breadth `day: 2026-12-18` (1828 up / 890 down, 39.6% above the 50-day).
  anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77, oldest 4.25 days (bars through 12-16; the weekly refresh is Wednesday's).
  macro (EFFR 4.14% on 12-17, yields 4/4, BLS November unchanged, cpi 2026-11; next rows GDP/PCE 12-23, the 12-24 half day, 12-25 closed) ok.
  scan 337 rows, `at` 11-19 (frozen); chainAt 31.3 d old — the Cboe outage's thirty-second calendar day, no decision on the Backlog proposal yet.
  `node scripts/health.mjs` (run 38's script, its first real night) agreed with the by-hand numbers line for line, exit 0. Rendered app.html
  headlessly against a shallow clone of tonight's data branch served as `data/` with the CDN unreachable: all 22 tabs, no page errors,
  `__knErrors` empty, 0 CDN requests, every panel grepped for NaN / undefined / null / [object Object] / Infinity — clean; the Data status card
  reads "overnight · wrote 1m ago · push 4.1s", Closing read "2026-12-18 · 15:58 BUY B ✓ (provisional) · Fri 3:58 PM".
- Found 0 bugs. Improvement (the night's one, seen while checking): step 3's feed-workflow check (`gh run list --workflow=data.yml`) was the
  one line health.mjs still left to the hand. **`assessRuns()`** in scripts/health.mjs reads the workflow's last eight runs (`gh run list
  --json databaseId,status,conclusion,event,createdAt`; `NO_RUNS=1` skips it, an unavailable `gh` is a note, not a failure) and adds two lines:
  `runs` — one `workflow_dispatch` loop in progress or queued (none is RED "NO LOOP RUNNING", the 11-30 shape), two or more `failure`s among
  the last three completed loops is RED (failing in a loop; handoffs end `cancelled` or `success` and are fine), a second live loop and an
  index.json that names a run other than the live one are notes (a handoff caught mid-flight) — and `watchdog`, the last `schedule` tick's
  conclusion. Tonight's lines: "runs 50707189606 in_progress (dispatched 3.8 h ago) · last loops cancelled, success, cancelled" and "watchdog
  last tick 2.9 h ago · success", both green. New test in test/health.test.mjs built from tonight's real list (green; the lost runner; two
  crashes in a row; the mid-handoff pair; a failed tick; no `gh`). Step 3 above and README updated; README count 96. Commit 321853f.
- State: 96 tests green, smoke clean; app.html unchanged (v79 stays; no artifact publish); health.mjs is not used by snapshot.mjs, so the loop
  was left running. Nothing else taken from the Backlog (the Cboe headers, the ex-dividend quote convention and the Lab names still need Edwin,
  FRED needs a key, the sector map is a feed night).
- Not verified: github.io (unreachable from here); the daily-source settle on a live 09:30 (this morning: the 12-18 reads should go `official:
  true` against closes.json's 727.39 with `src: "daily"`, and the afternoon sweep must not undo it — check tonight, run 37/38's open item);
  the running run's boot log (not served while in progress); `HIST_SYMBOLS` on a real run (still unset); health.mjs against a trading-day
  data branch (tonight is the first chance — compare its lines with the by-hand numbers once).

### 2026-12-20 — scheduled run 38
- Checked: 92 tests and smoke green before changes (no commits or issues from Edwin since run 37). Saturday night, feed in the closed phase:
  loop in progress on `9ca13ca` (run 50573934434, the 5.5-hour handoff dispatched 22:07 ET Saturday, cycle 11, index.json 9 min old at 00:10 ET on
  the 10-minute cadence; fast 77/77 with 0 fails, sweep 5032/5032 at 22:02 ET, 0 429s, symbols 11450/5032 optionable with 248 new, macro hourly ok,
  push 3.4 s; `fail` is the tier-B dozen `cb:*:http 403`, and the periodic full retry's 89 on the next cycle). The schedule fired Saturday 17:14
  and 20:07 ET (success) — no false restart. close-read.json is Friday 12-18's 15:58 final (BUY B +52, $40.67B core / $147.68B market, SPY
  726.61 → 727.33 at 16:03, `hit: true`, still provisional — the official-close settle is Monday's 09:30, run 37's check item stays open).
  close-reads.json 52 reads, record 9/15 (C 4/10, B 3/3, D 2/2); the 12-17 pair unchanged since run 37's repair (`close` 719.14, `src: daily`,
  `resettled: 6`) — Saturday's boot and sweep did not re-judge them. breadth `day: 2026-12-18` (1828 up / 890 down, 39.6% above the 50-day).
  anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77, oldest 3.25 days (bars through 12-16). macro (EFFR 4.14% on 12-17, yields 4/4
  with 10y 4.979, BLS November unchanged, cpi 2026-11; next rows GDP/PCE 12-23, the 12-24 half day, 12-25 closed) ok. scan 337 rows, `at` 11-19
  (frozen); chainAt 726.8 h old — the Cboe outage's thirty-first calendar day, no decision on the Backlog proposal yet. Rendered app.html
  headlessly against a shallow clone of tonight's data branch served as `data/` with the CDN unreachable: all 22 tabs, no page errors,
  `__knErrors` empty, 0 CDN requests, every panel grepped for NaN / undefined / null / [object Object] / Infinity — clean; the Data status card
  reads "closed · wrote 3m ago · push 3.4s", Closing read "2026-12-18 · 15:58 BUY B ✓ (provisional) · Fri 3:58 PM" (the v79 mark on live data).
- Found 0 bugs. Improvement (the night's one): the step-3 checks were a by-hand script every night, so **scripts/health.mjs** now runs them as one
  command — `node scripts/health.mjs` reads the eight files from the data branch (`DATA_DIR=` for a local copy), prints one line per check
  (index freshness at the loop's own cadence via watchdog.mjs, fast tick, sweep, push, the fail list with the Cboe 403s counted apart, chain age,
  the last session's closing read — the right session, flow totals in billions, resolved once 16:03 has passed unless BALANCED — the record,
  anomalies with a dominating-symbol test, hist coverage and age under 7 days, macro sources and the CPI period, breadth's day, scan coverage of
  every core and tier-B name) and exits 1 on a RED line. `assessHealth()` is pure; test/health.test.mjs has three tests built from tonight's
  real values (clean night; stale loop, trillion-dollar flow, unresolved read, stale hist, dominated anomalies, missing file; the in-session
  cadence). Seen while writing it: scan.json's 337 rows are 77 core + 150 tier B + 110 names carried from earlier tier-B lists (the rows
  outlive the list they were picked under) — not a bug, the check counts coverage rather than an exact total; the earlier entries' "337 rows
  (77 core + 150 tier B)" was loose. Step 3 above now points at the script; README count 95. Commit d32b9e4.
- State: 95 tests green, smoke clean; app.html unchanged (v79 stays; no artifact publish); health.mjs is not used by snapshot.mjs, so the loop
  was left running. Nothing else taken from the Backlog (the Cboe headers, the ex-dividend quote convention and the Lab names still need Edwin,
  FRED needs a key, the sector map is a feed night).
- Not verified: github.io (unreachable from here); the daily-source settle on a live 09:30 (Monday: the 12-18 reads should go `official: true`
  against closes.json's 727.39 with `src: "daily"`, and Monday's sweep after the close must not undo it — check Monday night); the running
  run's boot log (not served while in progress); `HIST_SYMBOLS` on a real run (still unset); health.mjs against a trading-day data branch
  (only the test's fixtures cover the in-session shape so far — Monday night's run should compare its lines with the by-hand numbers once).

### 2026-12-19 — scheduled run 37
- Checked: 89 tests and smoke green before changes (no commits or issues from Edwin since run 36). Feed loop in progress on `85c0ad5` (run
  50440767852, the 5.5-hour handoff dispatched 23:00 ET Friday, cycle 6, closed phase, index.json 7 min old at 00:10 ET on the 10-minute
  cadence; fast 77/77 with 0 fails, sweep 5031/5031, 0 429s, macro hourly ok, push 3.7 s; `fail` is the periodic full retry — all 77 core
  chains `c:*:http 403` plus the tier-B dozen). The schedule fired Friday 15:35 and 19:36 ET (success) — no false restart. Friday was a
  session (quad witching): close-read.json is the 15:58 final (v2, BUY B +52, +$4.42B net on $40.67B core, +$9.82B on $147.68B market over 7
  sweeps, SPY 726.61 → 727.33 at 16:03, +0.099%, `hit: true`; the 15:50 call BUY C, also a hit; gamma stale as expected). close-reads.json 52
  reads, record 9/15 (C 4/10, B 3/3, D 2/2). close-sweeps.json billions. breadth `day: 2026-12-18` (1828 up / 890 down, 39.6% above the 50-day,
  43.8% above the 20-day). anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77, refreshed 2.25 days ago, bars through 12-16. macro
  (EFFR 4.14% on 12-17, yields 4/4, BLS ok; next rows GDP/PCE 12-23, the 12-24 half day, 12-25 closed) ok. scan 337 rows, `at` 11-19 (frozen);
  chainAt 702.8 h old — the Cboe outage's thirtieth calendar day, no decision on the Backlog proposal yet.
- **Found 1 bug (feed, data-corrupting).** Run 36's check item: the 12-17 reads did settle `official: true` at 09:30 Friday — against **716.80**,
  not Robinhood's 719.14. Friday 12-18 was SPY's quarterly ex-dividend date (Robinhood fundamentals, read-only: `ex_dividend_date 2026-12-18`),
  and Yahoo's `chartPreviousClose` on an ex-date is the dividend-adjusted baseline (716.803 = 719.14 less the distribution; closes.json's daily
  series carried the raw 719.14, Robinhood's 12-17 bar 719.14). So the tape showed SPY +1.37% all Friday for a +1.04% day, the 12-18 reads
  recorded `spy.prev` 716.803, and the settle re-judged both 12-17 reads against 716.80: the 15:58 BUY C (717.96 → 719.14, a hit) was flipped to
  a **miss** (`resettled: 3`). The record was not touched (the 12-17 call was BALANCED, `hit: null`), but the final read's verdict and the card
  were wrong, and every future ex-date (March, June, September, December for SPY; the stocks on their own dates) would do the same.
- Changed, two commits, both feed: **9f5dfa4** — `prevCloseOf()` in scripts/market.mjs reads Yahoo's `previousClose` before `chartPreviousClose`
  (the live quote, the market sweep and the API's bars session); new test/prev-close.test.mjs. The run on it still read 716.803 after hours
  (both fields adjusted, or `previousClose` absent when closed), so **6b5fe6b** — `officialCloseFor()` in close-read.mjs: the settle uses
  closes.json's raw daily close while its last SPY bar is the session being judged (`outcome.src: "daily"`), the quote's prev only as the
  fallback (`"quote"`); a quote that disagrees with a daily-settled verdict by ≥ 0.1% (a dividend, not the auction's cents) leaves it alone,
  a cents move still corrects it; `settleAgainstOfficialClose()` keys its once-per-figure memory on the chosen close. Test built from the real
  12-17 pair in test/close-read.test.mjs. README count 92. Feed run cancelled and redispatched twice (50447806610 on 9f5dfa4 re-flipped the
  first repair — its per-run settle memory saw 716.803 again — then 50448416929 on 6b5fe6b, 00:21 ET, 5.5 h).
- Data repaired on the `data` branch (commit 35206a2, between the cancel and the redispatch): the 12-17 reads re-settled with
  `settleCloseReads(hist, 719.14, "2026-12-17", now, "daily")` — 15:58 BUY C `close` 719.14, +0.164%, `hit: true`, `src: daily`, `resettled: 6`
  (the counter kept counting through the two flips; the card will say "corrected 6 times"); the 15:50 BALANCED stays unjudged; the 12-18 reads'
  `spy.prev` set to 719.14. Verified live: the new run's boot wrote index.json and left close-reads.json alone (the 716.803 quote no longer
  re-judges them). Record unchanged, 9/15.
- State: 92 tests green, smoke clean; app.html unchanged (v79 stays; no artifact publish). No backlog item taken.
- Not verified: github.io (unreachable from here); the daily-source settle on a live 09:30 (Monday: the 12-18 reads should settle against
  closes.json's 727.39 — the 16:03 print was 727.33 — with `src: "daily"`, and Monday's sweep after the close must not undo it); whether
  Yahoo's `previousClose` is raw during regular hours on an ex-date (the tape's day change may still be the adjusted figure that day — a
  cosmetic question now that the settle no longer depends on it); the app's Robinhood quote path reads `adjusted_previous_close` first
  (app.html ~1042), so the broker tape has the same ex-date convention — added to the Backlog as a question for Edwin, not changed.

### 2026-12-18 — scheduled run 36
- Checked: 88 tests and smoke green before changes (no commits or issues from Edwin since run 35; the workspace clone had a detached HEAD at
  77a63cb with local `main` stale at 3ecdf58 — `main` was moved to HEAD before the push). Feed loop in progress on `77a63cb` (run 50195491833,
  the 5.5-hour handoff dispatched 19:47 ET Thursday, cycle 208, overnight phase, index.json 1.3 min old at 00:10 ET; fast 77/77 with 0 fails,
  sweep 5032/5032, 0 429s, symbols 11447/5032 optionable with 253 new, macro hourly ok, push 5.8 s; `fail` is the tier-B dozen `cb:*:http 403`
  only). The data.yml schedule fired Thursday 16:17 and 20:30 ET (success, 12–14 s) — no false restart; Thursday's 14:20 ET run (50136900091)
  covered the close and was cancelled at the 19:47 handoff as designed. Thursday was a session: close-read.json is the 15:58 final (v2, BUY C +21,
  −$236M net on $37.78B core, −$3.95B on $132.58B market over 7 sweeps, SPY 717.96 → 719.05 at 16:03, +0.152%, `hit: true`; the 15:50 call was
  BALANCED D −14, not judged; gamma stale as expected). Robinhood's official 12-17 close (read-only): 719.14 — 9 cents above the 16:03 print, so
  Friday's 09:30 settle should move it (and SPY's +3.3% day is real: 696.15 → 719.14). close-reads.json 50 reads, record 8/14 (C 3/9, B 3/3,
  D 2/2 — the record keys on the 15:50 calls, both of this week's were BALANCED). close-sweeps.json 16 sweeps, newest 15:57 ET, billions.
  **Run 35's checks verified live:** both 12-16 reads `official: true`, `close` 696.15 = the 12-17 reads' `spy.prev` = Robinhood's daily bar,
  `provisional` 696.10 kept, `resettled: 3`, and closeReadSettledNote() on those outcomes reads "Official close 696.15 (corrected 3 times after
  the 9:30 settle); the 4:03 PM print was 696.10 (−0.268%)" — the v78 note on live data. breadth `day: 2026-12-17` (2261 up / 456 down, 35.4%
  above the 50-day, 36.2% above the 20-day). anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77, oldest 1.25 days (bars through
  12-16). macro (EFFR 4.14% on 12-16, fed funds 4.00–4.25% inferred; yields 4/4 with 10y 4.971 vs prev 4.895, 30y 5.364; BLS November
  unchanged; next rows quad witching 12-18, GDP/PCE 12-23, the 12-24 half day — both the feed's market clock and the app carry 12-24 at 13:00
  and 12-25 closed) ok. scan 337 rows (77 core + 150 tier B), `at` 11-19 (frozen); chainAt 678.8 h old — the Cboe outage's twenty-ninth calendar
  day, no decision on the Backlog proposal yet. Rendered app.html headlessly against a shallow clone of tonight's data branch served as `data/`
  with the CDN unreachable: all 22 tabs, no page errors, `__knErrors` empty, 0 CDN requests, every panel grepped for NaN / undefined / null /
  [object Object] / Infinity — clean; the Data status card reads "overnight · wrote 1m ago · push 4.8s", the closing-read card "BUY-SIDE · GRADE C ·
  Resolved: SPY 717.96 → 719.05 (+0.152%) … right call. Provisional — judged on the 4:03 PM price".
- Found 0 bugs. Improvement (seen while checking): the Data status row said "15:58 BUY C ✓" for a verdict the official close has not settled
  yet — the same mark it shows once settled, though the feed can flip it at 09:30 (and corrects it again when Yahoo's previous close moves).
- Changed: `closeReadVerdictMark()` in app.html — "✓ (provisional)" / "✗ (provisional)" until `outcome.official`, the plain mark after, nothing
  for a balanced or unjudged read; the Data status row uses it. New test in test/close-read.test.mjs (fails on v78); README test count 89.
  App v79 (KN_VERSION, sw.js CACHE, index.html). Commit 271be8a.
- State: 89 tests green, smoke clean; scripts/*.mjs unchanged so the loop was left running; preview artifact republished (version 50 — the live
  page was byte-identical to the repo's v78 app.html inside the publisher's 546-byte wrapper; the publisher refused the first two attempts as
  "unviewed", the third went through; the 94 bundled snapshot files left in place). No backlog item taken (the Cboe headers and the Lab names
  still need Edwin, FRED needs a key, the sector map is a feed night).
- Not verified: github.io (unreachable from here); the "(provisional)" mark clearing on a live settle (check Friday night: the 12-17 reads
  `official: true` with `close` 719.14, the status row showing the plain mark, and Friday's own quad-witching read — the closing auction's print
  lands late on an expiration Friday, 11-20); the running run's boot log (not served while in progress); `HIST_SYMBOLS` on a real run (the
  Actions variables endpoint is not reachable through this proxy).

### 2026-12-17 — scheduled run 35
- Checked: 88 tests and smoke green before changes (no commits or issues from Edwin since run 34). Feed loop in progress on `8309ca5` (run
  49964061690, the 5.5-hour handoff dispatched 22:01 ET Wednesday, cycle 100, overnight phase, index.json 0.9 min old at 00:10 ET; fast 77/77
  with 0 fails, sweep 5035/5035, 0 429s, symbols 11456/5035 optionable with 256 new, macro hourly ok, push 3.5 s; tonight's `fail` is all 77
  core chains `c:*:http 403` plus the tier-B dozen — the periodic full retry, as on 12-12). The hourly watchdog cron fired three times Wednesday
  (08:31, 17:13, 21:32 ET; success each) — no false restart. Wednesday was a session and the handoffs stayed clear of the close: close-read.json
  is the 15:58 final (v2, BUY C +24, +$3.23B net on $31.54B core, −$5.06B on $94.51B market over 6 sweeps, SPY 697.97 → 696.10 at 16:03,
  −0.268%, a miss; the 15:50 call was BALANCED D −10, not judged; gamma stale as expected). close-reads.json 48 reads, record 8/14 (C 3/9,
  B 3/3, D 2/2). close-sweeps.json 16 sweeps, newest 15:58 ET, billions. **Run 34's fix verified live:** both 12-15 reads settled `official:
  true` at 09:30 Wednesday with `close` 688.57 — equal to the 12-16 reads' `spy.prev` and to Robinhood's daily bar (read-only) — `provisional`
  688.69 kept, verdicts unchanged (both hits), `resettled: 3` (Yahoo's previous close moved three times through the session before it stopped;
  the 09:30 figure was off again, as the fix assumed); the 12-14 pair was re-judged once too (697.33 → 697.43, Robinhood's close) on the boot
  cycle after the fix, so the five stale settles are down to four (12-08 … 12-11, kept as is). breadth `day: 2026-12-16` (1550 up / 1139 down,
  27.7% above the 50-day, 25% above the 20-day). anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77, oldest 0.25 days — the weekly
  refresh ran Wednesday ~17:50 ET (last night's unverified item). macro (EFFR 4.14% on 12-15, fed funds 4.00–4.25% inferred; yields 4/4 with
  10y 4.895 vs prev 4.839, 30y 5.298; BLS November unchanged; next rows import/export prices + claims 12-17, quad witching 12-18, GDP/PCE
  12-23, the 12-24 half day) ok. scan 337 rows (77 core + 150 tier B), `at` 11-19 (frozen); chainAt 654.8 h old — the Cboe outage's
  twenty-eighth calendar day, no decision on the Backlog proposal yet. Rendered app.html headlessly against a shallow clone of tonight's data
  branch served as `data/` with the CDN unreachable: all 22 tabs, no page errors, `__knErrors` empty, 0 CDN requests, every panel grepped for
  NaN / undefined / null / [object Object] / Infinity — clean; the tape's overnight prints pair with Wednesday's regular close (SPY 699.58
  +3.43 ovn against 696.15), the Data status card reads "overnight · wrote 1m ago · push 3.9s", Closing read "2026-12-16 · 15:58 BUY C ✗".
- Found 0 bugs. Improvement (seen while checking): the closing-read card's Resolved line printed the feed's raw numbers ("SPY 697.97 → 696.1")
  and the settled note said only "Official close" when the figure had been corrected after the 9:30 settle (the 12-15 pair, three times).
- Changed: the Resolved line formats both prices with `fmt(x, 2)` ("696.10"; "—" for a missing print instead of "undefined");
  `closeReadSettledNote()` prints two decimals and, when `outcome.resettled` is set, "(corrected once / 3 times after the 9:30 settle)" after
  the official close. The settled-note test in test/close-read.test.mjs covers the three cases (fails on v77). App v78 (KN_VERSION, sw.js CACHE,
  index.html). Commit 5b0ea0f.
- State: 88 tests green (the assertions live in the existing settled-note test; README count unchanged), smoke clean; scripts/*.mjs unchanged
  so the loop was left running; preview artifact republished (version 49 — the live page was byte-identical to the repo's v77 app.html inside
  the publisher's wrapper; the publisher refused the first two attempts as "unviewed", the third went through; the 94 bundled snapshot files left
  in place). No backlog item taken (the Cboe headers and the Lab names still need Edwin, FRED needs a key, the sector map is a feed night).
- Not verified: github.io (unreachable from here); the new note on a live settle (Wednesday's 696.10 settles on Thursday's premarket quote —
  check Thursday night: both 12-16 reads `official: true`, `close` equal to the 12-17 reads' `spy.prev`, the card reading "Official close
  NNN.NN (corrected …)" if the 09:30 figure moved); the running run's boot log (not served while in progress); `HIST_SYMBOLS` on a real run
  (still unset); Robinhood's official 12-16 close (its daily bar was still interpolated at 00:10 ET).

### 2026-12-16 — scheduled run 34
- Checked: 87 tests and smoke green before changes (no commits or issues from Edwin since run 33). Feed loop in progress on `2469ad6` (run
  49706345261, the 5.5-hour handoff dispatched 22:00 ET Tuesday, cycle 99, overnight phase, index.json 0.8 min old at 00:10 ET; fast 77/77
  with 0 fails and **no `b:ROKU`** — run 33's universe fix verified live; sweep 5050/5050, 0 429s, symbols 11462/5050 optionable with 243 new,
  macro hourly ok, push 4.6 s). The hourly watchdog cron fired Tuesday 20:23 ET (success, 13 s) — no false restart. Tuesday was a session and the
  handoffs stayed clear of the close: close-read.json is the 15:58 final (v2, **SELL A −100**, −$10.25B net on $30.27B core, −$38.61B on
  $110.65B market over 7 sweeps, SPY 689.54 → 688.69 at 16:03, −0.123%, `hit: true`; the 15:50 call was SELL B −41, also a hit; gamma stale as
  expected). close-reads.json 46 reads, record 8/14 (C 3/9, B 3/3, D 2/2). close-sweeps.json 16 sweeps, newest 15:56 ET, billions. **Run 33's
  check:** the 12-14 pair settled `official: true` at 09:30:17 Tuesday with verdicts unchanged and `provisional` 697.37 recorded — but against
  697.33, not 697.43 (see Found). breadth `day: 2026-12-15` (638 up / 2057 down, 25.9% above the 50-day, 21.2% above the 20-day). anomalies.json
  2026-11-19 (frozen, 40 items, XLP 3). hist 77/77, oldest 6.26 days (the weekly refresh fires today once a name passes 7 days). macro (EFFR
  4.14% on 12-14, fed funds 4.00–4.25% inferred; yields 4/4 with 10y 4.839 vs prev 4.859, 30y 5.243; BLS November unchanged; next rows
  import/export prices 12-17, quad witching 12-18, GDP/PCE 12-23) ok. scan 337 rows (77 core + 150 tier B), `at` 11-19 (frozen); chainAt 630.8 h
  old; `fail` is the tier-B dozen `cb:*:http 403` only — the Cboe outage's twenty-seventh calendar day, no decision on the Backlog proposal yet.
- Found 1 (feed): **the premarket settle judged every day against the wrong close.** The settle runs once, on the first SPY quote whose chart
  is on the new session (09:30:0x ET), and Yahoo's `chartPreviousClose` at that moment is not the official close: five sessions in a row the
  settled figure differed from the next afternoon's `spy.prev` (12-08 724.37 vs 724.36, 12-09 724.69 vs 724.75, 12-10 703.72 vs 703.50, 12-11
  705.36 vs 705.29, 12-14 697.33 vs 697.43), and Robinhood's daily bars (`get_equity_historicals`, read-only) agree with the afternoon figure
  every time. No verdict flipped on the five days (re-judged by hand against Robinhood's closes), so the record 8/14 stands; a 15:50 print
  within ~20 cents of the close would have been judged on the wrong number.
- Fixed: `settleCloseReads()` in scripts/close-read.mjs no longer skips an `official` read — it skips one whose recorded close is within a cent
  of `prevClose`, and judges the rest again; `provisional` is kept as the 16:03 verdict through every correction, `resettled` counts them,
  `resolvedAt` is kept, the record is rebuilt. `settleAgainstOfficialClose()` in scripts/snapshot.mjs remembers the previous close it settled
  per chart session (`CR.settled[session] = prev`) instead of `true`, so a moved `prev` runs the pass again and an unchanged one costs nothing.
  New test in test/close-read.test.mjs (the 09:30 pass, a sub-cent no-op, the afternoon correction turning a flat BUY miss into a hit,
  provisional unchanged, `resettled` 1 then 2, the no-provisional case; fails on `2469ad6`). README test count 88. Commit ca36764. An offline
  `--once` cycle on fake-net ran clean. Run 49706345261 cancelled, 49724923403 is the loop now on ca36764 (330 minutes; cycle 1 fast 77/77).
  The five already-settled days keep their cent-off closes on the data branch (the pass only revisits the session before the chart's); the
  12-15 pair is the first to be corrected, on Wednesday afternoon's quote.
- State: 88 tests green, smoke clean; app.html unchanged (v77 stays, no artifact republish). Nothing taken from the Backlog (the fix was the
  night's one change).
- Not verified: github.io (unreachable from here); the correction on a live session (check Wednesday night: both 12-15 reads `official: true`,
  `close` equal to the 12-16 reads' `spy.prev`, `resettled: 1` if the 09:30 figure was off again, `provisional` still 688.69); the new run's boot log (not served while in progress); `HIST_SYMBOLS` on a real run (still unset); the weekly hist refresh (Wednesday).

### 2026-12-15 — scheduled run 33
- Checked: 85 tests and smoke green before changes (no commits or issues from Edwin since run 32). Feed loop in progress on `65d32b5` (run
  49432134719, the 5.5-hour handoff dispatched 19:46 ET Monday, cycle 213, overnight phase, index.json 1.5 min old at 00:10 ET; fast 77/77 with
  0 fails, sweep 5038/5038, 0 429s, symbols 11447/5038 optionable with 224 new, macro hourly ok, push 3.3 s). The hourly watchdog cron fired
  Monday 02:59 ET (success) — no false restart. Monday was a session and the handoffs stayed clear of the close (03:26 / 08:53 / 14:19 / 19:46 ET):
  close-read.json is the 15:58 final (v2, **SELL A −93**, −$6.77B net on $29.16B core, −$25.25B on $97.59B market over 6 sweeps, SPY 698.80 →
  697.37 at 16:03, −0.205%, `hit: true`; the 15:50 call was SELL C −28, also a hit; gamma stale as expected). close-reads.json 44 reads, record
  7/13 (C 3/9, B 2/2, D 2/2 — the 12-14 pair is provisional until Tuesday's premarket settle). **Run 31's handoff work verified on a live
  session:** close-sweeps.json exists on the data branch (16 sweeps, newest 15:56:01 ET, `up`/`dn` in the billions) and both 12-14 reads
  carry a market factor; Friday's 12-11 pair settled `official: true` on Monday's premarket quote with verdicts unchanged (balanced, no verdict
  by design, no `rebuilt`); 12-10's repaired call still `notJudged`. breadth `day: 2026-12-14` (869 up / 1830 down, 31.1% above the 50-day).
  anomalies.json 2026-11-19 (frozen, 40 items, XLP 3). hist 77/77, oldest 5.26 days (Wednesday's weekly refresh is due). macro (EFFR 4.14% on
  12-11, fed funds 4.00–4.25% inferred; yields 4/4 with 10y 4.859 vs prev 4.883, 30y 5.242; BLS November unchanged; next rows PPI 12-15, quad
  witching 12-18, GDP/PCE 12-23) ok. scan 337 rows (77 core + 150 tier B), `at` 11-19 (frozen); chainAt 606.8 h old; `fail` `b:ROKU` + the
  tier-B dozen `cb:*:http 403` — the Cboe outage's twenty-sixth calendar day, no decision on the Backlog proposal yet. Robinhood's official
  SPY close for 12-14 is 697.43 (the feed's 16:03 print was 697.37 — the settle will carry the difference as `provisional`, as designed).
- Found 1 (app + feed): **two names in the app's built-in universe no longer trade.** Checked all 199 equity names against Robinhood's quotes:
  ROKU (last bar 2026-11-07, `ROKU-bars.json` frozen since 11-13, the `b:ROKU` miss in every cycle for a month) and SQ (Block has traded as
  XYZ since January 2025; the feed already aliased SQ → XYZ for Yahoo, the app still listed SQ, which Robinhood has no quote for). ORCL was in
  the universe twice (two "Oracle" rows in search). The feed builds its bar list from the universe, so a retired name costs a failed request a
  cycle.
- Fixed: ROKU dropped from `UNIVERSE` and from the feed's default `BAR_SYMBOLS` (and the duplicate ISRG there); Block listed as XYZ with the
  halal exclusion renamed to match; the duplicate ORCL row removed. New test/universe.test.mjs: no retired ticker (a short dated list), no
  duplicates in the universe or the bar list, every halal exclusion names a universe symbol (fails on `65d32b5`). README test count 87.
  Commit 2469ad6. Run 49432134719 cancelled, 49469461615 is the loop now on 2469ad6 (330 minutes; its boot cycle shows fast 77/77 and no
  `b:ROKU`). app.html v77, sw.js cache `kingnode-v77`, index.html "v77"; preview artifact republished (version 48).
- State: 87 tests green, smoke clean. Nothing taken from the Backlog (the Cboe headers and the Lab names still need Edwin, FRED needs a key,
  the sector map is a feed night).
- Not verified: github.io (unreachable from here); the stale `ROKU*.json` and `SQ-*.json` files stay on the data branch (the feed never deletes;
  harmless, typing ROKU in search still loads the frozen chart); the 12-14 pair's premarket settle (check Tuesday night: both `official: true`,
  verdicts unchanged, `provisional` close 697.37 recorded against 697.43); the new run's boot log (not served while in progress);
  `HIST_SYMBOLS` on a real run (still unset).

### 2026-12-14 — scheduled run 32
- Checked: 85 tests and smoke green before changes (no commits or issues from Edwin since run 31). Feed loop in progress on `5e6ec47` (run
  49202269315, the 5.5-hour handoff dispatched 22:00 ET Sunday, cycle 103, overnight phase, index.json 0.6 min old at 00:10 ET; fast 77/77 with
  0 fails, sweep 5051/5051, 0 429s, symbols 11449/5051 optionable with 219 new, macro hourly ok, push 4.3 s; the cancelled runs before it are
  the handoffs). The hourly watchdog cron fired Sunday 12:55 ET (success) — no false restart. Sunday, no session: close-read.json is still
  Friday's 15:58 final (BALANCED D +5, SPY 705.36 at 16:03, no verdict by design), close-reads.json record 6/12 with 12-10's repaired call still
  `notJudged`. breadth `day: 2026-12-11` (1387 up / 1319 down). anomalies.json 2026-11-19 (frozen, 9 A / 31 B, XLP 3). hist 77/77, oldest 4.26
  days (the weekly refresh is due Wednesday). macro (EFFR 4.14% on 12-10, fed funds 4.00–4.25% inferred; yields 4/4 with 10y 4.883 vs prev
  4.929, 30y 5.267; BLS November — payrolls −6K, unemployment 4.0%, CPI y/y 3.73, core 2.93; next rows PPI 12-15, quad witching 12-18, GDP/PCE
  12-23) ok. scan 337 rows (77 core + 150 tier B), `at` 11-19 (frozen); chainAt 582.8 h old; `fail` `b:ROKU` + the tier-B dozen `cb:*:http 403` —
  the Cboe outage's twenty-fifth calendar day, no decision on the Backlog proposal yet. close-sweeps.json is 404 on the data branch, as expected:
  it is written by the second regular-phase sweep after a boot and none has run since fa8eccf shipped Saturday night — Monday ~09:40 ET writes it.
  Read the order of `seed()` against the `CR` boot in scripts/snapshot.mjs: the data branch is cloned (line 53) before `seedSweeps()` reads
  close-sweeps.json (line 302), so a successor on the Actions runner does see the predecessor's file. The loop ends 03:30 ET Monday, so Monday's
  handoffs land around 03:26 / 08:56 / 14:26 / 19:56 ET — none near the close.
- Found: nothing broken. No backlog item taken: the Cboe headers and the Lab history names need Edwin, the FRED features need a key, and the
  sector roll-up was measured instead of built (see the Backlog — the halal map covers too little of the flow list for an app-only version).
- Changed: docs only (this entry and the measurement on the sector proposal).
- State: 85 tests green, smoke clean; app.html unchanged (v76 stays, no artifact republish); no feed code changed, the loop runs on.
- Not verified: github.io (unreachable from here); close-sweeps.json on a real regular-phase sweep (check Monday night: it exists on the data
  branch and carries `sweeps` with billions in `up`/`dn`); the seeded market factor on a live handoff near the close (none due Monday); the
  running run's boot log (not served while in progress); `HIST_SYMBOLS` on a real run (still unset); Friday's provisional 705.36 close settles
  `official` on Monday's premarket quote (check Monday night: both 12-11 reads carry `official: true`, verdicts unchanged — no `rebuilt` on them).

### 2026-12-13 — scheduled run 31
- Checked: 84 tests and smoke green before changes (no commits or issues from Edwin since run 30). Feed loop in progress on `2ebf98a` (run
  49059162879, the 5.5-hour handoff dispatched 21:59 ET Saturday, cycle 12, closed phase, index.json 7.0 min old at 00:10 ET on the ten-minute
  weekend cadence; fast 77/77 with 0 fails, sweep 5051/5051, 0 429s, symbols 11462/5051 optionable with 223 new, macro hourly ok, push 3.6 s).
  The hourly watchdog cron fired Saturday 21:59 ET (success) — no false restart. Saturday, no session: close-read.json is still Friday's 15:58
  final (BALANCED D +5, SPY 705.36 at 16:03, no verdict by design), close-reads.json record 6/12 with 12-10's repaired call still `hit: null` /
  `notJudged` and its rebuilt final a miss — run 30's repair held. breadth `day: 2026-12-11` (1386 up / 1319 down). anomalies.json 2026-11-19
  (frozen, 9 A / 31 B). hist 77/77, oldest 3.26 days (Wednesday's weekly refresh). macro (EFFR 4.14% on 12-10, fed funds 4.00–4.25% inferred;
  yields 4/4 with 10y 4.883 vs prev 4.929, 30y 5.267; BLS November — payrolls −6K, unemployment 4.0%, CPI y/y 3.73, core 2.93; next rows PPI
  12-15, quad witching 12-18, GDP/PCE 12-23) ok. scan 337 rows (77 core + 150 tier B), `at` 11-19 (frozen); chainAt 558.8 h old; `fail` lists
  every core chain `c:*:http 403` plus the tier-B dozen — the Cboe outage's twenty-fourth calendar day, no decision on the Backlog proposal yet.
- Found: nothing broken. Backlog item taken (feed): **the market factor survives a handoff.** `CR.sweeps` (the 5-minute sweep deltas the
  closing read's market factor sums) lived only in the run's memory, so a successor booting inside the 15:50–16:00 window graded the close
  with `market: null` (12-10, both rebuilt reads).
- Changed: each regular-phase sweep now writes the last 16 deltas to `data/close-sweeps.json` (added to `SEED_FILES` for a non-pushing
  server; the Actions runner clones the whole branch anyway); `seedSweeps()` in scripts/close-read.mjs seeds `CR.sweeps` at boot while the
  newest row is under 35 minutes old (garbage, stale and future rows dropped, capped at 16); a successor booting in regular hours also seeds
  `CR.prevQ` from a market.json under 12 minutes old, so its very first sweep yields a delta instead of only a base. And the handoff itself
  stays out of the window: `handoffMoment()` in scripts/market-clock.mjs moves a dispatch that would land in 15:45–16:05 ET (12:45–13:05 on a
  half day; non-trading days untouched) to 15:44, never earlier than a minute from now. New test in test/close-read.test.mjs (seeding,
  staleness, the cap, a graded read with and without the seed, the moved and unmoved handoff moments; fails on `2ebf98a` — the exports do not
  exist). README test count 85. Commit fa8eccf. An offline `--once` cycle against test/fake-net.mjs with a seeded close-sweeps.json logged
  "closing read: 2 sweep delta(s) seeded from the predecessor run" and ran clean. Run 49059162879 cancelled, 49070637910 is the loop now, on
  fa8eccf (330 minutes).
- State: 85 tests green, smoke clean; app.html unchanged (v76 stays, no artifact republish). The Backlog proposal is removed as done.
- Not verified: github.io (unreachable from here); close-sweeps.json on a real regular-phase sweep (Monday's first sweep after 09:35 writes it —
  check it exists on the data branch and carries `sweeps` with billions in `up`/`dn`); the seeded market factor on a live handoff near the close
  (the next such coincidence depends on when the 5.5-hour chain lands, and the moved handoff should now make it rare); the new run's boot log
  (not served while in progress); `HIST_SYMBOLS` on a real run (still unset); Friday's provisional 705.36 close settles `official` on Monday's
  premarket quote.

### 2026-12-12 — scheduled run 30
- Checked: 83 tests and smoke green before changes (no commits or issues from Edwin since run 29). Feed loop in progress on `138aaa4` (run
  48922914324, the 5.5-hour handoff dispatched 22:04 ET Friday, cycle 12, closed phase — Friday night, so the ten-minute cadence; index.json
  2.6 min old at 00:10 ET; fast 77/77 with 0 fails, sweep 5048/5048, 0 429s, symbols 11462/5051 optionable with 224 new, macro hourly ok, push
  3.9 s). The hourly watchdog cron fired Friday 15:59 ET (success) — no false restart. Friday was a session: close-read.json is the 15:58 final
  (v2, BALANCED D +5, +$531M net on $28.90B core, −$4.03B on $108.82B market over 6 sweeps, SPY 705.74 → 705.36 at 16:03, −0.054% — balanced
  and not flat, no verdict by design; the 15:50 call was BALANCED D +7 from 706.57, −0.171%, also no verdict; gamma stale as expected). The
  market factor was present this time (no handoff near the close). breadth `day: 2026-12-11` (1386 up / 1318 down, 69 points). anomalies.json
  2026-11-19 (frozen, 9 A / 31 B, XLP 3). hist 77/77, oldest 2.26 days. macro (**EFFR 4.14% on 12-10 — up from 3.89%, so the feed infers a
  4.00–4.25% target range after Wednesday's FOMC**; yields 4/4 with 10y 4.883 vs prev 4.929, 30y 5.267; BLS November — payrolls −6K,
  unemployment 4.0%, CPI y/y 3.73, core 2.93; next rows PPI 12-15, quad witching 12-18, GDP/PCE 12-23) ok. scan 337 rows (77 core + 150 tier B),
  `at` 11-19 (frozen); chainAt 534.8 h old; tonight's `fail` lists every core chain `c:*:http 403` plus the tier-B dozen because the closed
  phase's sixth cycle re-tried all 77 (the overnight entries only showed the tier-B names) — the Cboe outage's twenty-third calendar day, no
  decision on the Backlog proposal yet.
- Found 1 (feed): **Friday's premarket settle re-judged the 12-10 read run 29 had repaired.** `settleCloseReads()` judges every unsettled read
  of the previous session from the next session's `chartPreviousClose`, with no notion of a read that was never really taken: the rebuilt 15:50
  call (SELL B −56 built at 15:59:21 by the successor) went from `hit: null` / `notJudged` back to `hit: false, official: true` at 03:30 ET
  Friday, and the record back to **6/13** (B 2/3). Thursday's pair otherwise settled fine (703.72, verdicts unchanged).
- Fixed: `resolveCloseRead()` gives a read marked `rebuilt`, or whose outcome already carries `notJudged`, the move and a `notJudged` note but
  no verdict (`hit: null`), so the settle pass and the 16:03 pass both carry a repair forward and `closeReadRecord()` skips it. New test in
  test/close-read.test.mjs replays the settle on the repaired day (fails on `138aaa4`). README test count 84. Commit a518e52. Data repair on the
  `data` branch while no loop was pushing (run 48922914324 cancelled): the 12-10 15:50 call is `hit: null` with `notJudged` again, record
  recomputed with the repo's `closeReadRecord()` → **6/12** (C 2/8, B 2/2, D 2/2); the 15:58 final left as run 29 left it. Redispatched:
  run 48935059780 is the loop now, on a518e52, cycle 0 fast 77/77, and its first push carried the repair intact.
- State: 84 tests green, smoke clean; app.html unchanged (v76 stays, no artifact republish). No backlog item taken — the settle fix was the
  night's work.
- Not verified: github.io (unreachable from here); the fix on a live settle (unit test + the seeded data only — Monday's premarket quote settles
  Friday's pair, which carry no `rebuilt` and should judge as before); the new run's boot log (not served while the run is in progress);
  `HIST_SYMBOLS` on a real run (still unset); Friday's provisional 705.36 close settles `official` on Monday's premarket quote.

### 2026-12-11 — scheduled run 29
- Checked: 82 tests and smoke green before changes (no commits or issues from Edwin since run 28). Feed loop in progress on `aaccd78` (run
  48697983395, the 5.5-hour handoff dispatched 21:25 ET Thursday, cycle 131, overnight phase, index.json 0.8 min old at 00:09 ET; fast 77/77 with
  0 fails, sweep 5053/5053, 0 429s, symbols 11460/5053 optionable with 226 new, macro hourly ok, push 4.2 s). The hourly watchdog cron fired
  Thursday 22:35 ET (success) — no false restart. Thursday (CPI) was a −3% session: SPY 724.75 → 703.72, breadth `day: 2026-12-10` 222 up / 2501
  down, up-dollar 10%. close-read.json is the 15:58 final (v2, SELL B −56, −$5.94B net on $39.57B core, **market factor null**, SPY 703.26 →
  703.72 at 16:03, +0.065% — a miss) — and the 15:50 call on file was byte-for-byte the same read, both with `at` 15:59:21 ET: see Found.
  Wednesday's pair now carries `official: true` (724.69, verdicts unchanged). anomalies.json 2026-11-19 (frozen, 9 A / 31 B, XLP 3). hist 77/77,
  oldest 1.26 days (Wednesday's weekly refresh). macro (EFFR 3.89% on 12-09; yields 4/4 with 10y 4.929 vs prev 4.937, 30y 5.303; BLS November —
  payrolls −6K, unemployment 4.0%; **CPI November landed through the feed**: index 337.196, m/m −0.08, y/y 3.73, core 2.93; next rows PPI 12-15,
  quad witching 12-18, GDP/PCE 12-23) ok. scan 337 rows (77 core + 150 tier B), `at` 11-19 (frozen); chainAt 510.8 h old, `fail` `b:ROKU` + the
  tier-B dozen `cb:*:http 403` — the Cboe outage's twenty-second calendar day, no decision on the Backlog proposal yet.
- Found 1 (feed): **a handoff at 15:58 rebuilt both closing reads from 15:59's tape and overwrote the real 15:50 call.** Thursday's run had
  started 10:32 ET, so its 330-minute loop ended 16:02 and the successor was dispatched at 15:58:50. The predecessor had taken the 15:50 call
  (BALANCED D −4, $2.57B net buying on $24.42B) and the 15:58 final (SELL B −41) on time — the run log shows both — but the successor booted at
  15:59:21 with `CR.done` empty, so `closeReadDue()` owed it a "missed" call plus the final; it built both from the same 15:59 tape (no sweeps in
  memory → `market: null`) and `record()` replaced the reads on file. The record then judged a 15:59 SELL as a 15:50 call: a miss, 6/13.
- Fixed: `closeReadDone(reads, date)` in scripts/close-read.mjs reads the day's labels off close-reads.json (a final on file wins over a call;
  pre-`kind` reads go by label), and `closingRead()` seeds `done` from it when the run has no memory of the day. New test in
  test/close-read.test.mjs replays the handoff (fails on `aaccd78`: the export does not exist). README test count 83. Commit b37710b. Data repair
  on the `data` branch while no loop was pushing: the two 12-10 reads carry `rebuilt: "built at 15:59:21 ET by the successor run…"`, the 15:50's
  outcome is `hit: null` with `notJudged`, the record is recomputed with the repo's `closeReadRecord()` → **6/12** (C 2/8, B 2/2, D 2/2), the 15:58
  final kept (same side and grade as the real one, judged a miss either way). The run's `note` field was clobbered by the first repair pass and
  restored from the source on the third — hence three cancel/dispatch cycles (runs 48697983395, 48719133072, 48719339117 cancelled; 48719643112
  is the loop now, on b37710b, cycle 0 fast 77/77).
- State: 83 tests green, smoke clean; app.html unchanged (v76 stays, no artifact republish). No backlog item taken — the handoff fix was the
  night's work; the companion gap (the market factor is lost at a handoff) is written up in the Backlog as a proposal.
- Not verified: github.io (unreachable from here); the fix on a live handoff inside the 15:50–16:00 window (unit test + the seeded data only —
  the next such coincidence depends on when the 5.5-hour chain lands); the CDN read of the data branch lagged the branch by a minute or two
  tonight even with the cache-buster, which the earlier cancel cycles were partly chasing; `HIST_SYMBOLS` on a real run (still unset);
  Thursday's provisional 703.72 close settles `official` on Friday's premarket quote.

### 2026-12-10 — scheduled run 28
- Checked: 82 tests and smoke green before changes (no commits or issues from Edwin since run 27). Feed loop in progress on `9b3b98f` (run
  48473562121, the 5.5-hour handoff dispatched 23:39 ET Wednesday, cycle 23, overnight phase, index.json 0.9 min old at 00:09 ET; fast 77/77 with 0
  fails, sweep 5057/5057, 0 429s, symbols 11445/5057 optionable with 212 new, macro hourly ok, push 4.0 s; the cancelled run before it is the 18:12
  ET handoff). The hourly watchdog cron fired Wednesday 16:13 ET (success, 12 s) — no false restart. Wednesday (FOMC) was a session: close-read.json
  is the 15:58 final (v2, BUY A +100 — the first A-grade final; +$9.18B net on $30.65B core, +$45.20B on $125.81B market, SPY 723.32 → 724.69 at
  16:03, +0.189% — a hit; the 15:50 call was BUY B +59 from 721.12, +0.495%, also a hit; gamma stale as expected). Tuesday's pair now carries
  `official: true` (724.37, verdicts unchanged). Record 6/12 on the 15:50 calls (C 2/8, B 2/2, D 2/2); the 15:58 reads 7/15 (A 1/5). anomalies.json
  2026-11-19 (frozen, 9 A / 31 B, XLP 3). hist 77/77, the weekly refresh ran Wednesday 17:58 ET (oldest 0.3 days). macro (EFFR 3.89% on 12-08 —
  the FOMC afternoon's print lands with Thursday's NY Fed file; yields 4/4 with 10y 4.937 vs prev 5.004, 30y 5.312; BLS November — payrolls −6K,
  unemployment 4.0%; CPI Oct, `yoy13` 4.08; next rows CPI Thu 12-10 08:30, PPI 12-15, quad witching 12-18) ok. breadth `day: 2026-12-09` (1635 up /
  1089 down, 67 points). scan 337 rows (77 core + 150 tier B), `at` 11-19 (frozen); chainAt 486.8 h old, `fail` `b:ROKU` + the tier-B dozen
  `cb:*:http 403` — the Cboe outage's twenty-first calendar day, no decision on the Backlog proposal yet. Rendered app.html headlessly against a
  shallow clone of tonight's data branch served as `data/` with the CDN unreachable: all 32 tab pairs across the six groups, no page errors,
  `__knErrors` empty, 0 CDN requests, every panel grepped for NaN / undefined / null / [object Object] / Infinity — clean; run 27's print-change
  rule confirmed on the live overnight tape (SPY 719.29 −5.46 (−0.75%) ovn against the 724.75 regular close, not Yahoo's `prev`).
- Found 0 bugs. Improvement (the one left open in run 26): **the Institutions tab's options-flow lean read "Prints 0" and nothing else under the
  all-expired chain** while the two flow views said why. Now it opens with the same sentence (`expiredWhy()`, shared with `emptyStrikes()`) and
  "No prints to lean on until the feed reads a fresh chain." The first cut folded away with Help off — `renderTabs()` hides hints over 150
  characters inside a card with a `.kv` as explanations — so the note carries `class="hint state"` and the folder skips `.state` (a message about
  what the data is, not help text). test/expired-chain.test.mjs serves synthetic SPX daily and 5-minute bars (the tab needs bars to render at
  all) and walks the Institutions tab with Help on and off (fails on v75). README (test list). App v76 (KN_VERSION, sw.js CACHE, index.html).
  Commit 0661ba8.
- State: 82 tests green (the new assertions live in the existing expired-chain test), smoke clean; scripts/*.mjs unchanged so the loop was left
  running; preview artifact republished (version 47 — the live page was byte-identical to the repo's v75 app.html inside the publisher's wrapper;
  the publisher refused the first two attempts as "unviewed", the third went through; the 94 bundled snapshot files left in place). No other
  backlog item taken. Yahoo is unreachable from this environment, so the sector-map feed change (Backlog) cannot be verified here and stays a
  proposal.
- Not verified: github.io (unreachable from here); the Institutions note on a live host or the published preview beyond the headless render; the
  same card for a non-index ticker with FINRA short volume and prints (SPX only rendered); `HIST_SYMBOLS` on a real run (still unset);
  Wednesday's provisional 724.69 close settles `official` on Thursday's premarket quote (the regular print already reads 724.75 — verdicts hold
  either way); the CPI morning (12-10 08:30) through the feed.

### 2026-12-09 — scheduled run 27
- Checked: 81 tests and smoke green before changes (no commits or issues from Edwin since run 26). Feed loop in progress on `efcccb8` (run
  48204826265, the 5.5-hour handoff dispatched 20:26 ET Tuesday, cycle 177, overnight phase, index.json 0.9 min old at 00:10 ET; fast 77/77 with 0
  fails, sweep 5054/5054, 0 429s, symbols 11440/5054 optionable with 202 new, macro hourly ok, push 4.9 s; the cancelled runs before it are the
  handoffs at 04:06 / 09:33 / 14:59 ET). The hourly watchdog cron fired twice Tuesday (03:16 and 15:36 ET, success each) — no false restart.
  Tuesday was a session: close-read.json is the 15:58 final (v2, BALANCED D +10, −$1.15B net on $22.45B core, +$5.21B on $74.34B market, SPY
  724.57 → 724.37 at 16:03, −0.028% — flat, so the final is a hit; the 15:50 call was BALANCED D −5 from 724.78, −0.057%, down, not judged;
  gamma stale as expected). Monday's pair now carries `official: true` (721.19, verdicts unchanged — Tuesday's quote later showed `prev` 721.14,
  a 5-cent Yahoo wobble that moves no verdict). Record 5/11 on the 15:50 calls (C 2/8, B 1/1, D 2/2), unchanged. anomalies.json 2026-11-19
  (frozen, 9 A / 31 B, XLP 3). hist 77/77, oldest 6.27 days (the weekly refresh falls due today, 12-09). macro (EFFR 3.89% on 12-07, yields 4/4
  with 10y 5.004 flat, 30y 5.367; BLS November — payrolls −6K, unemployment 4.0%; CPI Oct, `yoy13` 4.08; next rows FOMC Wed 12-09 14:00, CPI Thu
  12-10 08:30) ok. breadth `day: 2026-12-08` (1277 up / 1433 down, 67 points). scan 337 rows (77 core + 150 tier B), `at` 11-19 (frozen); chainAt
  462.8 h old, `fail` `b:ROKU` + the tier-B dozen `cb:*:http 403` — the Cboe outage's twentieth calendar day, no decision on the Backlog proposal
  yet. Rendered app.html headlessly against a shallow clone of tonight's data branch served as `data/` with the CDN unreachable: all 32 tab pairs
  across the six groups, no page errors, `__knErrors` empty, 0 CDN requests, every panel grepped for NaN / undefined / null / [object Object] /
  Infinity — clean; the rail shows run 25's "No live expirations" state.
- Found 1 (app): **an extended-session print's change was measured against Yahoo's previous close, not the session that just closed.** At 00:10
  ET the tape read "SPY 719.88 −1.26 (−0.17%) ovn" and the header the same number: the overnight print paired with Monday's close (721.14) while
  Tuesday had closed at 724.36 — the overnight move was −4.48 (−0.62%); QQQ, IWM and DIA likewise. The feed's `prev` is Yahoo's previous close,
  which stays the close of the session before last until the next open, so from the bell to ~04:00 ET every after-hours and overnight print
  mixed the day's move with the extended one, and the number jumped when Yahoo rolled `prev`. The header's badge already carried the right
  move ("OVN −4.48 (−0.62%) vs close 724.36") beside the wrong one.
- Fixed: `printChange(q, lp)` gives the header and the tape chips one rule: the previous close live and at the close; the regular close
  (`q.price`) for a pre-market, after-hours or overnight print; the previous close for a streamed quote, whose `price` is the print itself. The
  badge beside an extended print now says where the regular session closed and what it did ("OVN vs close 724.36, +3.22 (+0.45%) on the day ·
  12:10 AM") instead of repeating the move; the chip tooltip carries the same note. The day-change sites elsewhere (watchlist, movers, Ava's
  context, the Robinhood chain's change) compare the regular close with the previous close and were right already — untouched. New test in
  test/math.test.mjs (overnight / AH / pre / close / live / stream / no-reference cases; fails on v74). README (test count 82, the symbol-row
  line). App v75 (KN_VERSION, sw.js CACHE, index.html). Commit eac8f77.
- State: 82 tests green, smoke clean; scripts/*.mjs unchanged so the loop was left running; preview artifact republished (version 46 — the live
  page was byte-identical to the repo's v74 app.html inside the publisher's wrapper; the publisher refused the first two attempts as "unviewed",
  the third went through; the 94 bundled snapshot files left in place). No backlog item taken — the print-change fix was the night's work.
- Not verified: github.io (unreachable from here); the new header and chip text on a live host or the published preview beyond the headless
  render (SPY header and tape checked there); the pre-market branch against a real 04:00–09:30 quote (synthetic only — Yahoo's `prev` should
  equal `price` by then, which the rule handles either way); a streamed (proxy) quote in an extended session (unit test only); `HIST_SYMBOLS` on
  a real run (still unset); Tuesday's provisional 724.37 close settles `official` on Wednesday's premarket quote; the hist weekly refresh due
  today; the FOMC afternoon (12-09) through the feed.

### 2026-12-08 — scheduled run 26
- Checked: 81 tests and smoke green before changes (no commits or issues from Edwin since run 25). Feed loop in progress on `d5f56da` (run
  47980605059, the 5.5-hour handoff dispatched 22:40 ET Monday, cycle 69, overnight phase, index.json 0.9 min old at 00:10 ET; fast 77/77 with 0
  fails, sweep 5048/5048, 0 429s, symbols 11438/5048 optionable with 197 new, macro hourly ok, hist 77/77 with 0 remaining, push 4.6 s; the
  cancelled runs before it are the handoffs at 00:53 / 06:20 / 11:46 / 17:13 ET). The hourly watchdog cron fired twice Monday (03:25 and 17:57
  ET, success each) — no false restart. Monday was a session, the first with every stored expiration expired: close-read.json is the 15:58 final
  (v2, BALANCED D −15, +$1.94B net on $28.29B core, −$8.46B on $95.92B market, SPY 720.31 → 721.19 at 16:03, +0.122% — balanced and not flat, so no
  verdict by design; the 15:50 call was BALANCED D −13 from 720.62, +0.079%, also no verdict; gamma stale as expected, "chain read before today's
  open"). Friday's pair now carries `official: true` (728.08, verdicts unchanged). Record 5/11 on the 15:50 calls (C 2/8, B 1/1, D 2/2), unchanged
  since neither Monday read was judged. anomalies.json 2026-11-19 (frozen, 9 A / 31 B, XLP 3). hist 77/77, oldest 5.27 days (the weekly refresh is
  due 12-09). macro (EFFR 3.89% on 12-04, yields 4/4 with 10y 5.004 vs prev 5.022, 30y 5.366; BLS November — payrolls −6K, unemployment 4.0%; CPI
  Oct, `yoy13` 4.08; next rows FOMC Wed 12-09 14:00, CPI Thu 12-10 08:30) ok. breadth `day: 2026-12-07` (643 up / 2077 down, 69 points). scan 337
  rows (77 core + 150 tier B), `at` 11-19 (frozen); chainAt 438.8 h old, `fail` `b:ROKU` + the tier-B dozen `cb:*:http 403` — the Cboe outage's
  nineteenth calendar day, no decision on the Backlog proposal yet. Rendered app.html headlessly against a shallow clone of tonight's data branch
  served as `data/` with the CDN unreachable: all 25 tab pairs across the six groups, no page errors, `__knErrors` empty, 0 CDN requests, every
  panel grepped for NaN / undefined / null / [object Object] / Infinity — clean; the rail shows run 25's "No live expirations" state.
- Found 1 (app): **the two flow views still promised flow that cannot come under the all-expired chain.** The Contract flow tab read "Nothing has
  traded on the selected expirations yet." and the Flow tab's per-contract card ("SPX — today's options flow") "… so it fills in once the session
  is under way" — but the tape is each contract's session volume on live expirations, and there are none until the feed reads a fresh chain. Same
  class as run 25's chain-tab holes; the walk's grep did not catch it because the text is well-formed, only wrong.
- Fixed: `emptyStrikes(tail)` takes the closing sentence ("Nothing to price until the feed reads a fresh chain." by default); both flow views use it
  with `NO_FLOW_TAIL` ("No flow to show until the feed reads a fresh chain.") when `chainExpired()` and the tape is empty, so they read "Every
  expiration in the last chain read has passed — the latest was 2026-12-01, and the chain was read 18d ago (Thu, Nov 19 5:15 PM). No flow to show
  until the feed reads a fresh chain." test/expired-chain.test.mjs walks the two flow tabs too and asserts the note and the absence of the old
  promise (fails on v73). README. App v74 (KN_VERSION, sw.js CACHE, index.html). Commit a1e6d92.
- State: 81 tests green (the new assertions live in the existing expired-chain test), smoke clean; scripts/*.mjs unchanged so the loop was left
  running; preview artifact republished (version 45 — the live page was byte-identical to the repo's v73 app.html inside the publisher's wrapper;
  the publisher refused the first two attempts as "unviewed", the third went through; the 94 bundled snapshot files left in place). No backlog
  item taken — the flow-tab fix was the night's work.
- Not verified: github.io (unreachable from here); the flow notes on a live host or the published preview beyond the headless render; the
  Institutions tab's "Options flow lean … Prints 0" row under the same condition (left as is — it is a count, not a promise); `HIST_SYMBOLS` on a
  real run (still unset); Monday's provisional 721.19 close settles `official` on Tuesday's premarket quote; the hist weekly refresh due 12-09;
  the FOMC afternoon (12-09) through the feed.

### 2026-12-07 — scheduled run 25
- Checked: 80 tests and smoke green before changes (no commits or issues from Edwin since run 24). Feed loop in progress on `81ec69f` (run
  47722429851, the 5.5-hour handoff dispatched 19:26 ET Sunday, cycle 195 → 203 over the run, overnight phase, index.json 0.8–1.0 min old at
  00:10–00:20 ET; fast 77/77 with 0 fails, sweep 5061/5061, 0 429s, macro hourly ok, hist 77/77 with 0 remaining, push 5.8 s; the cancelled runs
  before it are the handoffs). The hourly watchdog cron fired three times Sunday (02:43, 12:13, 18:26 ET; 12–16 s, success each) — the full
  weekend passed with no false restart. Sunday was not a session, so close-read.json is still Friday's 15:58 final (BUY C +36, a miss at −0.062%,
  record 5/11) and breadth `day: 2026-12-04` (1357 up / 1372 down, 70 points). anomalies.json 2026-11-19 (frozen, 9 A / 31 B, XLP 3). hist
  77/77, oldest 4.27 days (the weekly refresh is due around 12-09). macro (EFFR 3.89% on 12-03, yields 4/4 with 10y 5.022 vs prev 5.076, 30y
  5.378; BLS November — payrolls −6K vs +144K prior, unemployment 4.0%; CPI Oct, `yoy13` 4.08; next release Mon 12-08 08:30 productivity +
  trade, FOMC Wed 12-09 14:00, CPI Thu 12-10 08:30) ok. scan 337 rows (77 core + 150 tier B), `at` 11-19 (frozen); chainAt 414.8 h old, `fail`
  `b:ROKU` + the tier-B dozen `cb:*:http 403` — the Cboe outage's eighteenth calendar day, no decision on the Backlog proposal yet. Rendered
  app.html headlessly against a shallow clone of tonight's data branch served as `data/` with the CDN unreachable: all 32 tab pairs, no page
  errors, `__knErrors` empty, 0 CDN requests — and this time the walk also grepped every panel for NaN / undefined / null.
- Found 2 (app). **(1) Every expiration the feed stored has now passed, and the chain tabs priced nothing without saying so.** The feed keeps a
  chain's nearest eight expirations; the last good SPX read (Nov 19) ran out of them on Dec 2 (its latest was 2026-12-01). Since then the Skew tab
  read "NaN DTE · ATM IV — · 25Δ skew —" over "Implied volatility by strike — undefined (teal calls, coral puts)", the Chain tab "0 strikes ·
  ±6% · ATM straddle 0.00 (±0.00%)" over a Σ row, the Heatseeker a header row with "Net = across 0 expiries", and Positioning / Gamma profile a
  misleading "No strikes in range." (the strikes are there; the expirations are gone). The Heatseeker's header also said "chain 5:15 PM" with no
  date, 17 days on. **(2) The Brief tab printed a literal "null"** under "No brief yet. Press Build now." — `box.append(card, BR.at ? … : null)`;
  `h()` drops a null child, the DOM's `append()` prints the word.
- Fixed: (1) `chainExpired()` (a real chain, not a placeholder, with no live expiration left) and `emptyStrikes()` (one empty state: "Every expiration
  in the last chain read has passed — the latest was 2026-12-01, and the chain was read 17d ago (Thu, Nov 19 5:15 PM). Nothing to price until the
  feed reads a fresh chain."; "No strikes in range." otherwise) used by Positioning, the smooth heat view, Gamma profile, Skew (which keeps its
  expected-move scorecard underneath — that is history), Chain, and the Heatseeker (below its controls, so the Session map stays reachable). The
  Heatseeker's chain label goes through `whenLabel()` ("chain Thu, Nov 19 5:15 PM"). (2) The "Built …" line is appended only when there is one.
  New test/expired-chain.test.mjs: renders a synthetic all-expired chain headlessly, walks the five chain tabs and the Brief tab, asserts the
  note, no NaN / undefined / "0 strikes" / "across 0 expir", the Heatseeker's controls and dated label, no stray "null", no page errors (fails on
  v71). README (test count 81, the new test named), docs/LAB.md. App v72 (KN_VERSION, sw.js CACHE, index.html). Commit 382cf6f.
  **(1b) The rail had the same hole**, seen after v72 shipped: "Negative gamma — amplified · GEX $0 per 1% move", "Negative vanna", and a read
  that "SPX is in negative gamma. Dealers are net short gamma…" — all read off an empty book (Charm into close −$1.59B from contracts clamped to
  0 DTE). Added an expired-chain branch beside the rail's existing placeholder-chain branch: regime "No live expirations — every expiration in the
  last chain read (Thu, Nov 19 5:15 PM) has passed", the levels list replaced by one line, the read "No read for SPX: … no dealer book to read
  until the feed reads a fresh chain." The test asserts the rail too. App v73 (KN_VERSION, sw.js CACHE, index.html). Commit 55993b8.
- State: 81 tests green, smoke clean; scripts/*.mjs unchanged so the loop was left running; preview artifact republished (version 43 for v72,
  version 44 for v73 — the live page was byte-identical to the repo's v71 app.html inside the publisher's wrapper; the publisher refused the first
  two v72 attempts as "unviewed", the third went through; the 94 bundled snapshot files left in place). No backlog item taken — the app fixes were
  the night's work.
- Not verified: github.io (unreachable from here); the empty states on a live host or the published preview beyond the headless render; the
  Positioning tab's own "No strikes in range" path when a live chain has strikes outside the range (unchanged code, not re-rendered); the Ava
  context and the alerts under an all-expired chain (not rendered; `renderAlerts()` still runs on the empty calc); `HIST_SYMBOLS` on a real run
  (still unset); Friday's provisional 728.08 close settles `official` on Monday's premarket quote; the hist weekly refresh due around 12-09;
  Monday's session through the feed (the first with every stored expiration expired).

### 2026-12-06 — scheduled run 24
- Checked: 78 tests and smoke green before changes (no commits or issues from Edwin since run 23). Feed loop in progress on `0227fb4` (run
  47599463792, a fresh 5.5-hour handoff at 21:40 ET Saturday, cycle 14, closed phase, index.json 5.1 min old at 00:10 ET; fast 77/77 with 0 fails,
  sweep 5061/5061, 0 429s, symbols 11436/5061 optionable with 201 new, macro hourly ok, hist 77/77 with 0 remaining, push 3.8 s; the cancelled runs
  before it are the handoffs). The hourly watchdog cron had its first weekend: fired Saturday at 02:56, 12:16 and 18:19 ET, 12–13 s, success each
  time — no false restart. Saturday was not a session, so close-read.json is still Friday's 15:58 final (BUY C +36, outcome a miss at −0.062%,
  record 5/11) and breadth `day: 2026-12-04` (1357 up / 1372 down, 70 points). anomalies.json 2026-11-19 (frozen, 9 A / 31 B, XLP 3). hist 77/77,
  oldest 3.27 days (the weekly refresh is due around 12-09). macro (EFFR 3.89% on 12-03, yields 4/4 with 10y 5.022 vs prev 5.076, 30y 5.378; BLS
  November — payrolls −6K vs +144K prior, unemployment 4.0%; CPI Oct, `yoy13` 4.08; next release Mon 12-08 08:30 productivity + trade, FOMC Wed
  12-09 14:00) ok. scan 337 rows (77 core + 150 tier B), `at` 11-19 (frozen); chainAt 390.8 h old, `fail` the tier-B dozen `cb:*:http 403` — the Cboe
  outage's seventeenth calendar day, no decision on the Backlog proposal yet. Rendered app.html headlessly against a shallow clone of tonight's data
  branch served as `data/` with the raw-GitHub CDN unreachable: all 22 tabs, no page errors, `__knErrors` empty.
- Found 2 (app). **(1) Every feed file except index.json was still read from the CDN first on a same-origin host.** Run 22 made `loadFeedStatus()`
  await `detectServer()`, but `load()` fires in the same tick, so SPX.json, market.json, breadth.json, macro.json, the universe and the live tape all
  went to raw.githubusercontent.com before the host's `data/` was chosen. With that route dead (the render tonight; a desktop server offline, a box
  behind an egress rule) the first paint was a placeholder chain ("Chain placeholder — no options data"), and the Macro tab said "The feed has not
  written macro.json yet" for five minutes because `loadMacroData()` remembers a miss. **(2) The Heatseeker step menu offered "Step 23.549999999999272"
  and "Step 47.0999999999985"** — the step is the smallest strike gap, a raw float difference, and a placeholder chain rescaled to the real SPX price
  carries strikes like 7273.52 / 7297.07.
- Fixed: (1) `snapshotJson()` and `liveJson()` await the one memoized `detectServer()` promise before building a URL (a no-op once settled), so every
  feed read uses the host's base from the first `load()`; on github.io the detection is one fast 404 of `data/index.json`, as it already was for the
  health read. Second test in test/app-startup.test.mjs: same-origin index.json + macro.json, every CDN request aborted; asserts no feed file was asked
  of the CDN and the Macro tab shows the readings on its first open (fails on v70: eight CDN requests). Re-rendered tonight: the real 16-day-old SPX
  chain (5214 contracts) and the macro readings on the first paint instead of the placeholder. (2) `strikeGap(ks)` — the smallest spacing rounded to
  four decimals, 1 when there is nothing to measure. New test/strike-gap.test.mjs (reads the function out of app.html; fails on v70). README and
  docs/LAB.md test count 80. App v71 (KN_VERSION, sw.js CACHE, index.html). Commit 378e84b.
- State: 80 tests green, smoke clean; scripts/*.mjs unchanged so the loop was left running; preview artifact republished (version 42 — the live page
  was byte-identical to the repo's v70 app.html inside the publisher's wrapper; the publisher refused the first two attempts as "unviewed", the third
  went through; the 94 bundled snapshot files left in place). No backlog item taken — the two app fixes were the night's work.
- Not verified: github.io (unreachable from here); the startup fix on a live same-origin host or the published preview (unit-tested and rendered
  locally only); `HIST_SYMBOLS` on a real run (still unset); Sunday's watchdog firings; Friday's provisional 728.08 close settles `official` on
  Monday's premarket quote; the hist weekly refresh due around 12-09; the FOMC afternoon (12-09) through the feed.

### 2026-12-05 — scheduled run 23
- Checked: 77 tests and smoke green before changes (no commits or issues from Edwin since run 22). Feed loop in progress on `3ce9144` (run
  47481121147, a fresh 5.5-hour handoff at 23:55 ET, cycle 1, closed phase, index.json 3.7 min old at 00:10 ET; fast 77/77 with 0 fails, sweep
  5060/5060, 0 429s, macro hourly ok, push 3.9 s; the cancelled runs before it are the handoffs; the hourly watchdog cron fired at 11:00 and 18:18 ET
  on Friday, 21 s, success — its first weekend firings come tonight). Friday was a session and the jobs-report day: close-read.json is the 15:58
  final (v2, BUY C +36, +$6.26B net on $31.45B core, +$9.21B on $93.75B market, SPY 728.53 → 728.08 at 16:03, −0.062%, a miss; the 15:50 call was
  a D hit; gamma stale as expected). Record 5/11 on the 15:50 calls (C 2/8, B 1/1, D 2/2), matches the rows. The tape's after-hours SPY 723.30 /
  QQQ 647.61 ("ah", −2.15% / −3.65% on the day) checked against the broker's quotes: real (SPY 723.27 non-regular at 19:59 ET, QQQ 647.61; the
  regular close 728.14 vs the feed's Yahoo 728.08). anomalies.json 2026-11-19 (frozen, 9 A / 31 B, XLP 3). hist 77/77, oldest 2.27 days. macro
  (EFFR 3.89% on 12-03, yields 4/4 with 10y 5.022 vs prev 5.076, 30y 5.378; BLS now carries November — payrolls −6K vs +144K prior, unemployment
  4.0% vs 4.1%, hourly earnings +2.97% y/y; CPI Oct, `yoy13` 4.08) ok. breadth `day: 2026-12-04`, 70 points, 1356 up / 1372 down. scan 337 rows,
  `at` 11-19 (frozen); chainAt 366.8 h old, `fail` the tier-B dozen `cb:*:http 403` — the Cboe outage's sixteenth calendar day, no decision on the
  Backlog proposal yet. Rendered app.html headlessly against a shallow clone of tonight's data branch served as `data/`: all 22 tabs, no page errors,
  `__knErrors` empty; the Data status card read "closed · wrote 6m ago · push 3.9s", sweep "5143 names · 16m ago", closing read "15:58 BUY C ✗".
- Found 1 (app): **the chain-outage banner said "the last good chain update was Thu 5:21 PM (Thu 5:21 PM)"** — `ageLabel()` fell back to
  `whenLabel()` past 24 hours, so the two labels were the same string, and `whenLabel()` printed a bare weekday for any moment outside today, which
  fifteen days into the Cboe block read as this past Thursday (the Data status Chain row says "the Thu, Nov 19 session's"; the banner did not).
- Fixed: `whenLabel()` adds the month and day once a moment is 7+ days away ("Thu, Nov 19 5:21 PM"), the year instead of the weekday once the year
  differs; `ageLabel()` counts days past a week ("15d ago") and is unchanged below that; new `agoWhen()` ("15d ago (Thu, Nov 19 5:21 PM)", a single
  "Thu 4:00 PM" when the two agree) in the feed-stale and chain-outage banners. The 21 other `ageLabel` / `whenLabel` sites (Data status rows,
  tooltips, the Ava context) pick the change up as is. New test/when-label.test.mjs (reads the four functions out of app.html, pins `Date.now`
  to tonight; passes under UTC, New York and Tokyo clocks; fails on the v69 code). Re-rendered the banner with tonight's files: "the last good chain
  update was 15d ago (Thu, Nov 19 5:21 PM)". README (test count 78), docs/LAB.md. App v70 (KN_VERSION, sw.js CACHE, index.html). Commit f08d029.
- State: 78 tests green, smoke clean; scripts/*.mjs unchanged so the loop was left running; preview artifact republished (version 41 — the live
  page was byte-identical to the repo's v69 app.html inside the publisher's wrapper; the publisher refused the first two attempts as "unviewed",
  the third went through; the 94 bundled snapshot files left in place). No backlog item taken — the banner labels were the night's one change.
- Not verified: github.io (unreachable from here); the labels on a live host beyond the headless render; `HIST_SYMBOLS` on a real run (still
  unset); the watchdog cron over this weekend (its 10.5-minute heartbeat rule gets its first real test 12-05/12-06); Friday's provisional 728.08
  close settles `official` on Monday's premarket quote; the hist weekly refresh is due around 12-09.

### 2026-12-04 — scheduled run 22
- Checked: 76 tests and smoke green before changes (no commits or issues from Edwin since run 21). Feed loop in progress on `ff6d51c` (run
  47245742828, overnight cadence, cycle 168, index.json 1.1 min old at 00:10 ET; fast 77/77 with 0 fails, sweep 5058/5058, 0 429s, symbols
  11436/5058 optionable with 206 new listings, macro hourly ok; the three cancelled runs before it are the 5.5-hour handoffs; the hourly watchdog
  cron fired once on Thursday at 02:38 ET, 17 s, success). Thursday was a session: close-read.json is the 15:58 final (v2, BALANCED D +13, $2.74B net
  on $27.28B core, $4.64B on $100.10B market, SPY 738.9 → 739.27 at 16:03, +0.05% — balanced and not flat, so no verdict by design; the 15:50 call was
  BUY C +22, a hit at +0.108%; gamma stale as expected). Wednesday's pair now carries `official: true` (738.82 both ways, verdicts unchanged). Record
  4/10 on the calls (C 2/8, B 1/1, D 1/1), matches the rows. anomalies.json 2026-11-19 (frozen, 9 A / 31 B, XLP 3). hist 77/77, oldest 1.27 days.
  macro (EFFR 3.89% on 12-02, yields 4/4 with 10y 5.076 flat, 30y 5.418, BLS Oct, `yoy13` 4.08; next row the November jobs report 12-04 08:30) ok.
  breadth `day: 2026-12-03`, 71 points. scan 337 rows, `at` 11-19 (frozen); chainAt 342.8 h old, `fail` the tier-B dozen `cb:*:http 403` + `b:ROKU`
  — the Cboe outage's fifteenth calendar day, no decision on the Backlog proposal yet. Rendered app.html headlessly against a shallow clone of tonight's
  data branch served as `data/`: all 22 tabs, no page errors, `__knErrors` empty.
- Found 1 (app): **the Data status "Feed loop" row read "no index yet" for the first minute on any host with its own `data/`.** `loadFeedStatus()` ran
  at startup before `detectServer()` had chosen the data base, so the first index.json read always went to the raw-GitHub CDN copy — nothing on github.io
  (that is its base anyway), but on a same-origin server (Railway, the desktop server) or the bundled preview it was a minute of "no index yet" (CDN
  unreachable) or the live loop's status beside a bundled snapshot (CDN reachable) until the 60-second retry read the right file; `detectServer()` also
  returned at once to any second caller instead of waiting for the first detection.
- Fixed: `detectServer()` memoizes its promise (`detectServerRun()` does the work) and `loadFeedStatus()` awaits it, so the first health read and every
  later one use the host's base. New test/app-startup.test.mjs: renders the page headlessly (the pre-installed Playwright through `createRequire`;
  skips where it is not resolvable — CI runs only the math tests) with a same-origin `data/index.json` and the CDN 404ing, and asserts every index.json
  request used the same-origin base and the Feed loop row is filled on the first paint; it fails on the v68 code. Re-rendered the Data status card with
  tonight's files: "overnight · wrote 8m ago · push 3.7s". README (test count 77, the app's startup order), docs/LAB.md. App v69 (KN_VERSION, sw.js
  CACHE, index.html). Commit b31ce62.
- State: 77 tests green, smoke clean; scripts/*.mjs unchanged so the loop was left running; preview artifact republished (version 40 — the live page was
  byte-identical to the repo's v68 app.html inside the publisher's wrapper; the 94 bundled snapshot files left in place and listed intact). No backlog
  item taken — the startup race was the night's one change.
- Not verified: github.io (unreachable from here); the fix on a live same-origin host or the published preview (unit-tested and rendered locally only);
  `HIST_SYMBOLS` on a real run (still unset); the watchdog cron on a weekend (first chance 12-05/12-06); Thursday's provisional 739.27 close settles
  `official` on Friday's premarket quote; the jobs-report morning (12-04) through the feed.

### 2026-12-03 — scheduled run 21
- Checked: 75 tests and smoke green before changes (no commits or issues from Edwin since run 20). Feed loop in progress on `364c073` (run
  47031405755, overnight cadence, cycle 59, index.json 0.7 min old at 00:10 ET; fast 77/77 with 0 fails, sweep 5061/5061, 0 429s, symbols
  11420/5061 optionable with 197 new listings, macro hourly ok; the four cancelled runs before it are the 5.5-hour handoffs; the hourly watchdog
  cron fired once on Wednesday at 00:52 ET, 15 s, success). Wednesday was a session: close-read.json is the 15:58 final (v2, SELL B −51, −$4.27B net
  on $24.07B core, −$18.83B on $86.23B market, SPY 739.17 → 738.82 at 16:03, −0.047%, hit; the 15:50 call was SELL C −24, also a hit at −0.154%;
  gamma stale as expected). Tuesday's pair now carries `official: true` (738.95 both ways, verdicts unchanged). Record 3/9 on the 15:50 calls
  (C 1/7, B 1/1, D 1/1), matches the rows. anomalies.json 2026-11-19 (frozen, 9 A / 31 B, XLP 3). hist 77/77, oldest 0.27 days — the weekly
  refresh ran during 12-02 as last night's entry expected. macro (EFFR 3.89% on 12-01, yields 4/4 with 10y 5.076 vs prev 5.054, 30y 5.425, BLS
  Oct, `yoy13` 4.08; the static calendar `verified 2026-12-02` is live on the feed, next rows jobless claims 12-03 and the jobs report 12-04) ok.
  breadth `day: 2026-12-02`, 69 points. scan 337 rows, `at` 11-19 (frozen); chainAt 318.8 h old, `fail` the tier-B dozen `cb:*:http 403` +
  `b:ROKU` — the Cboe outage's fourteenth calendar day, no decision on the Backlog proposal yet. Rendered app.html headlessly against a shallow
  clone of tonight's data branch served as `data/`: all 22 tabs, no page errors, `__knErrors` empty.
- Found 1 (app): **the Data status "Market sweep" row was red — "5142 names · 13m ago · STALE" — on a healthy loop.** Its rule was a flat 12
  minutes (`snapshotJson("market.json", 12)`), but the feed sweeps every 30 minutes overnight and every 10 pre/post (the row's own tooltip says so),
  so the row and the Fresh tab's "Across the market … · STALE" header were red for 18 of every 30 overnight minutes and 2 of every 10 pre/post —
  the same clock-not-cadence class of false alarm as the chain, closing-read and tape rows fixed on 11-22 / 11-28 / 11-29.
- Fixed: `sweepEveryMin(phase)` (5 / 10 / 10 / 30 / 360, matching snapshot.mjs `CADENCE.sweep`) and `sweepStaleMin(writtenAt, now)` — the longer
  of the cadence the sweep was written on and the cadence now, plus seven minutes (so regular hours stay at 12 as before, pre/post 17, overnight 37,
  and the minute after 4:00 AM on the last overnight sweep is not a false alarm); `loadMarket` judges `MKT.stale` with it. New test in
  test/feed-banner.test.mjs (the cadences, tonight's 13-minute overnight sweep healthy, 40 minutes not, regular 12, pre/post 17, the 4:02 AM and
  4:05 PM boundaries, no write time). Re-rendered the Data status card with tonight's files: "5142 names · 17m ago", green. README (test count 76,
  Data health line), docs/LAB.md. App v68 (KN_VERSION, sw.js CACHE, index.html). Commit 910be01.
- State: 76 tests green, smoke clean; scripts/*.mjs unchanged so the loop was left running; preview artifact republished (version 39 — the live page
  was byte-identical to the repo's v67 app.html, the 94 bundled snapshot files left in place). No backlog item taken — the sweep row was the
  night's one change.
- Not verified: github.io (unreachable from here); the sweep row through a live pre-market and regular session (unit-tested only); `HIST_SYMBOLS`
  on a real run (still unset); the watchdog cron on a weekend (first chance 12-05/12-06); Wednesday's provisional 738.82 close settles `official`
  on Thursday's premarket quote.

### 2026-12-02 — scheduled run 20
- Checked: 74 tests and smoke green before changes (no commits or issues from Edwin since run 19). Feed loop in progress on `a7475e1` (run
  46781287877, overnight cadence, cycle 216, index.json 1.5 min old at 00:10 ET; fast 77/77 with 0 fails, sweep 5051/5051, 0 429s, symbols
  11416/5051 optionable with 190 new listings, macro hourly ok; the three cancelled runs before it are the 5.5-hour handoffs; the hourly watchdog
  cron fired once on Tuesday at 02:46 ET, 13 s, success). Tuesday was a session: close-read.json is the 15:58 final (v2, BALANCED D +6, −$1.40B net
  on $30.49B core, −$2.43B on $97.15B market, SPY 738.88 → 738.95 at 16:03, +0.009% flat, hit; the 15:50 call was BUY C +35, a miss at −0.151%;
  gamma stale as expected). Monday's pair now carries `official: true` (731.66 vs the 731.67 provisional, verdicts unchanged). Record 2/8 (C 0/6,
  B 1/1, D 1/1), matches the rows. anomalies.json 2026-11-19 (frozen, 9 A / 31 B, XLP 3). hist 77/77, oldest 6.27 days — last night's "refresh due
  12-01" was a day early: the refresh ran 11-25 ~17:40 ET and `maxAgeDays = 7` makes it due this afternoon, so check tomorrow that the oldest age
  fell. macro (EFFR 3.89% on 11-30, yields 4/4 with 10y 5.054 vs prev 4.923, 30y 5.415, BLS Oct, `yoy13` 4.08) ok. breadth `day: 2026-12-01`,
  69 points. scan 337 rows, `at` 11-19 (frozen); chainAt 294.8 h old, `fail` the tier-B dozen `cb:*:http 403` + `b:ROKU` — the Cboe outage's
  thirteenth calendar day, no decision on the Backlog proposal yet.
- Found: nothing broken.
- Improved (the December calendar refresh flagged on 12-01): the static macro calendar ended at the January jobs report and the FOMC dates. It now
  carries January–March 2027 from the publishers' own 2027 schedules (bls.gov/schedule/2027 — cross-checked against the empsit and cpi release
  pages — and bea.gov/news/schedule/next-year, both read tonight): jobs 01-08 / 02-05 / 03-05, CPI + real earnings 01-13 / 02-11 / 03-10, PPI, JOLTS,
  import/export prices, productivity, ECI, trade balance, GDP + PCE on one day (01-28 advance, 02-25 second, 03-31 third), MLK / Presidents' / Good
  Friday closures, the January and February opex Fridays and March 19 quad witching — in `data-static/macro-calendar.json` (`verified` 2026-12-02)
  for the feed and in app.html's `MACRO_CAL` for the built-in copy. New test in test/macro.test.mjs: the two copies agree entry for entry (they did
  already for 2026), the Q1 dates are the publishers', no weekend, sorted. Rendered the Calendar tab headlessly with the clock at 2027-01-04: the
  new rows show, no page errors. README (calendar line, test count 75), docs/LAB.md. App v67 (KN_VERSION, sw.js CACHE, index.html). Commit 55e09b4.
- State: 75 tests green, smoke clean; scripts/*.mjs unchanged so the loop was left running — the feed picks up the new calendar file at its next
  handoff (~01:15 ET); preview artifact republished (version 38, the 94 bundled snapshot files left in place).
- Not verified: github.io (unreachable from here); the hist weekly refresh (due during 12-02 — oldest age should drop under a day by tomorrow);
  `HIST_SYMBOLS` on a real run (still unset); the watchdog cron on a weekend (first chance 12-05/12-06); April–December 2027 BLS/BEA dates are on the
  same two pages and can go in the same way when the calendar nears March.

### 2026-12-01 — scheduled run 19
- Checked: 73 tests and smoke green before changes (no commits or issues from Edwin since run 18). Feed loop in progress on `10d7f50` (run
  46564943052, overnight cadence, cycle 104, index.json 1.4 min old at 00:10 ET; fast 77/77 with 0 fails, sweep 5067/5067, 0 429s, symbols
  11415/5067 optionable with 183 new listings, macro hourly ok; the cancelled runs before it are the 5.5-hour handoffs — the restart from run 18
  handed off cleanly). The new hourly watchdog cron fired once on Monday (17:07 UTC, 13 s, success, feed judged healthy) — GitHub skipped the other
  ~18 ticks, same as before the change; one tick a day still beats the weekday-only schedule, nothing to fix in code. Monday was a session:
  close-read.json is the 15:58 final (v2, BUY A +61, $1.82B net on $36.61B core, $18.19B on $105.07B market, SPY 734.64 → 731.67 at 16:03,
  −0.404%, miss; the 15:50 call was BUY C +39, also a miss at −0.345%; gamma stale as expected). Friday's half-day pair now carries `official: true`
  (728.68, verdicts unchanged) — last night's unverified item. Record 2/7 on the calls (C 0/5, B 1/1, D 1/1), matches the rows by hand. Worth a
  look by Edwin, not a bug: the four 15:58 finals graded A (11-12, 11-20, 11-25, 11-30) are 0/4. anomalies.json 2026-11-19 (frozen, 9 A / 31 B,
  XLP 3). hist 77/77, oldest 5.27 days (the weekly refresh is due during 12-01). macro (EFFR 3.88% on 11-27, yields 4/4 with 10y 4.923 vs prev
  4.936, BLS Oct, `yoy13` 4.08) ok. breadth `day: 2026-11-30`, 69 points. scan 337 rows, `at` 11-19 (frozen); chainAt 270.8 h old, `fail` the
  tier-B dozen `cb:*:http 403` + `b:ROKU` — the Cboe outage's twelfth calendar day, no decision on the Backlog proposal yet. Rendered app.html
  headlessly against a shallow clone of tonight's data branch served as `data/`: all 22 tabs, no page errors, `__knErrors` empty; the Data status
  card reads Chain "11.3d old · the Thu, Nov 19 session's" in red, Closing read "2026-11-30 · 15:58 BUY A ✗", Suspicious flow stale, as designed.
  Holiday and half-day tables (feed and app) carry 12-24 / 12-25 and all of 2027; the static macro calendar runs through January 2027 (jobs
  report 01-08, FOMC 01-27) and then only the FOMC dates — the BLS/BEA 2027 schedules are a docs/app refresh for a night in December.
- Found: nothing broken.
- Improved (backlog, Lab history): the data-branch size question is settled — 137 KB a name, the 78 on hand are 11 MB of a 14.5 MB repo (the
  branch is one force-pushed commit), the whole chain list ≈ 46 MB, every optionable name ≈ 700 MB. `data.yml` now passes the repo variable
  `HIST_SYMBOLS` (comma-separated) to the snapshot loop, which already read it, so the Lab's ten-year list grows without a code change — the
  same pattern as `DATA_PROVIDER`. New test in test/history.test.mjs (the workflow wiring, and the parse: trim, upper-case, blanks dropped,
  deduped against the core list, unset = core only). README (history line, test count 74), docs/LAB.md (milestone 3 numbers), the Backlog item
  above. Commit ef22c39. scripts/*.mjs unchanged, so the loop was left running; the workflow change applies at the next handoff (~03:30 ET).
- State: 74 tests green, smoke clean; app.html unchanged (still v66), no preview republish; feed loop running on 46564943052.
- Not verified: github.io (unreachable from here); `HIST_SYMBOLS` on a real run (the variable is unset, so the next handoff behaves exactly as
  before — set it and check hist/index.json's `n` the night after); the hist weekly refresh (due today — check tomorrow that the oldest age fell);
  the watchdog cron on a weekend (first chance 12-05/12-06).

### 2026-11-30 — scheduled run 18
- Checked: 72 tests and smoke green before changes (no commits or issues from Edwin since run 17). **The feed was down.** index.json was 619 minutes
  old at 00:10 ET: run 46287957416 (dispatched 12:08 ET Sunday on `9493c0d`) ended `failure` at 14:42 ET with its loop step still `in_progress` and no
  log uploaded — the runner was lost, not the code (the last write was 13:51 ET, cycle 10, fast 77/77, sweep 5070/5070, 0 429s, macro ok). Nothing
  restarted it: the loop's successor is dispatched only by a living loop, and the cron watchdog ran `0 8-23 * * 1-5` — weekdays only — so the first
  tick that could have helped was Monday 03:00 ET. Sunday, so close-read.json is still Friday's 12:58 final (BUY C +22, hit at +0.243%, provisional —
  Friday's pair settles `official` on Monday's premarket quote, as designed); record 2/6. anomalies.json 2026-11-19 (frozen, 9 A / 31 B, XLP 3).
  hist 77/77, oldest 4.28 days. macro (EFFR 3.88% on 11-25, yields 4/4 with 10y 4.936, BLS Oct, `yoy13` 4.08) ok. breadth `day: 2026-11-27`, 38 points.
  scan 337 rows, `at` 11-19 (frozen); chainAt 246.8 h old, `fail` the tier-B dozen `cb:*:http 403` — the Cboe outage's eleventh calendar day, no decision
  on the Backlog proposal yet.
- Done first: redispatched the loop at 00:11 ET (run 46357915762, loop_minutes 330) — writing by 00:14 (cycle 2, overnight phase, fast 77/77, `chainAt`
  inherited from scan.json). Notification pushed.
- Fixed (feed, watchdog): `data.yml` cron is now `17 * * * *` (every hour, every day, off the top of the hour); `scripts/watchdog.mjs` exports
  `feedAge` / `feedIsStale` / `staleAfterMin` and judges staleness by index.json's `next` — stale after max(10, next + 5) minutes, so the weekend's
  10-minute heartbeat (a healthy 10.8-minute age was seen on 11-26) no longer risks a spurious restart while a vanished runner is caught at the next
  tick on any day. New test/watchdog.test.mjs (both cadences, the fast-tick timestamp, no index, the real 11-29 numbers). README (feed paragraph, test
  count 73), docs/LAB.md. Commit 83814f8. The loop itself (snapshot.mjs) is unchanged, so the redispatched run was left to hand off on its own;
  the new schedule applies from `main` at once.
- State: 73 tests green, smoke clean; app.html unchanged (still v66), no preview republish; feed loop running on 46357915762.
- Not verified: github.io (unreachable from here); the new cron actually firing on a weekend (GitHub skipped most weekday ticks too — ~2 of 16 a day
  ran last week); the watchdog's first "stale after 15 min" log line on a real closed-phase tick; Friday's close settling `official` on Monday.

### 2026-11-29 — scheduled run 17
- Checked: 71 tests and smoke green before changes (no commits or issues from Edwin since run 16; the checkout was on a detached HEAD with a
  stale local `main` — moved `main` to HEAD and checked it out, so a plain `git push origin main` works again). Feed loop in progress on
  `e26eeeb` (run 46208252217, overnight cadence, cycle 25, index.json 4.9 min old at 00:10 ET; fast 77/77 with 0 fails, sweep 5070/5070, 0 429s,
  symbols 11417/5070 optionable with 182 new listings, macro hourly ok; the three cancelled runs before it are the 5.5-hour handoffs). Sunday: close-read.json
  is still Friday's 12:58 final (BUY C +22, hit at +0.243%, provisional — Friday's pair settles `official` on Monday's premarket quote, as designed);
  close-reads.json record 2/6 on the calls, which matches the rows by hand (C 0/4, B 1/1, D 1/1). anomalies.json 2026-11-19 (frozen, 9 A / 31 B, XLP
  the most-named at 3). hist 77/77, oldest 3.27 days (the weekly refresh is Tuesday's). macro (EFFR 3.88% on 11-25, yields 4/4 with 10y 4.936, BLS Oct
  CPI 337.476 / unemployment 4.1 / payrolls +165k, `yoy13` 4.08) ok. breadth `day: 2026-11-27`, 38 points. scan 337 rows, `at` 11-19 (frozen); chainAt
  222.8 h old, `fail` is the tier-B dozen `cb:*:http 403` — the Cboe outage's tenth calendar day, no decision on the Backlog proposal yet. Rendered
  app.html headlessly against a shallow clone of the data branch served as `data/` (every one of the 22 tabs, Book and Brief too: no page errors,
  `__knErrors` empty).
- Found 1 (app): **the Data health Chain row was green with "13379m old" on the nine-day-old Cboe chain** — its rule was `!S.demo`, so the one row
  that would show the outage hurting the walls, flip and expected move never went red; Ava's `data_status` carried only `ageMin`. Quote age read "2115m".
- Fixed: `chainStaleness(chainT, t)` in app.html judges the chain by session like the tape and the closing read (current while it is the current
  session's — the last session's before the open or in its first twenty minutes — red from an earlier session, naming it: "the Thu, Nov 19 session's");
  `dataStatusFor().chain.stale` carries the same object and the note tells Ava to say so before quoting walls, flip or expected move; `minsLabel`
  prints the Chain and Quote age minutes as 45m · 3h 20m · 9.3d. New test in test/feed-banner.test.mjs (the outage chain on Sunday = 8 days behind;
  9:35 vs 9:55 on 11-20; Friday's half-day chain current Saturday through Monday's open; a post-close chain over its own session; minsLabel).
  Rendered the Data status card headlessly with tonight's real files: Chain "cboe-delayed · snapshot · 5214 contracts · 9.3d old · 15-min delayed · the
  Thu, Nov 19 session's" in red, Quote age "35h 17m · close print", the Closing read and Suspicious flow rows as last night; no page errors. README (Data
  health line, test count 72), docs/LAB.md. App v66 (KN_VERSION, sw.js CACHE, index.html). Commit e3f45a0.
- State: 72 tests green, smoke clean; feed code unchanged, loop left running; preview artifact republished (version 37; the 94 bundled snapshot files
  from Edwin's 11-27 publish left in place and listed intact — the local render tonight loaded the same `data/` layout under v66 without errors). No
  backlog item taken — the Chain row was the night's one change.
- Not verified: github.io (unreachable from here); the Chain row on a live trading day (the 9:50 flip to red when a chain is missing, and the muted
  ">30 min in regular hours" state, are unit-tested only); whether the preview's `claudeusercontent.com` host path still loads the bundled files under v66
  (only the local same-origin path was rendered).

### 2026-11-28 — scheduled run 16
- Checked: 70 tests and smoke green before changes (Edwin's two daytime commits on 11-27 — v63 bundled-snapshot host detection, v64 Ava
  freshness/record/transcript — came with 3 new tests and pass). Feed loop in progress on `200a2fe` (run 46101039889, overnight cadence,
  cycle 12, index.json 3.0 min old at 00:10 ET; fast 77/77 with 0 fails, sweep 5068/5068, 0 429s, symbols 11417/5069 optionable with 182
  listings in the last 45 days, macro hourly ok; the cancelled run before it is the 5.5-hour handoff). **Friday's half day read as designed**
  (last two nights' unverified item): close-reads.json carries a 12:50 `call` (SELL C −32, SPY 725.65) and a 12:58 `final` (BUY C +22, 726.91,
  −$556M net on $27.86B core, $3.49B on $78.12B market; gamma stale as expected), both resolved at 13:03 against 728.68 — call a miss, final a
  hit (+0.243%); close-read.json is the 12:58 final. Wednesday's pair is `official: true` (716.81 both ways). Record 2/6 overall. anomalies.json
  2026-11-19 (frozen, 9 A / 31 B). hist 77/77, oldest 2.27 days. macro (EFFR 3.88% on 11-25, yields 4/4 with 10y 4.936 vs prev 4.848, BLS Oct,
  `yoy13` 4.08) ok. breadth `day: 2026-11-27`, 38 points (a half day's worth). scan 337 rows, `at` 11-19 (frozen); chainAt 198.8 h old, `fail`
  is the whole core batch + the tier-B dozen `cb:*:http 403` (cycle 12 still retries all 77) — the Cboe outage's ninth calendar day, no decision
  on the Backlog proposal yet (no note in Edwin's commits, no issues). Rendered app.html headlessly as a bundled-snapshot preview with tonight's
  real data-branch files: every tab, no page errors; the Host row reads "Claude preview · bundled snapshot of the feed as of 12:07 AM".
- Found 1 (app): **the Data health rows for the closing read and suspicious flow were judged by the clock, not the session.** The Closing read
  row was red every weekend (its rule was `date === today`) and would have been green with Wednesday's read on a Saturday had Friday's close
  gone unread; the Suspicious flow row was green on the nine-day-old 11-19 file whenever the market was not in regular hours (its rule was
  "under 40 minutes old or not regular hours"), while the Flow card above it has said "the Thu, Nov 19 session's tape" since 11-22.
- Fixed: `closeReadExpectedDate(t)` / `closeReadStaleness(d, t)` in app.html — the read the feed should be showing is today's once a trading day's
  verdict has landed (five minutes after the session's close, 13:05 on a half day), otherwise the last trading day's; Friday's read is green all
  weekend and a missed close reads "behind — no read for the Fri, Nov 27 session" in red. The Suspicious flow row uses the Flow card's
  `anomalyStaleness` (now with `label`): "the Thu, Nov 19 session's tape — no chain update since" in red. New test in test/feed-banner.test.mjs
  (the expected date around the half-day and normal closes, the weekend, today's 3:50 call never behind, the note's wording). Rendered the Data
  status card headlessly with tonight's real files (green 11-27 read, red tape) and with close-read.json re-dated 11-25 (red "behind" note);
  no page errors. README (Data health line, test count 71), docs/LAB.md. App v65 (KN_VERSION, sw.js CACHE, index.html). Commit 94fc813.
- State: 71 tests green, smoke clean; feed code unchanged, loop left running; preview artifact republished (version 36; its bundled snapshot
  files from Edwin's 11-27 publish were left in place). The docs backlog item (test counts) was folded into the commit; no other item taken.
- Not verified: github.io (unreachable from here); the two rows on a live trading day (16:05 flip to "today's" is unit-tested only); whether
  the v63 bundled snapshot inside the preview card still loads with v65 (the files were not republished, only the page).

### 2026-11-27 — scheduled run 15
- Checked: 66 tests and smoke green before changes. Feed loop in progress on `29e7dc1` (run 45932004318, overnight cadence, cycle 13, index.json
  0.6 min old at 00:10 ET; fast 77/77 with 0 fails, sweep 5071/5071, 0 429s, symbols 11421/5071 optionable, macro hourly ok; the cancelled run
  before it is the 5.5-hour handoff). Thursday was Thanksgiving (no session): close-read.json is still Wednesday's 15:58 read (BUY A +71, miss at
  −0.216%); Wednesday's pair is not yet `official` — that settles on Friday's premarket quote, as expected. Tuesday's pair stays `official: true`.
  anomalies.json 2026-11-19 (frozen, 9 A / 31 B). hist 77/77, oldest 1.27 days. macro (EFFR 3.88% on 11-24, yields 4/4 with 10y 4.848 vs prev
  4.904, BLS Oct, `yoy13` 4.08) ok. breadth `day: 2026-11-25`, 71 points. scan 337 rows, `at` 11-19 (frozen); chainAt 174.8 h old, `fail` is the
  tier-B dozen `cb:*:http 403` + `b:ROKU` — the Cboe outage's eighth calendar day, no decision on the Backlog proposal yet (no new commits or
  issues from Edwin). Today is the 1 PM half day the 11-26 fix was for.
- Found 1 (app + feed): **the rest of the app still closed at 4:00 on a half day.** 7fcbcc0 moved the closing read to the session's close, but
  the header badge would have said "Regular session · closes 4:00 PM" all morning, `extState` called a 1:30 PM print regular, the ext-hours
  change line and the journal's session buckets ended at 16:00, and `sessionFraction` (RVOL) kept pace-adjusting until 4:00 — so a name's
  relative volume read ~1.9× too high between 1:00 and 4:00 unless the feed's state said POST. The feed's anomaly pace (`anomalies.mjs`) had the
  same `et.min < 960` cut-off (moot while the chains are 403, but wrong).
- Fixed: `sessionCloseMinOf(ymd)` + `closeClock(ymd)` in app.html drive `marketPhase`, `etCloseMin`, `isRegularBar`, `extState`, the ext-hours
  line, the journal's `sessionOf`, `sessionFraction` and the new `marketStateText(ph, dow, ymd)` ("Regular session · closes 1:00 PM (early close)",
  "After hours · until 8:00 PM (1:00 PM close)", the badge title too); `detectAnomalies` cuts the pace off at `sessionCloseMin(et.date)`. New test in
  test/close-read.test.mjs (the feed's `frac` at noon / 2 PM on the half day and on a normal Friday; the app helpers read out of app.html through vm);
  the three math tests that read these helpers now carry the new one. Rendered app.html headlessly with the clock at 12:30 / 13:30 on 11-27 and
  14:00 on 11-30: the three badge texts are right, no page errors; an offline `--once` cycle on fake-net ran clean. README / docs/LAB.md test count 67.
  App v62 (KN_VERSION, sw.js CACHE, index.html). Commit fa2674a.
- State: 67 tests green, smoke clean; feed redispatched (run 45944976374, loop_minutes 330) after cancelling 45932004318; verified on its first cycle
  (cycle 0 on fa2674a, fast 77/77, sweep 5071/5071; the 403s continue — cycle 0 retries all 77 core chains, so `fail` is 77 `c:` + the tier-B dozen
  until the loop settles). Preview artifact republished (version 33). No backlog item taken — the half-day follow-through was the night's one change.
- Not verified: github.io (unreachable from here); the half-day reads live — Friday 11-27 should show a 12:50 call, a 12:58 final and a 13:03
  verdict (check Saturday's run: close-reads.json rows dated 2026-11-27 with `kind`), and the header badge on the real day; Wednesday's provisional
  716.81 close against the official print (settles on Friday's premarket quote).

### 2026-11-26 — scheduled run 14
- Checked: 65 tests and smoke green before changes. Feed loop in progress on `a4d2097` (run 45732098761, overnight cadence, cycle 197, index.json
  10.8 min old at 00:11 ET — the 10-minute closed-phase tick; fast 77/77 with 0 fails, sweep 5071/5071, 0 429s, symbols 11421/5071 optionable,
  macro hourly ok; the cancelled run before it is the 5.5-hour handoff). Wednesday was a session: close-read.json is the 15:58 read (v2, BUY A +71,
  $6.33B net on $32.34B core, $15.98B on $116.61B market, SPY 718.36 → 716.81 at 16:03, −0.216%, miss; the 15:50 read was BUY D +16, a hit at
  +0.087% — the call strengthened between the reads on breadth −11 → +65 and whole market −24 → +34; gamma stale as expected). Tuesday's two reads
  now carry `official: true` (718.58 vs the 718.57 print). anomalies.json still 2026-11-19 (frozen, 9 A / 31 B). hist 77/77, oldest 0.27 days —
  the weekly refresh ran during 11-25 (last night's unverified item). macro (EFFR 3.88% on 11-24, yields 4/4 with 10y 4.848 vs prev 4.904, BLS Oct,
  `yoy13` 4.08) ok. breadth `day: 2026-11-25`, 71 points. scan 337 rows, `at` 11-19 (frozen); chainAt 150.8 h old, `fail` is the tier-B dozen
  `cb:*:http 403` — the Cboe outage's seventh calendar day, no decision on the Backlog proposal yet. Thursday is Thanksgiving (no session).
- Found 1 (feed): **the closing read would have skipped Friday's half day.** `closingRead()` asked for `ph === "regular" && t.min >= 15:50`, and on a
  13:00 close (2026-11-27, 12-24) the phase is "post" from 1 PM — no call, no final, nothing to resolve; the same fixed minutes delayed the closes
  sweep to 16:15 and kept the day's expiries counted as positioning until 16:00.
- Fixed: `sessionCloseMin(date)` in market-clock.mjs (13:00 on `NYSE_HALF_DAYS`, 16:00 otherwise; `marketPhase` uses it too) drives the new
  `closeReadDue(ph, min, {closeMin, done, resolved})` in close-read.mjs — the call ten minutes before the close, the final two minutes before (the call
  built first if missed), the verdict three minutes after — so a half day reads at 12:50 / 12:58 and resolves at 13:03, a normal day exactly as before.
  Reads carry `kind` ("call" / "final"); the feed's record keys on `isCallRead` (older reads by their 15:50 label). The app (`crKind`, `crClock`,
  `etCloseMin`, `crHot`, `crTimesText`) groups the record and badge rows by kind, names the right print in the resolved notice, polls hot around the
  session's real close and says "12:50 PM ET, a final one at 12:58" on a half day; Ava's note follows. New test in test/close-read.test.mjs (the
  half-day schedule minute by minute, the normal day unchanged, holiday, `kind` on the read, the record through settleCloseReads); the app
  closeReadRecords test now feeds a half day's pair. Rendered the Flow tab headlessly with tonight's real close-read.json + close-reads.json: card,
  both records (3:50 2/5, 3:58 2/8), shift block, no page errors; an offline `--once` cycle on fake-net ran clean. README (closing-read paragraph,
  test count 66), docs/LAB.md. App v61 (KN_VERSION, sw.js CACHE, index.html). Commit 7fcbcc0.
- State: 66 tests green, smoke clean; feed redispatched (run 45760761798, loop_minutes 330) after cancelling 45732098761; verified on its first
  cycle (cycle 0 on 7fcbcc0, fast 77/77, sweep 5071/5071, the 403s continue). Preview artifact republished (version 32). No backlog item taken —
  the half-day fix was the night's one change.
- Not verified: github.io (unreachable from here); the half-day reads live — Friday 11-27 should show a 12:50 call, a 12:58 final and a 13:03
  verdict (check Saturday's run: close-reads.json rows dated 2026-11-27 with `kind`); Wednesday's provisional 716.81 close against the official
  print, which settles on Friday's premarket quote.

### 2026-11-25 — scheduled run 13
- Checked: 64 tests and smoke green before changes. Feed loop in progress on `e7e601c` (run 45537923478, overnight cadence, cycle 95, index.json
  1.0 min old at 00:11 ET; fast 77/77 with 0 fails, sweep 5070/5070, 0 429s, symbols 11421/5070 optionable, macro hourly ok; the cancelled run
  before it is the 5.5-hour handoff). Tuesday was a session: close-read.json is the 15:58 read (v2, BUY B +47, $6.20B net on $32.19B core,
  $10.52B on $103.89B market, SPY 718.31 → 718.57 at 16:03, +0.036%, hit; the 15:50 read was BALANCED D −6, not judged; gamma stale as expected).
  Monday's two reads now carry `official: true` (722.51 vs the 722.31 print, verdicts unchanged) — the settle pass works on a live day. anomalies.json
  still 2026-11-19 (frozen, 9 A / 31 B). hist 77/77, oldest 6.28 days (weekly refresh due during 11-25). macro (EFFR 3.88% on 11-23, yields 4/4 with
  10y 4.904 vs prev 4.918, BLS Oct, `yoy13` 4.08) ok. breadth `day: 2026-11-24`, 67 points. scan 337 rows, `at` 11-19 (frozen); chainAt 126.8 h old,
  `fail` is the tier-B dozen `cb:*:http 403` + `b:ROKU` — the Cboe outage's sixth calendar day, no decision on the Backlog proposal yet (no new
  commits or issues from Edwin).
- Found: nothing broken. Two small things in the closing-read card: the record line and badge row covered the 3:50 calls only, while the 3:58 read is
  the one close-read.json carries and the alert fires on (tonight 3:50 calls 1/4, 3:58 calls 2/7 — a different picture); and the "Closing read
  resolved" notice said "from the 3:50 print" for a resolved 3:58 read.
- Improved (app): `closeReadRecords(reads)` builds hits per grade for each read time from close-reads.json (balanced reads not counted, grades A → D);
  the card's line reads "Record, judged on SPY's move from each read's print to the close — 3:50 calls 1/4 right (B 1/1 · C 0/3) · 3:58 calls 2/7
  right (A 0/2 · B 1/2 · C 1/3)" with a labelled badge row per read time; Ava's `close_read` gets `recordByRead`; the notice names the right print.
  New test in test/close-read.test.mjs (the real 11-24 shape, the 3:50 half equal to the feed's `closeReadRecord`). Rendered the Flow tab headlessly
  with tonight's real close-read.json + close-reads.json: both records, both rows and the "Provisional — judged on the 4:03 PM price…" note (last
  night's unverified item) all show, no page errors. README, docs/LAB.md test count 65. App v60 (KN_VERSION, sw.js CACHE, index.html). Commits
  7d3d274, 4b2c0eb (a space the first commit dropped from the notice text).
- State: 65 tests green, smoke clean; feed code unchanged, loop left running; preview artifact republished (version 31).
- Not verified: github.io (unreachable from here); the resolved notice text on a live 4:03 PM pass (unit-level only); the hist weekly refresh
  (due today — check tomorrow that the oldest age fell).

### 2026-11-24 — scheduled run 12
- Checked: 62 tests and smoke green before changes. Feed loop in progress on `e85250f` (run 45323549839, overnight cadence, cycle 54, index.json
  0.5 min old at 00:10 ET; fast 77/77 with 0 fails, sweep 5065/5065, 0 429s, symbols 11423/5065 optionable, macro hourly ok). Monday was a session:
  close-read.json is the 15:58 read (v2, SELL C −27, −$6.27B on $43.28B core, −$20.28B market, outcome resolved 16:03 SPY +0.07%, miss; the 15:50
  read was BUY C +27, also a miss — the call flipped between the reads, so the side-by-side block is live). anomalies.json still 2026-11-19 (frozen,
  9 A / 31 B). hist 77/77, oldest 5.3 days. macro (EFFR 3.88% on 11-20, yields 4/4 with 10y 4.918 vs prev 4.912, BLS Oct, `yoy13` 4.08) ok. breadth
  `day: 2026-11-23`, 67 points. scan 337 rows, `at` 11-19 (frozen); chainAt 102.8 h old, the `fail` list is the tier-B dozen `cb:*:http 403` + `b:ROKU`.
- Found 1 (feed): **the closing read's verdict used a pre-auction price.** Friday's reads were resolved at 16:03 against 687.52, but SPY's official
  close was 689.81 (Robinhood's settled close and Monday's `chartPreviousClose` agree) — Yahoo's price at 16:03 was still the last continuous trade on
  an expiration Friday with a big MOC print. Monday's 722.31 vs 722.29 official shows the usual gap is a cent or two; Friday's 0.33% is the case that
  matters. Verdicts did not flip this time (15:50 B still a hit at −0.53%, 15:58 A still a miss, now +0.37% instead of "flat").
- Fixed: `settleCloseReads(hist, prevClose, prevSession)` in close-read.mjs and `prevTradingDay()` in market-clock.mjs — once the SPY quote's chart
  is on a later session (the ET date of its `regT`), its `prev` is the settled close of the trading day before, and that day's reads are judged again,
  once (`outcome.official`, `settledAt`; the first verdict kept as `outcome.provisional` when the close moved ≥ 1¢; a read the 16:03 pass never
  resolved is judged there for the first time); the record is rebuilt and close-read.json carries it. `settleAgainstOfficialClose()` runs at the top of
  `closingRead()` each cycle, one pass per chart session. The card's Resolved line now ends "Provisional — judged on the 4:03 PM price…", "Official
  close." or "Official close 689.81; the 4:03 PM print was 687.52 (+0.04%)". Two new tests (the pure function on Friday's real numbers incl. the
  Thanksgiving skip, and the app note through vm); headless render of the card with both texts, no page errors; an offline one-minute loop on
  fake-net logged "closing read settled: 2026-11-20 × 2". README (closing-read paragraph, test count 64), docs/LAB.md. App v59 (KN_VERSION, sw.js
  CACHE, index.html). Commit 68c00a3.
- Found 2 (answered, decision pending): the source probe ran tonight (dispatch was allowed this time; run 45331499016) — the 403 is Cloudflare refusing
  non-browser request shapes, not the runner's IP: browser UA alone 403, browser UA + referer/origin/sec-fetch headers 200 with real chain data. Notification
  pushed with the two options; the Backlog proposal above carries the exact headers and the line to change. Not implemented on purpose (Edwin's call).
- State: 64 tests green, smoke clean; feed redispatched (run 45332949048, loop_minutes 330) after cancelling 45323549839; verified on its first cycle:
  close-reads.json shows Friday's two reads `official: true, close 689.81, provisional.close 687.52`, record unchanged 1/4. Preview artifact republished
  (version 30).
- Not verified: github.io (unreachable from here); the "Provisional" text on a live read before the next session's quote arrives (Tuesday's 4:03 PM
  read will show it until Wednesday's premarket quote); whether the browser-shaped headers keep working past one request (the probe fetched each URL once).

### 2026-11-23 — scheduled run 11
- Checked: 62 tests and smoke green before changes. Feed loop in progress on `aac813e` (run 45091046004, overnight cadence, cycle 198, index.json
  1.2 min old at 00:12 ET; fast 77/77 with 0 fails, sweep 5057/5057, 0 429s, symbols 11404/5057 optionable, macro hourly ok; the cancelled runs
  before it are the 5.5-hour handoffs). close-read.json still Friday's 15:58 read (v2, SELL A −100, outcome resolved; no session since).
  anomalies.json still dated 2026-11-19 (9 A / 31 B, XLP three times at most — frozen). hist 77/77, oldest 4.3 days. macro (EFFR 3.88% on
  11-19, yields 4/4 with 10y 4.912 vs prev 5.052, BLS Oct: CPI index 337.476, unemployment 4.1%, payrolls +165k; `yoy13` 4.08) ok. breadth
  `day: 2026-11-20`, 69 points. scan 337 rows, `at` 11-19 22:21 UTC; index.json `chainAt` inherited from it.
- Found: **the Cboe `http 403` chain outage is in its fourth calendar day** (78.8 hours since the last chain write; this overnight cycle's `fail`
  list is the tier-B dozen `cb:*:http 403` plus `b:ROKU`). Monday's session will run without chains unless something changes. Nothing else broken.
- Done: scripts/probe.mjs retargeted at the open question — the SPY chain URL fetched five ways (feed UA `Mozilla/5.0 (Kingnode)`, empty UA, curl,
  browser UA, browser UA + referer/origin/sec-fetch headers), plus `_SPX`, the intraday chart, the symbol directory and Yahoo as controls; the
  result records `server`/`cf-ray`/`x-cache`-style headers to name the WAF. Commit c60017f. **Not run:** dispatching a workflow (gh and the GitHub
  tool alike) was refused by this session's permission layer tonight, so the probe is waiting for one click in Actions ("source probe" → Run
  workflow); the backlog proposal above says how to read the result. The same refusal would have blocked a feed redispatch, so no feed-code
  change was attempted (the loop's own 5.5-hour handoff picks up `main` anyway, next around 01:15 ET).
- Backlog: the per-sector roll-up item now carries a concrete proposal (no sector map exists in the repo; the feed would have to fetch one).
- State: 62 tests green, smoke clean; app.html unchanged (still v58), no preview republish; feed loop left running.
- Not verified: github.io (unreachable from here); the probe result; in-progress job logs are not readable through the API, so chain counts
  for this cycle come from index.json's `fail` list rather than the log.

### 2026-11-22 — scheduled run 10
- Checked: 61 tests and smoke green before changes. Feed loop in progress on `552d45f` (run 44978894509, overnight cadence, cycle 12, closed phase,
  index.json 2.7 min old at 00:10 ET; fast 77/77 with 0 fails, sweep 5057/5057, 0 429s, symbols 11404/5057 optionable, macro hourly ok; the
  cancelled runs before it are the 5.5-hour handoffs). Sunday, so close-read.json is still Friday's 15:58 read (v2, $66.68B core total, $185.8B
  market, SELL A −100, outcome resolved; no session since). anomalies.json still dated 2026-11-19 (9 A / 31 B, XLP three times at most — frozen).
  hist 77/77, oldest 3.3 days. macro (EFFR 3.88% on 11-19, yields 4/4 with 10y 4.912 vs prev 5.052, BLS Oct, `yoy13` 4.08) ok. breadth
  `day: 2026-11-20`, 69 points. scan 337 rows, `at` 11-19 22:21 UTC; index.json `chainAt` inherited from it (seedFromScan working).
- Found: **the Cboe `http 403` chain outage continues** (89 of 89 chain requests refused this cycle, 54.8 hours since the last chain write);
  no new information on the cause from here. Nothing else broken. While checking: the Suspicious flow card still said "today's tape against each
  name's own 20-day baseline" over Thursday's items on a Sunday — only the small "Thu 5:21 PM" age label hinted otherwise, and Ava's `flow_alerts`
  presented the same items without a warning.
- Fixed (app): `anomalyStaleness(d, session)` compares anomalies.json's `date` with the session the live tape belongs to (`tapeSessionDate()`:
  today once a trading day has opened, otherwise the last trading day; 20 minutes of grace after the open so the first chain refresh is not
  called stale); when behind, the card header reads "the Thu, Nov 19 session's tape — no chain update since" (gold), the counts line carries the
  session date, and `flow_alerts` gets `stale`, `session` and a warning. Friday's file over Friday's session stays "today's". New test in
  test/feed-banner.test.mjs. Rendered the Flow tab headlessly with tonight's real anomalies.json (stale text) and the same file re-dated 11-20
  (normal text); no page errors. App v58 (KN_VERSION, sw.js CACHE, index.html). Commit b84a3ff.
- Docs (backlog item "keep README's feature list and test counts current"): README's test line now describes `npm test` (62 node tests, what
  CI actually runs — the math tests plus a syntax check) instead of "math, 14 cases"; the Suspicious flow paragraph mentions the session notice;
  docs/LAB.md test count 62. Same commit.
- State: 62 tests green, smoke clean; feed code unchanged, loop left running; preview artifact republished (version 29).
- Not verified: github.io (unreachable from here); the stale notice on the live site Monday if chains are still blocked (expected: "the Thu, Nov 19
  session's tape", 4 days behind, from 9:50 ET); whether the 403 is IP- or user-agent-based (cdn.cboe.com unreachable from this sandbox). The
  provider switch still needs a decision and a key in the repo's Actions secrets — see the proposal above.

### 2026-11-21 — scheduled run 9
- Checked: 59 tests and smoke green before changes. Feed loop in progress on `209bbdc` (run 44868655176, overnight cadence, index.json 9.5 min old
  at 00:10 ET — the run had just handed off, cycle 0; fast 77/77 with 0 fails, sweep 5056/5056, 0 429s, symbols 11404/5056 optionable, macro
  hourly ok). close-read.json is Friday's 15:58 read (v2, $66.68B core total, $185.8B market, SELL grade A −100, outcome resolved 16:03: SPY
  +0.04% from the 15:58 print, miss; the 15:50 read B −42 was a hit, SPY −0.86% into the close; record 1/3 on 15:50 calls). Friday was a −3.96%
  SPY session (715.84 → 687.52, breadth 434/2265) so the numbers are plausible. anomalies.json still dated 2026-11-19 (frozen by the outage).
  hist 77/77, oldest 2.3 days. macro (EFFR 3.88% on 11-19, yields 4/4 with 10y 4.912 vs prev 5.052, BLS Oct, `yoy13` 4.08) ok. breadth
  `day: 2026-11-20`, 69 points. scan 337 rows, `at` 11-19 22:21 UTC (frozen); levels-history 26 session days, no 11-20 row (no chains).
- Found: **the Cboe `http 403` chain outage is in its third calendar day** — 89 of 90 entries in `fail` are `c:*:http 403` / `cb:*:http 403`;
  Friday's whole session ran without a single chain, so scan, anomalies, levels-history and the per-symbol chains are all Thursday's.
  Consequence spotted in the closing read: Friday's 15:58 read applied Thursday's SPX 7176 book (flip, walls, "negative gamma, trends into the
  bell") to a tape 4% lower, and the negative-gamma 1.1× multiplier amplified the score. Notification pushed (provider decision needed).
- Fixed (feed + app): `computeCloseRead()` treats the SPX scan row as stale when its `at` is before today's open, or when its spot sits more than
  1.5% from the live SPX quote; the gamma factor is then `{stale, at, spot, reason}`, no multiplier applies, the read text says "SPX gamma not
  read (… — chains stale)" and the card's Gamma row shows "not read · chain read before today's open (chain from Nov 19, 5:23 PM ET)". New test
  in test/close-read.test.mjs (same book stamped today vs the previous afternoon: regime vs stale, the 1.1× difference in score, the spot-drift
  rule, an unstamped book near the tape still counts). README's factor table updated. App v57 (KN_VERSION, sw.js CACHE, index.html).
  Rendered the card headlessly with Friday's real close-read.json and a stale gamma: text and row correct, no page errors. Commit e2d0e8f.
- Improved (backlog): `seedFromScan(prev, now)` in snapshot.mjs — a restart keeps the rows under 26 hours old as before and now inherits
  scan.json's `at` as `chainAt` (a future-stamped write is ignored), so a run started inside a chain outage no longer publishes `chainAt: 0`.
  New test in test/math.test.mjs; an offline `--once` cycle on fake-net logged the inherited timestamp. Commit 3dd2ec5. Backlog item removed.
- State: 61 tests green, smoke clean; feed redispatched (run 44870254725, loop_minutes 330) after cancelling 44868655176; verified on its first
  cycle: index.json `chainAt` reads 2026-11-19 22:21:50Z (inherited), fast 77/77, sweep 5057/5057, the 403s continue. Preview artifact
  republished (version 28). docs/LAB.md test count 61.
- Not verified: github.io (unreachable from here); whether the 403 is IP- or user-agent-based (cdn.cboe.com is unreachable from this sandbox);
  the stale-gamma text on a live read needs the next session with chains still blocked, or none if the outage clears. The provider switch
  (Tradier sandbox / Polygon via `DATA_PROVIDER`) still needs a key in the repo's Actions secrets — see the proposal above.

### 2026-11-20 — scheduled run 8
- Checked: 58 tests and smoke green before changes. Feed loop in progress on `6b9ea6e` (run 44656036363, overnight cadence, cycle 162, index.json
  1.8 min old, fast 77/77 with 0 fails, sweep 5060/5060, 0 429s, symbols 11402/5060 optionable). close-read.json is Thursday's 15:58 read (v2, $42.00B
  core total, $98.2B market, SELL grade C −36, outcome resolved 16:03: SPY −0.05%, hit); close-reads.json holds both 11-19 reads (15:50 SELL C −38 →
  15:58 SELL C −36, same call) and the record is 0/2 on grade C. anomalies.json dated 2026-11-19 (9 A / 31 B, XLP three times at most). hist 77/77,
  oldest 1.28 days. macro (EFFR 3.88% on 11-18, yields 4/4 with 10y 5.052 vs prev 5.066, BLS Oct, `yoy13` 4.08) ok. breadth `day: 2026-11-19`, 70
  points. scan 337 rows; levels-history 26 session days, the 11-19 row has 15 columns for 356 symbols.
- Found: **every option-chain request has failed with `http 403` since 2026-11-19 17:21 ET** (run 44607570032 cycle 85 onward: the whole core batch
  `c:*:http 403`, every tier-B dozen `cb:*:http 403`; `chains 0` every cycle since). Quotes, bars, the market sweep (www.cboe.com symbol directory
  still answers), breadth and macro are unaffected, so the loop looks healthy while scan.json (22:21 UTC), the per-symbol chains, levels-history,
  anomalies and the closing read's gamma factor are frozen at Thursday's close. index.json's `chainAt` reads 0 because the current run started
  inside the outage. Cause not determinable from here: cdn.cboe.com is unreachable from this sandbox (proxy 403), so whether Cboe is refusing
  GitHub's runner IPs or the feed's user agent is unverified. Pushed a notification to Edwin.
- Fixed (app): `chainOutage(feed, lastChainAt)` reads index.json's `fail` list — ten or more chain misses in one cycle sharing one error, or most of
  the core batch — and `renderFeedBanner()` shows an "Option chains blocked" banner (what was refused, how many of how many, the last good chain
  write from scan.json's `at`, which parts of the screen are frozen and which are live) with "Switch provider" (docs/MARKET-DATA.md) and
  "Open Actions" links; the usual handful of misses (b:ROKU, a 429 or two, the rate-limit marker) stays silent. New test/feed-banner.test.mjs.
  Rendered headlessly with tonight's real index.json: banner text and links correct, hidden again with only `b:ROKU` in the list, no page errors.
- Fixed (workflow): data.yml passes `DATA_PROVIDER` / `TRADIER_ENV` (repo variables) and `TRADIER_TOKEN` / `POLYGON_KEY` (secrets) to
  snapshot.mjs, so the chain vendor can be switched without a code change; unset means cboe, exactly as before. docs/MARKET-DATA.md explains the
  switch; README's index.json line mentions the new banner; docs/LAB.md test count 59. App v56 (KN_VERSION, sw.js CACHE, index.html). Commit 3fe6c46.
- State: 59 tests green, smoke clean; scripts/*.mjs unchanged, so the loop was left running (the workflow-file change applies at the next handoff);
  preview artifact republished (version 27).
- Not verified: github.io (unreachable from here); whether the 403 clears on its own, and the banner on the live site during Friday's session.
  Backlog item skipped in favour of the outage work.

### 2026-11-19 — scheduled run 7
- Checked: 57 tests and smoke green before changes. Feed loop in progress on `a634fdf` (run 44455316566, overnight cadence, cycle 54, index.json
  0.3 min old, fast 77/77 with 0 fails, sweep 5058/5058, 0 429s; `fail` carries only `b:ROKU`). close-read.json is Wednesday's 15:58 read (v2,
  $29.80B core total, $92.9B market, BUY grade C +40, outcome resolved at 16:03: SPY −0.15%, wrong call); close-reads.json holds both 11-18 reads
  (15:50 BALANCED D −7 → 15:58 BUY C +40) — the first live session where the call changed, so the 3:50/3:58 side-by-side block from 11-17 is now
  exercised on real data: `closeReadShift` on the real pair lists Breadth −20→+18, Indexes +9→+46, Whole market −12→+22, Core flow −3→+30 (dScore +47).
  anomalies.json dated 2026-11-18 (4 A / 29 B / 7 C, no symbol more than twice). hist 77/77, oldest 0.28 days — the weekly refresh ran on 11-18 as
  expected. macro (EFFR 3.88% on 11-17, yields 4/4 with 10y 5.07 vs prev 5.10, BLS Oct, `yoy13` 4.08) ok. breadth `day: 2026-11-18`, 70 points
  09:34–16:08. scan 316 rows (core 77 + tier B 150 + extras); levels-history 25 session days, the 11-18 row has 15 columns for 367 symbols.
- Found: nothing broken. Took the backlog item "tag/project field on journal entries and a filter chip row".
- Improved: `labParseTags()` (lower-case, spaces → hyphens, `#` stripped, deduped, at most 8 tags of 24 chars), `labTagCounts()` (chip row order:
  most used first) and `labJournalFilter()` (tag and free text together; the text search reads tags too) in app.html. The save card has a tag input
  with a datalist of the tags in use; the journal list a chip row ("All · n", each tag with its count, click to toggle), tags as badges under each
  title (click one to filter) and an Add/Edit tags button on the entry card. Ava's `lab_journal` takes `tag` and lists the tags in use; `lab_save`
  takes `tags`. Entries saved before tags existed keep working untagged. New test in test/lab.test.mjs. App v55 (KN_VERSION, sw.js CACHE,
  index.html); README and docs/LAB.md updated (milestone 2 "tags/projects" marked done). Commit cd435d4. Drove the Lab → Research journal view
  headlessly with three seeded entries: chip row, toggle, badge click, search-over-tags and the entry card all behave, no page errors.
- State: 58 tests green, smoke clean; feed code unchanged, loop left running; preview artifact republished (version 26).
- Not verified: github.io (unreachable from here); the datalist suggestions and the prompt()-based tag editor were exercised only through the
  headless DOM, not by hand.

### 2026-11-18 — scheduled run 6
- Checked: 56 tests and smoke green before changes. Feed loop in progress on `da29dd6` (run 44210647051, overnight cadence, cycle 193, index.json
  under a minute old, fast 77/77 with 0 fails, sweep 5059/5059, 0 429s; `fail` carries only `b:ROKU`, the usual tier-B miss). close-read.json is
  Tuesday's 15:58 read (v2, $34.88B core total, $88.9B market, BALANCED grade D +9, outcome resolved at 16:03: SPY +0.18%); close-reads.json holds
  both 11-17 reads (15:50 D −1 and 15:58 D +9 — same call, so the 11-17 side-by-side block correctly stays hidden). anomalies.json dated 2026-11-17
  (2 A / 30 B / 8 C, BAC three times at most). hist 77/77, oldest 6.3 days — the weekly refresh (`maxAgeDays` 7, 40 per cycle) is due during
  11-18; check tomorrow that the oldest age fell. macro (EFFR 3.88% on 11-16, yields 4/4, BLS Oct, `yoy13` 4.08) ok. breadth `day: 2026-11-17`,
  66 points 09:34–16:00. scan 332 rows (core 77 + tier B 150 + extras); levels-history 24 session days, the 11-17 row has 15 columns for 374 symbols.
- Found: nothing broken. Took the backlog item "compare to buy-and-hold of the same names".
- Improved: `universeCurve()` / `curveSummary()` in scripts/lab.mjs — an equal slice of the capital in every name the strategy traded, bought at its
  first close in range (a slice sits in cash until its name prints), held to the end; `backtest()` returns `names` on the strategy's calendar and
  `metrics.names {totalReturn, cagr, maxDD, n}`. The KPI header's Total-return cell shows "SPY +6% · the 2 names held +4%", the split-chart note
  and a new "vs holding the same names" statistics line carry the CAGR and drawdown, and Ava's summary gets `sameNamesBuyAndHold`. New test in
  test/lab.test.mjs (pair that doubles/halves, a late name in cash, a name without bars left out of the split, the engine's curve equal to the
  helper's). App v54 (KN_VERSION, sw.js CACHE, index.html); README and docs/LAB.md test counts updated. Commit c8c89b2. Rendered the results card
  headlessly with synthetic bars: the new text appears, no page errors.
- State: 57 tests green, smoke clean; feed code unchanged, loop left running; preview artifact republished (version 25).
- Not verified: github.io (unreachable from here); the names line on a real ten-year run needs the browser with the data branch — covered by the unit
  test and the headless render only; the hist weekly refresh has not run yet tonight.

### 2026-11-17 — scheduled run 5
- Checked: 55 tests and smoke green before changes. Feed loop in progress on `adae753` (run 44007143054, overnight cadence, cycle 100, index.json
  1 min old, fast 77/77 with 0 fails, sweep 5055/5055, 0 429s; `fail` carries `b:ROKU` again plus two tier-B 429s — the overnight pace, transient).
  close-read.json is Monday's 15:58 read (v2, $34.86B core total, $90.2B market, outcome resolved at 16:03: SPY +0.1%, balanced/not judged).
  anomalies.json dated 2026-11-16 (3 A / 29 B / 8 C, no symbol more than twice). hist 77/77, oldest 5.3 days (weekly refresh due ~11-18). macro
  (EFFR 3.88% on 11-13, yields 4/4, BLS Oct, `yoy13` 4.08 from 2025-09) ok. breadth `day: 2026-11-16` with 70 points 09:34–16:05 — the Monday
  session reset works. scan 330 rows (core 77 + tier B 150 + Monday's extras). levels-history: the 11-16 row has 15 columns (cDeep/pDeep) for
  331 symbols and the `cols` header now lists 15 names — both items deferred from 11-14/11-16 are verified.
- Found: nothing broken. Took the backlog item "3:50 and 3:58 side by side": close-reads.json already holds both reads of a session.
- Improved: new `closeReadShift(first, last)` in app.html pairs the day's 15:50 read with the 15:58 when side or grade changed and lists each
  scored factor (core flow, whole market, indexes, breadth) that moved 5+ points, biggest first; the card shows the two reads as small cells with
  an arrow and a one-line "what moved" under them. Same call → nothing extra. New test in test/close-read.test.mjs (reads the function out of
  app.html through vm; the vm-realm arrays need `Array.from`/spread before deepEqual). App v53 (KN_VERSION, sw.js CACHE, index.html); README
  closing-read paragraph updated. Commit f25ec2a. Rendered the card headlessly with a synthetic 3:50 B(+42) → 3:58 D(+5) pair to check the layout.
- State: 56 tests green, smoke clean; feed code unchanged, so the loop was left running; preview artifact republished (version 24).
- Note for future runs: the clone sits on a detached HEAD after `git pull --ff-only origin main`, so `git push origin main` pushes the stale local
  branch and is rejected — `git branch -f main HEAD && git checkout main` first, then push.
- Not verified: github.io (unreachable from here); the side-by-side block needs a session where the 3:58 call differs from the 3:50 one to be seen
  live — covered by the unit test and the headless render only.

### 2026-11-16 — scheduled run 4
- Checked: 54 tests and smoke green before changes. Feed loop in progress on `b97aa15` (run 43795445951, overnight cadence, cycle 95, index.json
  1.3 min old, fast 77/77 with 0 fails, sweep 5057/5057, 0 429s; one tier-B bar miss `b:ROKU` this cycle, transient). close-read.json still Friday's
  15:58 read (v2, billions, outcome resolved) — no session since. anomalies.json dated 2026-11-13 (4 A / 26 B / 10 C, no symbol more than twice).
  hist 77/77, oldest 4.3 days; macro (EFFR 3.88% on 11-12, yields 4/4, BLS Oct) ok; breadth `day: 2026-11-13` with a one-point series — the 11-15
  session-keying fix holding over the weekend; scan 228 rows = core 77 + tier B 150 + 1; levels-history 22 session days, no weekend rows.
- Found: nothing broken. Took the CPI backlog item instead: CPI y/y showed a dash because BLS never published October 2025 CPI (shutdown gap) and
  the comparison is by exact calendar month.
- Improved: `blsSeriesToReadings()` keeps `yoy`/`coreYoy` null when the prior-year month is missing (a 13-month change is never passed off as y/y)
  and adds `yoy13`/`yoyFrom` (and `coreYoy13`/`coreYoyFrom`) from the month before; the Macro/Calendar readings line prints "CPI +4.1% over
  13 mo vs Sep 2025 … · prior-year month never published" and goes back to plain y/y on its own once the 2026-11 print lands. New test in
  test/macro.test.mjs; README line updated. App v52 (KN_VERSION, sw.js CACHE, index.html). Commit df79641.
- State: 55 tests green, smoke clean; feed redispatched (run 43808963701, loop_minutes 330) after cancelling 43795445951; verified on its first
  cycle: macro.json carries `yoy13: 4.08, yoyFrom: 2025-09` (core 2.87). Preview artifact republished (version 23).
- Not verified: github.io (unreachable from here); the levels-history 15-column row (cDeep/pDeep) and the Monday breadth-series reset still
  need a trading day — check the 11-16 row and breadth `day` tomorrow night. The levels-history `cols` header still reads 12 names until the
  open rewrites the file (the write path returns early while closed) — expected, not a bug.

### 2026-11-15 — scheduled run 3
- Checked: 53 tests and smoke green before changes. Feed loop in progress on `d836ff0` (run 43670840096, overnight cadence, index.json 3 min old,
  fast 77/77 with 0 fails, sweep 5057/5057, 0 429s; the "cancelled" runs before it are the designed 5.5-hour handoffs). close-read.json is
  still Friday's 15:58 read (v2, billions, outcome resolved) — no session since. anomalies.json dated 2026-11-13 (session-keyed, 4 A / 30 B / 6 C);
  COP is down from a 50×+ A surge to 4.2× with $305M of $324M set aside as deep-ITM — the 11-14 split is working on tier B too. hist 77/77,
  oldest 3.3 days; macro (EFFR 3.88% on 11-12, yields 4/4 with prev one session back, BLS Oct) ok; scan 228 rows = core 77 + tier B 150 + 1;
  levels-history 22 session days, no weekend rows.
- Found: breadth.json said `day: 2026-11-14` (a Saturday) with a 4-point flat series — the series was keyed by the ET calendar date, so weekend
  heartbeat sweeps formed a "day" of their own, and Monday's 00:00–09:30 sweeps of Friday's closes would have put ~57 flat points in front of
  the open, squeezing the real session into the right part of the breadth spark.
- Fixed: `computeBreadth()` keys the series by `sessionDate()` and records a point while the market trades plus one on the first sweep after
  the close (the 20-hour window is gone — a session's series now lives until the next open). New test/breadth.test.mjs. Commit 82c1bc0.
- State: 54 tests green, smoke clean; app unchanged (v51); feed redispatched (run 43680207318, loop_minutes 330) after cancelling 43670840096;
  verified on its first cycle: breadth.json now reads `day: 2026-11-13` with a one-point series.
- Not verified: github.io (unreachable from here); the levels-history 15-column row (cDeep/pDeep) still needs a trading day — check the 11-16 row
  tomorrow; the Monday-open series reset is covered by the unit test only. Backlog untouched.

### 2026-11-14 — scheduled run 2
- Checked: 51 tests and smoke green before changes. Feed loop in progress on `4caa3fd` (run 43549567265, overnight cadence, index.json 2 min old,
  sweep 5053/5053, 0 429s in the fast loop; tier-B chains hit 429 after 74 — expected at the overnight pace); close-read.json is Friday's 15:58 read
  in billions (v2: $6.68B net on $27.36B, grade B, outcome resolved 16:03, flat) — the trillions bug from 11-12 is confirmed fixed; macro (EFFR,
  yields 4/4 with prev now one session back, BLS) ok; breadth 1461/1287; scan 328 rows; hist 77/77, oldest 2.3 days.
- Found: anomalies.json graded XOM, COP, MMM, SO and BIL as A-grade premium surges (50–134× pace, 0% puts). All were the dividend-capture trade
  the day before an ex-dividend date — tens of thousands of |delta| ≥ 0.9 calls (XOM: 18k of the Nov-20 155C alone), a financing trade with no view.
- Fixed: the scan row now carries `cDeep`/`pDeep` (deep-ITM premium, via a new exported `chainPremium()`), the levels history records them at
  indexes 13/14, and surge, skew and the 20-day baselines measure the premium outside that bucket. Items keep the day's whole premium in `prem`
  and say how much was set aside (`deep`, and in the text when ≥ 25%). ANOMALIES_VERSION 2. Rows written before the split count whole, so
  baselines run a little high for up to 20 sessions — conservative. README updated. Commit 2eb5976.
- State: 53 tests green, smoke clean; app unchanged (v51). Feed redispatched (run 43561108504, loop_minutes 330) after cancelling 43549567265.
  Verified on the new run's first cycle: XOM's row shows cDeep $948M of $963M and XOM is off the anomaly list; COP/MMM/SO/BIL are tier-B rows
  still from the old build (tier B refreshes every 6 h while closed) and clear as those chains roll.
- Observed, not changed: CPI `yoy`/`coreYoy` are null because BLS never published October 2025 CPI (shutdown gap) and the comparison is by exact
  calendar month — correct behaviour, but the Macro tab shows no CPI yoy until the 2026-11 print. Backlog: consider a labelled 13-month fallback.
- Not verified: github.io (unreachable from here); the levels-history write path for cDeep/pDeep only runs on a trading day (Saturday tonight) —
  covered by the unit test, check the 11-16 row has 15 columns tomorrow.

### 2026-11-13 — scheduled run 1
- Checked: 50 tests and smoke green before changes. Feed loop in progress on `ad00524` (run 43356383650, overnight cadence, 0 fails,
  0 429s); index.json fresh; sweep 5056/5056; breadth, scan (351 rows), macro (BLS/NY Fed/yields ok) and hist (77/77, oldest 1.3 days) all
  sane; anomalies 14 A / 26 B, no symbol dominating. close-read.json still shows the 11-12 15:58 read in trillions (`v:1`): that read was
  produced before the 16:37 ET fix landed; Friday's read is the first on the fixed code — verify tomorrow night.
- Fixed: `levels-history.json` recorded a row under every calendar date, so each Saturday and Sunday (and any holiday) became a "session"
  duplicating Friday — tripling Fridays in the anomaly baselines and handing the expected-move scorecard and IV percentile free zero-move
  rows. New `sessionDate()` in market-clock.mjs; the levels history now writes only from the open through midnight ET of a trading day and
  purges the weekend rows it already holds; the anomaly pass keys, dates and baselines by session, so nothing re-fires as "new" at midnight.
- Fixed: macro yields' `*Prev` came from Yahoo's `chartPreviousClose` on a 5-day range — the close before the range, so a week's move read as a
  day's (10y 5.10 vs "prev" 4.86). Prev is now the bar before the last in the daily series.
- State: 51 tests green, smoke clean; app unchanged (v51); feed redispatched (run 43371067156, loop_minutes 330) and verified writing:
  the levels history dropped its 8 weekend rows (30 → 22 days), anomalies.json is dated 2026-11-12 with the old keys. The `2026-11-13` row
  the old build wrote at 00:11 ET still holds Thursday's chains until the open overwrites it. Commits 4639ab6, 1a1a359. Backlog untouched.
- Not verified: github.io (unreachable from here); live Yahoo responses (403 from this sandbox) — the yields fix is covered by the fake upstream only.

### 2026-11-12 — manual, before the first scheduled run
- Fixed: the closing read counted SPX/NDX pseudo-volume as dollar flow and reported trillions; indexes are now excluded and a
  test covers it (CLOSE_READ_VERSION 2). Feed redispatched.
- State: 50 tests green, smoke clean; app v51; feed loop running; ten-year history at 77+ symbols and climbing.
