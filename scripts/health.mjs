// Feed health check: the nightly maintenance run's step 3 (docs/MAINTENANCE.md) as one command, so the checks are the same every night
// and anyone can run them by hand.   `node scripts/health.mjs` reads the data branch over raw.githubusercontent (DATA_DIR=<local copy>
// reads files instead); it prints one line per check and exits 1 when something is red. `assessHealth()` is pure and tested.
import { etNow, isTradingDay, sessionDate, sessionCloseMin } from "./market-clock.mjs";
import { feedAge, feedIsStale } from "./watchdog.mjs";

export const FILES = ["index.json", "close-read.json", "close-reads.json", "anomalies.json", "hist/index.json", "macro.json", "breadth.json", "scan.json"];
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
    if (idx.fast) check("fast", !(idx.fast.nFail > 0) && !(idx.fast.r429 > 0), `${idx.fast.bars ?? idx.fast.n}/${idx.fast.n} bars · ${idx.fast.nFail || 0} fails · ${idx.fast.r429 || 0}× 429`);
    if (idx.sweep) check("sweep", idx.sweep.ok === idx.sweep.n && !(idx.sweep.r429 > 0), `${idx.sweep.ok}/${idx.sweep.n} · ${(idx.sweep.ms / 1000).toFixed(0)} s · ${ago(idx.sweep.at, now)}`);
    if (idx.push) check("push", !(idx.push.lastMs > 60000), `${(idx.push.lastMs / 1000).toFixed(1)} s · ${idx.push.slow || 0} slow of ${idx.push.n}`);
    const fails = Array.isArray(idx.fail) ? idx.fail : [];
    const chain403 = fails.filter(f => /^cb?:.*http 403/.test(f)).length;
    if (fails.length) check("fail", null, `${fails.length} entries${chain403 ? ` · ${chain403} chain 403s (the Cboe block)` : ""}${fails.length > chain403 ? ` · other: ${fails.filter(f => !/^cb?:.*http 403/.test(f)).slice(0, 4).join(", ")}` : ""}`);
    if (idx.chainAt) check("chain", null, `chainAt ${ago(idx.chainAt, now)}`);
  }
  // close-read.json: the last session's read, in billions, judged once 16:03 ET has passed
  const cr = files["close-read.json"];
  if (!cr) check("close-read", false, "close-read.json missing or unreadable");
  else {
    const fresh = cr.date === session, total = cr.factors?.flow?.total, mkt = cr.factors?.market?.total;
    const pastResolve = et.date > session || (et.date === session && et.min >= closeMin + 3);
    const judged = !!cr.outcome || cr.side === "BALANCED";
    const ok = fresh && billions(total) && (mkt == null || billions(mkt)) && (!pastResolve || judged || !onSession);
    check("close-read", ok, `${cr.date} ${cr.label} ${cr.side} ${cr.grade} ${cr.score > 0 ? "+" : ""}${cr.score} · core $${(total / 1e9).toFixed(2)}B · market $${(mkt / 1e9).toFixed(2)}B${fresh ? "" : ` · not the ${session} session's`}${!billions(total) ? " · flow total not in billions" : ""}${cr.outcome ? ` · ${cr.outcome.hit == null ? "unjudged" : cr.outcome.hit ? "hit" : "miss"}${cr.outcome.official ? " (official)" : " (provisional)"}` : pastResolve && !judged ? " · NOT RESOLVED after the close" : ""}`);
  }
  const crs = files["close-reads.json"];
  if (crs?.record?.all) check("record", null, `${crs.reads?.length ?? "?"} reads · ${crs.record.all.hits}/${crs.record.all.n}${Object.entries(crs.record.byGrade || {}).map(([g, r]) => ` · ${g} ${r.hits}/${r.n}`).join("")}`);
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
  return out;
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
  console.log(formatHealth(rows));
  process.exit(rows.some(r => r.ok === false) ? 1 : 0);
}
