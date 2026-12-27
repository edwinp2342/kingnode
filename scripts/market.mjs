// Market-wide data for the feed: every listed US symbol, which of them have listed options, a price sweep across the
// optionable universe, and a nightly 60-day close series per optionable name. All from sources GitHub Actions can reach
// without a key (probed 2026-10-15: Nasdaq Trader's symbol directory and Cboe's symbol directory are open; Nasdaq's
// screener/IPO APIs and the SEC's ticker file block Actions runners; Yahoo's batch quote needs a crumb, its chart does not).
//
//   symbols.json  — every US-listed common stock and ETF: [sym, name, exchange, etf, optionable]; firstSeen per symbol, so a
//                   new listing shows up the day Nasdaq lists it (the IPO watch); updated hourly
//   market.json   — last / prevClose / change% / volume for every optionable name, swept every few minutes in regular hours
//   closes.json   — 60 daily closes per optionable name, once per session after the close (trend / RSI for any name)
import fs from "node:fs";
import { etNow, sessionDate, marketPhase } from "./market-clock.mjs";

const UA = "Mozilla/5.0 (Kingnode feed; +https://github.com/edwinp2342/kingnode)";
const YAHOO = { SPX: "^GSPC", NDX: "^NDX", RUT: "^RUT", VIX: "^VIX", DJX: "^DJI", XSP: "^GSPC" };
const ALIAS = { "BRK.B": "BRK-B", "BF.B": "BF-B" };
const ySym = s => YAHOO[s] || ALIAS[s] || s.replace(".", "-");

export function readJSON(path, fallback) { try { return JSON.parse(fs.readFileSync(path, "utf8")); } catch { return fallback; } }
// The previous close from a Yahoo chart response. `chartPreviousClose` is the chart's baseline and is dividend-adjusted on an ex-dividend
// day (2026-12-18, SPY's quarterly ex-date: 716.803 against the official 12-17 close 719.14 — the tape showed +1.37% for a +1.04% day and
// the 12-17 closing reads were re-judged against it, the final flipped to a miss). `previousClose` is read first because it is the quote's
// own field, but a run on this code still got 716.803 after hours that night, so on an ex-date neither field is the raw close: the daily
// series (closes.json) is, and the closing-read settle uses it (officialCloseFor in close-read.mjs). Both fields are equal on an ordinary day.
export function prevCloseOf(meta) { const raw = +meta?.previousClose, chart = +meta?.chartPreviousClose; return raw > 0 ? raw : chart > 0 ? chart : null; }
// Yahoo's 1d chart for an index can come back without candles on a closed day — ^VIX on the 2026-12-26/27 weekend after the Christmas half
// day — and its meta then carries chartPreviousClose equal to the last print (the baseline of the empty session ahead, not the close before
// the print; indices have no previousClose), so the tape read VIX 14.82 / prev 14.82, a 0.00 day instead of 12-24's −0.86. A bar-less quote
// whose prev equals its price takes the previous close the last candle-bearing fetch of the same print saw (`regT` names the print; after
// a restart SYM-1m.json's session on disk seeds it). A quote with candles, a different print, or nothing cached keeps Yahoo's number.
export function barlessPrev(quote, nBars, cached) {
  if (!quote || nBars > 0 || !(quote.price > 0) || quote.prev !== quote.price) return quote?.prev;
  if (!(cached?.prev > 0) || !cached.regT || cached.regT !== quote.regT) return quote.prev;
  return cached.prev;
}
// write to a temp file and rename, so a push that lands mid-write never ships half a file
export function writeJSON(path, obj) { const tmp = path + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(obj)); fs.renameSync(tmp, path); }

