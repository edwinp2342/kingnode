// Feed health check: the nightly maintenance run's step 3 (docs/MAINTENANCE.md) as one command, so the checks are the same every night
// and anyone can run them by hand.   `node scripts/health.mjs` reads the data branch over raw.githubusercontent (DATA_DIR=<local copy>
// reads files instead) and the feed workflow through `gh run list` (NO_RUNS=1 skips it); it prints one line per check and exits 1 when
// something is red. `assessHealth()` and `assessRuns()` are pure and tested.
import { etNow, isTradingDay, sessionDate, sessionCloseMin, prevTradingDay, NYSE_HOLIDAYS, NYSE_HALF_DAYS } from "./market-clock.mjs";
import { feedAge, feedIsStale } from "./watchdog.mjs";

export const FILES = ["index.json", "quotes.json", "close-read.json", "close-reads.json", "anomalies.json", "hist/index.json", "macro.json", "breadth.json", "scan.json"];
const MIN = 60000, HOUR = 3600e3, DAY = 86400e3;
const ago = (t, now) => { const m = (now - t) / MIN; return m < 90 ? `${m.toFixed(1)} min ago` : m < 48 * 60 ? `${(m / 60).toFixed(1)} h ago` : `${(m / 1440).toFixed(1)} d ago`; };
const billions = v => typeof v === "number" && v >= 1e8 && v < 1e12; // flow totals: hundreds of millions to under a trillion
const ymd = t => new Date(t).toISOString().slice(0, 10);