// ---------- symbol directory ----------
// Nasdaq Trader lists everything that trades on US exchanges (Nasdaq, NYSE, NYSE American, NYSE Arca, Cboe BZX), refreshed nightly.
// Kept: common stock and ETFs. Dropped: test issues, warrants, rights, units, preferreds, notes and symbols with suffixes ($, =, ^ ...).
export async function fetchSymbolDirectory() {
  const r = await fetch("https://www.nasdaqtrader.com/dynamic/symdir/nasdaqtraded.txt", { headers: { "user-agent": UA }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error("nasdaqtraded http " + r.status);
  const txt = await r.text(); const lines = txt.split("\n"); const head = lines[0].split("|"); const col = n => head.indexOf(n);
  const iSym = col("Symbol"), iName = col("Security Name"), iEx = col("Listing Exchange"), iEtf = col("ETF"), iTest = col("Test Issue"), iFin = col("Financial Status"), iTraded = col("Nasdaq Traded");
  const EX = { N: "NYSE", Q: "NASDAQ", A: "NYSE American", P: "NYSE Arca", Z: "Cboe BZX", V: "IEX" };
  const out = [];
  for (const line of lines.slice(1)) {
    const f = line.split("|"); if (f.length < 8) continue;
    const sym = f[iSym], name = (f[iName] || "").trim();
    if (!sym || f[iTraded] !== "Y" || f[iTest] === "Y") continue;
    if (/[$=^~]/.test(sym) || sym.length > 5) continue;                                            // preferreds, when-issued, rights and other suffixed classes
    if (/\b(warrant|warrants|right|rights|unit|units|preferred|notes?|debenture|trust preferred|depositary|%|due 20)\b/i.test(name)) continue;
    if (/\.(W|R|U|WS|RT|P[A-Z]?)$/.test(sym)) continue;
    const etf = f[iEtf] === "Y";
    const cleanName = name.replace(/ - (Common Stock|Class A Common Stock|Class B Common Stock|Class C Common Stock|American Depositary Shares|Ordinary Shares|Common Shares).*$/i, "").replace(/ (Common Stock|Class A Ordinary Shares|Ordinary Shares)$/i, "").trim();
    out.push([sym, cleanName.slice(0, 60), EX[f[iEx]] || f[iEx] || "", etf ? 1 : 0, 0]);
  }
  if (out.length < 3000) throw new Error("directory looks truncated: " + out.length);
  return out;
}
// Cboe's directory of every equity and index with listed options.
export async function fetchOptionable() {
  const r = await fetch("https://www.cboe.com/us/options/symboldir/equity_index_options/?download=csv", { headers: { "user-agent": UA }, signal: AbortSignal.timeout(45000) });
  if (!r.ok) throw new Error("cboe dir http " + r.status);
  const txt = await r.text(); const set = new Set();
  for (const line of txt.split("\n").slice(1)) { const m = line.match(/^"[^"]*","([^"]+)"/); if (m) set.add(m[1].trim()); }
  if (set.size < 1000) throw new Error("cboe dir looks truncated: " + set.size);
  return set;
}
// Merge the two into data/symbols.json, keeping firstSeen so new listings are visible. The first run ever marks every symbol with the
// bootstrap date and no symbol from that day counts as new; from then on, a symbol that appears is a listing that just happened.
export async function updateSymbols(path = "data/symbols.json") {
  const prev = readJSON(path, null); const today = new Date().toISOString().slice(0, 10);
  const rows = await fetchSymbolDirectory(); let optionable = null; try { optionable = await fetchOptionable(); } catch (e) { console.error("optionable dir", e.message); }
  const firstSeen = { ...(prev?.firstSeen || {}) }; const bootstrap = prev?.bootstrap || today;
  for (const r of rows) { if (!firstSeen[r[0]]) firstSeen[r[0]] = today; if (optionable) r[4] = optionable.has(r[0]) ? 1 : 0; else if (prev?.optionable) r[4] = prev.optionable.includes(r[0]) ? 1 : 0; }
  const live = new Set(rows.map(r => r[0])); for (const s of Object.keys(firstSeen)) if (!live.has(s) && firstSeen[s] < today) { /* delisted: keep the date a while for the record */ }
  const cutoff = new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10);
  const fresh = rows.filter(r => firstSeen[r[0]] >= cutoff && firstSeen[r[0]] !== bootstrap).map(r => [r[0], r[1], firstSeen[r[0]], r[2], r[4]]).sort((a, b) => b[2].localeCompare(a[2]));
  const out = { at: Date.now(), bootstrap, n: rows.length, nOptionable: rows.filter(r => r[4]).length, cols: "sym name exchange etf optionable", rows, optionable: rows.filter(r => r[4]).map(r => r[0]), new: fresh, newCols: "sym name firstSeen exchange optionable", firstSeen };
  writeJSON(path, out); return out;
}

// ---------- quote sweep over the optionable universe ----------
async function chartMeta(sym, range = "1d", interval = "1m", timeoutMs = 9000) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ySym(sym))}?interval=${interval}&range=${range}&includePrePost=false`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(timeoutMs) });
  if (r.status === 429) throw new Error("429");
  if (!r.ok) throw new Error("http " + r.status);
  const j = await r.json(); const res0 = j.chart?.result?.[0]; if (!res0?.meta) throw new Error("no meta"); return res0;
}
async function pool(items, size, fn) { let i = 0; const errors = []; const next = async () => { while (i < items.length) { const it = items[i++]; try { await fn(it); } catch (e) { errors.push([it, e.message]); } } }; await Promise.all(Array.from({ length: Math.min(size, items.length) }, next)); return errors; }
// last / previous close / change% / volume for every optionable name. Adaptive: a sweep that trips Yahoo's limiter (429s or many timeouts)
// reports it so the caller spaces the next one out. ~4,000 names at 12 in flight takes about a minute.
export async function sweepMarket(symbols, { concurrency = 12, path = "data/market.json", closes = null } = {}) {
  const prev = readJSON(path, null); const q = { ...(prev?.q || {}) }; const t0 = Date.now(); let ok = 0, r429 = 0; const avg = closes?.c || {};
  const errors = await pool(symbols, concurrency, async sym => {
    const res0 = await chartMeta(sym); const m = res0.meta; const last = +m.regularMarketPrice || 0; if (!last) throw new Error("no price");
    const prevC = prevCloseOf(m);
    q[sym] = [+last.toFixed(4), prevC ? +prevC.toFixed(4) : null, prevC ? +((last / prevC - 1) * 100).toFixed(2) : null, +(m.regularMarketVolume || 0), (m.regularMarketTime || 0) * 1000, m.marketState || null, avg[sym + ":v"] || null, m.fulldayPrice != null ? +(+m.fulldayPrice).toFixed(4) : null]; ok++; // the 20-day average volume rides along so relative volume needs no second file; fulldayPrice is the latest print in any session (overnight included)
  });
  r429 = errors.filter(e => e[1] === "429").length;
  const out = { at: Date.now(), ms: Date.now() - t0, n: symbols.length, ok, fail: errors.length, r429, cols: "last prevClose chgPct volume lastT state avgVol20 fullPrice", q };
  writeJSON(path, out); return out;
}
// 60 daily closes per optionable name — enough for the 21/50-EMA, RSI and relative-strength rules on any name. Once per session.
export async function sweepCloses(symbols, { concurrency = 10, path = "data/closes.json" } = {}) {
  const prev = readJSON(path, null); const c = { ...(prev?.c || {}) }; const t0 = Date.now(); let ok = 0;
  const errors = await pool(symbols, concurrency, async sym => {
    const res0 = await chartMeta(sym, "4mo", "1d", 12000); const q0 = res0.indicators?.quote?.[0] || {}; const cl = q0.close || [], vol = q0.volume || [], ts = res0.timestamp || [];
    const pts = [], vols = []; for (let i = 0; i < cl.length; i++) if (cl[i] != null) { pts.push(+cl[i].toFixed(3)); vols.push(vol[i] || 0); }
    if (pts.length < 20) throw new Error("short"); c[sym] = pts.slice(-60); ok++; if (ts.length) c[sym + ":t"] = ts[ts.length - 1] * 1000;
    const v20 = vols.slice(-21, -1).filter(v => v > 0); if (v20.length >= 10) c[sym + ":v"] = Math.round(v20.reduce((a, b) => a + b, 0) / v20.length); // 20-day average volume, the session in progress excluded — relative volume for any name
  });
  const out = { at: Date.now(), ms: Date.now() - t0, n: symbols.length, ok, fail: errors.length, cols: "60 daily closes, oldest first; sym:t = stamp of the last bar; sym:v = 20-day average volume", c };
  writeJSON(path, out); return out;
}
// Which optionable names deserve a chain snapshot beyond the fixed list: the most active by dollar volume in the latest sweep.
export function mostActive(market, exclude, limit = 150) {
  if (!market?.q) return [];
  return Object.entries(market.q).filter(([s, v]) => !exclude.has(s) && v[0] >= 5 && v[3] > 0).map(([s, v]) => [s, v[0] * v[3]]).sort((a, b) => b[1] - a[1]).slice(0, limit).map(x => x[0]);
}
// Market internals from the sweep: advancers / decliners, up- vs down-dollar volume, share of names above their 20- and 50-day EMAs,
// 60-day highs and lows — common stocks only (ETFs would count the same holdings twice), $5 and up. Appends today's point to an intraday
// series so the app can draw breadth through the session. Cheap: one pass over ~4,000 rows.
function emaLast(v, n) { const k = 2 / (n + 1); let e = v[0]; for (let i = 1; i < v.length; i++) e = v[i] * k + e * (1 - k); return e; }
export function computeBreadth(market, closes, symbols, { path = "data/breadth.json", now = Date.now() } = {}) {
  if (!market?.q) return null; const stock = new Set((symbols?.rows || []).filter(r => !r[3] && r[4]).map(r => r[0]));
  let adv = 0, dec = 0, unch = 0, upD = 0, dnD = 0, a20 = 0, a50 = 0, n50 = 0, hi = 0, lo = 0, n = 0;
  for (const [sym, v] of Object.entries(market.q)) {
    if (!stock.has(sym) || !(v[0] >= 5) || v[2] == null) continue; n++;
    if (v[2] > 0) { adv++; upD += v[0] * (v[3] || 0); } else if (v[2] < 0) { dec++; dnD += v[0] * (v[3] || 0); } else unch++;
    const c = closes?.c?.[sym]; if (c && c.length >= 50) { n50++; const hist = c.slice(0, -1); if (v[0] > emaLast(hist, 20)) a20++; if (v[0] > emaLast(hist, 50)) a50++; if (v[0] > Math.max(...hist)) hi++; if (v[0] < Math.min(...hist)) lo++; }
  }
  // The series belongs to a session, not a calendar day: keyed by sessionDate so Saturday's sweeps do not become a "day" of their own and
  // Monday's pre-open heartbeat sweeps (Friday's closes, every 10 minutes) do not pile flat points in front of the open. A point is recorded
  // while the session trades, plus one on the first sweep after the close so the series ends at the closing values.
  const prev = readJSON(path, null); const day = sessionDate(etNow(new Date(now))); const phase = marketPhase(new Date(now));
  const series = prev && prev.day === day ? [...(prev.series || [])] : []; const last = series[series.length - 1];
  const record = phase === "regular" || !series.length || (last && marketPhase(new Date(last[0])) === "regular");
  if (record) series.push([now, adv, dec, n50 ? +(a50 / n50 * 100).toFixed(1) : null, upD + dnD ? +(upD / (upD + dnD) * 100).toFixed(1) : null]);
  const out = { at: now, day, n, adv, dec, unch, upDollar: Math.round(upD), dnDollar: Math.round(dnD), above20: n50 ? +(a20 / n50 * 100).toFixed(1) : null, above50: n50 ? +(a50 / n50 * 100).toFixed(1) : null, n50, hi60: hi, lo60: lo, seriesCols: "t adv dec above50pct upDollarPct", series: series.slice(-240) };
  writeJSON(path, out); return out;
}