// files: { "index.json": object|null, ... } — a missing or unparsable file is null.   Returns [{ name, ok, note }] in the order checked;
// ok is true (green), false (red) or null (a note, nothing to judge).
export function assessHealth(files, now = Date.now()) {
  const out = [], check = (name, ok, note) => out.push({ name, ok, note });
  const et = etNow(new Date(now)), session = sessionDate(et);
  const onSession = isTradingDay(et.date, et.dow), closeMin = sessionCloseMin(session);
  // index.json: the loop wrote within its own cadence, the fast tick and the sweep are clean
  const idx = files["index.json"];
  if (!idx) check("index", false, "index.json missing or unreadable");
  else {
    const a = feedAge(idx, now), stale = feedIsStale(idx, now);
    check("index", !stale, `${idx.phase || "?"} · cycle ${idx.cycle ?? "?"} · wrote ${ago(a.at, now)} (stale after ${a.staleAfter} min at this cadence) · run ${idx.run || "?"}`);
    if (idx.fast) { // a name without bars is named (quotes.json carries the tick's quotes and the bars it got): Yahoo's 1d chart is empty for an index now and then on a closed day (VIX, 2026-12-26)
      const q = files["quotes.json"], noBars = idx.fast.bars != null && idx.fast.bars < idx.fast.n && Array.isArray(q?.quotes) ? q.quotes.filter(x => !q.bars?.[x.symbol]).map(x => x.symbol) : [];
      check("fast", !(idx.fast.nFail > 0) && !(idx.fast.r429 > 0), `${idx.fast.bars ?? idx.fast.n}/${idx.fast.n} bars · ${idx.fast.nFail || 0} fails · ${idx.fast.r429 || 0}× 429${noBars.length ? ` · no bars: ${noBars.slice(0, 6).join(", ")}${noBars.length > 6 ? ` +${noBars.length - 6}` : ""}` : ""}`); }
    if (idx.sweep) check("sweep", idx.sweep.ok === idx.sweep.n && !(idx.sweep.r429 > 0), `${idx.sweep.ok}/${idx.sweep.n} · ${(idx.sweep.ms / 1000).toFixed(0)} s · ${ago(idx.sweep.at, now)}`);
    if (idx.push) check("push", !(idx.push.lastMs > 60000), `${(idx.push.lastMs / 1000).toFixed(1)} s · ${idx.push.slow || 0} slow of ${idx.push.n}`);
    const fails = Array.isArray(idx.fail) ? idx.fail : [];
    const chain403 = fails.filter(f => /^cb?:.*http 403/.test(f)).length;
    if (fails.length) check("fail", null, `${fails.length} entries${chain403 ? ` · ${chain403} chain 403s (the Cboe block)` : ""}${fails.length > chain403 ? ` · other: ${fails.filter(f => !/^cb?:.*http 403/.test(f)).slice(0, 4).join(", ")}` : ""}`);
    if (idx.chainAt) check("chain", null, `chainAt ${ago(idx.chainAt, now)}`);
  }
  // close-read.json: the last session's read, in billions, judged once 16:03 ET (13:03 on a half day) has passed. Before the session's
  // first read lands (15:50, or 12:50 on a half day) the file is still the previous session's, so that is the read expected until then
  const cr = files["close-read.json"];
  if (!cr) check("close-read", false, "close-read.json missing or unreadable");
  else {
    const beforeFirstRead = onSession && et.date === session && et.min < closeMin - 10;
    const expected = beforeFirstRead ? prevTradingDay(session) : session;
    const fresh = cr.date === expected, total = cr.factors?.flow?.total, mkt = cr.factors?.market?.total;
    const pastResolve = et.date > session || (et.date === session && et.min >= closeMin + 3);
    const judged = !!cr.outcome || cr.side === "BALANCED";
    const ok = fresh && billions(total) && (mkt == null || billions(mkt)) && (!pastResolve || judged || !onSession);
    check("close-read", ok, `${cr.date} ${cr.label} ${cr.side} ${cr.grade} ${cr.score > 0 ? "+" : ""}${cr.score} · core $${(total / 1e9).toFixed(2)}B · market $${(mkt / 1e9).toFixed(2)}B${fresh ? "" : ` · not the ${expected} session's`}${!billions(total) ? " · flow total not in billions" : ""}${cr.outcome ? ` · ${cr.outcome.hit == null ? "unjudged" : cr.outcome.hit ? "hit" : "miss"}${cr.outcome.official ? " (official)" : " (provisional)"}` : pastResolve && !judged ? " · NOT RESOLVED after the close" : ""}`);
  }
  const crs = files["close-reads.json"];
  if (crs?.record?.all) check("record", null, `${crs.reads?.length ?? "?"} reads · ${crs.record.all.hits}/${crs.record.all.n}${Object.entries(crs.record.byGrade || {}).map(([g, r]) => ` · ${g} ${r.hits}/${r.n}`).join("")}`);
  // the newest session's call and final must be two reads: built from different tapes (flow total and breadth stamp), the call written
  // first. On 2026-12-28 a stale clock rebuilt the 15:50 call after the 15:58 final and both came out identical; every other check was
  // green (run 47 found it by reading the numbers). A call the feed marks `rebuilt` (the 15:50 tick missed) is expected to match
  if (Array.isArray(crs?.reads)) {
    const last = crs.reads.filter(Boolean).reduce((d, r) => (r.date > d ? r.date : d), "");
    const call = crs.reads.find(r => r?.date === last && r.kind === "call"), fin = crs.reads.find(r => r?.date === last && r.kind === "final");
    if (call && fin) {
      const tape = r => r.factors?.flow?.total != null ? `${r.factors.flow.total}|${r.factors.market?.total}|${r.factors.breadth?.at}` : null;
      const twins = tape(call) != null && tape(call) === tape(fin), late = call.at != null && fin.at != null && call.at >= fin.at;
      const bad = !call.rebuilt && (twins || late);
      check("pair", !bad, `${last} ${call.label} ${call.side} ${call.score > 0 ? "+" : ""}${call.score} / ${fin.label} ${fin.side} ${fin.score > 0 ? "+" : ""}${fin.score}${call.rebuilt ? " · call marked rebuilt" : ""}${!call.rebuilt && twins ? " · SAME TAPE (call rebuilt from the final's data)" : ""}${!call.rebuilt && late ? " · call written after the final" : ""}`);
    }
  }
  // the official settle: a session's reads are judged again against SPY's settled close once the next session's chart is open (09:30 ET,
  // settleAgainstOfficialClose in snapshot.mjs). An hour after that open, a read of the session before still provisional — or never
  // judged at all — means the settle pass is not running (the nightly entries used to verify this by hand, "owed Monday 09:30")
  if (Array.isArray(crs?.reads)) {
    const lastOpen = onSession && et.min >= 10 * 60 + 30 ? et.date : prevTradingDay(et.date), due = lastOpen ? prevTradingDay(lastOpen) : null;
    const reads = crs.reads.filter(r => r && r.date === due), late = reads.filter(r => !r.outcome?.official);
    if (!due || !reads.length) check("settle", null, `no reads dated ${due || "?"} to settle`);
    else check("settle", late.length === 0, `${due} × ${reads.length}${late.length ? ` · ${late.length} still ${late.some(r => !r.outcome) ? "unjudged" : "provisional"} after the ${lastOpen} open` : ` official (${[...new Set(reads.map(r => r.outcome.src || "?"))].join(", ")})`}`);
  }
  // anomalies.json: a sane count, no symbol dominating
  const an = files["anomalies.json"];
  if (!an) check("anomalies", false, "anomalies.json missing or unreadable");
  else {
    const items = an.items || [], bySym = {}; for (const i of items) bySym[i.sym] = (bySym[i.sym] || 0) + 1;
    const top = Object.entries(bySym).sort((a, b) => b[1] - a[1])[0];
    const dominated = top && items.length >= 8 && top[1] > items.length / 4;
    check("anomalies", items.length <= 400 && !dominated, `${an.date} · ${items.length} items · ${an.counts ? `A ${an.counts.A} B ${an.counts.B} C ${an.counts.C}` : ""}${top ? ` · top ${top[0]} ×${top[1]}` : ""}${dominated ? " · one symbol dominates" : ""}`);
  }
  // hist/index.json: every core name present, none older than 7 days
  const h = files["hist/index.json"];
  if (!h) check("hist", false, "hist/index.json missing or unreadable");
  else {
    const syms = Object.entries(h.syms || {}), oldest = syms.reduce((m, [s, v]) => (v.at || 0) < (m.at || Infinity) ? { s, at: v.at || 0 } : m, {});
    const ageD = oldest.at ? (now - oldest.at) / DAY : Infinity, have = idx?.history?.have, total = idx?.history?.total;
    check("hist", syms.length > 0 && ageD < 7 && (have == null || have === total), `${syms.length} names${have != null ? ` · ${have}/${total}` : ""} · oldest ${oldest.s || "—"} ${ageD.toFixed(2)} d`);
  }
  // macro.json: readings dated this month or last, every source ok
  const m = files["macro.json"];
  if (!m) check("macro", false, "macro.json missing or unreadable");
  else {
    const src = Object.entries(m.sources || {}), bad = src.filter(([, v]) => !/^(ok|static)/.test(String(v)));
    const period = m.data?.cpi?.period, lastMonths = [0, 1, 2].map(i => { const d = new Date(now); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); return d.toISOString().slice(0, 7); });
    const recent = !period || lastMonths.includes(period);
    check("macro", bad.length === 0 && recent && now - (m.at || 0) < 3 * HOUR, `wrote ${ago(m.at || 0, now)} · ${src.map(([k, v]) => `${k}: ${v}`).join(" · ")}${period ? ` · cpi ${period}` : ""}${recent ? "" : " · readings stale"}`);
  }
  // breadth.json: the last session's day, a full market's worth of names
  const b = files["breadth.json"];
  if (!b) check("breadth", false, "breadth.json missing or unreadable");
  else check("breadth", b.day === session && b.adv + b.dec > 1000, `day ${b.day} · ${b.adv} up / ${b.dec} down · ${b.above50}% above the 50-day · ${ago(b.at, now)}${b.day === session ? "" : ` · not the ${session} session's`}`);
  // scan.json: rows for the whole chain list (its `at` follows the chain, frozen while Cboe blocks)
  const s = files["scan.json"];
  if (!s) check("scan", false, "scan.json missing or unreadable");
  else { // rows outlive the tier-B list they were picked under (the list is re-picked from the sweep), so the test is coverage, not an exact count
    const rows = s.rows || {}, n = Object.keys(rows).length, list = v => Array.isArray(v) ? v : [];
    const missing = [...list(s.core), ...list(s.tierB)].filter(x => !rows[x]), extra = n - (list(s.core).length + list(s.tierB).length - missing.length);
    check("scan", n > 0 && missing.length === 0, `${n} rows · ${list(s.core).length} core + ${list(s.tierB).length} tier B${extra > 0 ? ` + ${extra} carried from earlier tier-B lists` : ""}${missing.length ? ` · MISSING ${missing.slice(0, 6).join(", ")}${missing.length > 6 ? "…" : ""}` : ""} · at ${ymd(s.at)} (${ago(s.at, now)})`); }
  // the NYSE calendar is a hand-kept list (scripts/market-clock.mjs, copied in app.html): past its last date every weekday is a session to
  // the feed and the app, so next year's holidays must go in before the list runs out — red inside 90 days
  const cal = calendarRunway([...NYSE_HOLIDAYS, ...NYSE_HALF_DAYS], now);
  check("calendar", cal.ok, cal.note);
  return out;
}

// The feed workflow, from `gh run list --workflow=data.yml --json databaseId,status,conclusion,event,createdAt` (newest first): one loop
// (a `workflow_dispatch` run) in progress — the one index.json names, or a successor whose first write has not landed yet — and the
// dispatched runs not failing in a loop (a handoff ends `cancelled` or, when the 5.5 hours ran out first, `success`; `failure` means the
// runner was lost or the code threw). The hourly `schedule` runs are the watchdog: its last tick should have succeeded.
export function assessRuns(runs, idx, now = Date.now()) {
  const out = [], check = (name, ok, note) => out.push({ name, ok, note });
  if (!Array.isArray(runs)) { check("runs", null, "feed workflow not checked (gh run list unavailable)"); return out; }
  const loops = runs.filter(r => r.event === "workflow_dispatch"), live = loops.filter(r => r.status === "in_progress" || r.status === "queued");
  const done = loops.filter(r => r.status === "completed"), recent = done.slice(0, 3), failed = recent.filter(r => r.conclusion === "failure");
  const named = idx?.run ? String(idx.run) : null, liveIds = live.map(r => String(r.databaseId));
  const since = r => r.createdAt ? ago(Date.parse(r.createdAt), now) : "?";
  const liveNote = live.length === 0 ? "NO LOOP RUNNING" : live.map(r => `${r.databaseId} ${r.status} (dispatched ${since(r)})`).join(" + ");
  const nameNote = named && live.length && !liveIds.includes(named) ? ` · index.json names ${named}, not a live run` : "";
  const failNote = failed.length ? ` · ${failed.length} of the last ${recent.length} loops ended in failure (${failed.map(r => r.databaseId).join(", ")})` : "";
  check("runs", live.length > 0 && failed.length < 2, `${liveNote}${live.length > 1 ? " · two loops at once (a handoff in progress?)" : ""}${nameNote}${failNote}${recent.length ? ` · last loops ${recent.map(r => r.conclusion || r.status).join(", ")}` : ""}`);
  const tick = runs.find(r => r.event === "schedule" && r.status === "completed");
  if (tick) check("watchdog", tick.conclusion === "success", `last tick ${since(tick)} · ${tick.conclusion}`);
  return out;
}

// dates: the listed holiday and half-day dates (YYYY-MM-DD).   { ok, last, days, note } — ok while more than 90 days remain
export function calendarRunway(dates, now = Date.now()) {
  const last = [...dates].sort().at(-1), days = last ? Math.floor((Date.parse(last + "T12:00:00Z") - now) / DAY) : -1, ok = days > 90;
  return { ok, last, days, note: last ? `NYSE holidays listed through ${last} (${days} d)${ok ? "" : " · add next year's dates to scripts/market-clock.mjs and app.html"}` : "no NYSE holidays listed" };
}
export function formatHealth(rows) { return rows.map(r => `${r.ok === true ? "ok  " : r.ok === false ? "RED " : "    "} ${r.name.padEnd(11)} ${r.note}`).join("\n"); }

if (process.argv[1] && /health\.mjs$/.test(process.argv[1])) {
  const { readFile } = await import("node:fs/promises");
  const dir = process.env.DATA_DIR, base = process.env.DATA_BASE || "https://raw.githubusercontent.com/edwinp2342/kingnode/data/";
  const files = {};
  for (const f of FILES) {
    try {
      if (dir) files[f] = JSON.parse(await readFile(`${dir}/${f}`, "utf8"));
      else { const r = await fetch(`${base}${f}?x=${Date.now()}`, { signal: AbortSignal.timeout(20000) }); files[f] = r.ok ? await r.json() : null; }
    } catch { files[f] = null; }
  }
  const rows = assessHealth(files);
  if (!process.env.NO_RUNS) {
    let runs = null;
    try {
      const { execFileSync } = await import("node:child_process");
      runs = JSON.parse(execFileSync("gh", ["run", "list", "--workflow=data.yml", "--limit", "8", "--json", "databaseId,status,conclusion,event,createdAt"], { encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "ignore"] }));
    } catch { runs = null; }
    rows.push(...assessRuns(runs, files["index.json"]));
  }
  console.log(formatHealth(rows));
  process.exit(rows.some(r => r.ok === false) ? 1 : 0);
}
