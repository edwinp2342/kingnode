// NYSE calendar + ET clock shared by the feed loop and its tests.
// ---------- market clock (ET) ----------
export const NYSE_HOLIDAYS = new Set(["2026-01-01","2026-01-19","2026-02-16","2026-04-03","2026-05-25","2026-06-19","2026-07-03","2026-09-07","2026-11-26","2026-12-25",
  "2027-01-01","2027-01-18","2027-02-15","2027-03-26","2027-05-31","2027-06-18","2027-07-05","2027-09-06","2027-11-25","2027-12-24"]);
export const NYSE_HALF_DAYS = new Set(["2026-11-27","2026-12-24","2027-11-26"]); // 13:00 ET close
// the minute the regular session closes on an ET date: 13:00 on a half day, 16:00 otherwise — the closing read, the expiry cut-off and the
// closes sweep all key on it, so a half day's reads land at 12:50 / 12:58 instead of never
export function sessionCloseMin(date) { return NYSE_HALF_DAYS.has(date) ? 13 * 60 : 16 * 60; }
export function etNow(now = new Date()) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short" }).formatToParts(now);
  const g = t => p.find(x => x.type === t)?.value;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, min: (Number(g("hour")) % 24) * 60 + Number(g("minute")), dow: ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].indexOf(g("weekday")) };
}
export function isTradingDay(date, dow = new Date(date + "T12:00:00Z").getUTCDay()) { return dow !== 0 && dow !== 6 && !NYSE_HOLIDAYS.has(date); }
// the ET date of the session the live tape belongs to: today once a trading day's regular session has opened, otherwise the last trading
// day — chains, volume and premium keep showing that session until the next open (the levels history and the anomaly pass key on this,
// so a Saturday never becomes a session of its own and nothing is "new" at midnight)
export function sessionDate(et = etNow()) {
  if (isTradingDay(et.date, et.dow) && et.min >= 9 * 60 + 30) return et.date;
  const d = new Date(et.date + "T12:00:00Z");
  for (let i = 0; i < 14; i++) { d.setUTCDate(d.getUTCDate() - 1); const date = d.toISOString().slice(0, 10); if (isTradingDay(date, d.getUTCDay())) return date; }
  return et.date;
}
// the trading day before an ET date (a Monday's is the Friday before, a holiday is skipped)
export function prevTradingDay(date) {
  const d = new Date(date + "T12:00:00Z");
  for (let i = 0; i < 14; i++) { d.setUTCDate(d.getUTCDate() - 1); const x = d.toISOString().slice(0, 10); if (isTradingDay(x, d.getUTCDay())) return x; }
  return null;
}
// pre 04:00–09:30 · regular 09:30–16:00 · post 16:00–20:00 · overnight 20:00–04:00 (Sunday 20:00 through Friday 04:00: the 24-hour session
// Yahoo reports as fulldayPrice — no bars, a price) · closed otherwise (Friday 20:00 to Sunday 20:00, holidays)
export function marketPhase(now = new Date()) {
  const t = etNow(now);
  if (t.dow === 6 || NYSE_HOLIDAYS.has(t.date)) return "closed";
  if (t.dow === 0) return t.min >= 20 * 60 ? "overnight" : "closed";
  const close = sessionCloseMin(t.date);
  if (t.min < 4 * 60) return "overnight";
  if (t.min < 9 * 60 + 30) return "pre";
  if (t.min < close) return "regular";
  if (t.min < 20 * 60) return "post";
  return t.dow === 5 ? "closed" : "overnight";
}
// a feed run's handoff must not land inside the closing read's window — a successor that boots between 15:45 and 16:05 has no bars or sweeps
// of its own for the 15:50 and 15:58 reads (12-10). Given the moment a run would dispatch its successor, return it, or a moment just before
// the window opens when it falls inside (12:45–13:05 on a half day); non-trading days are left alone
export function handoffMoment(at) {
  const t = etNow(new Date(at)); if (!isTradingDay(t.date, t.dow)) return at;
  const close = sessionCloseMin(t.date), from = close - 15, to = close + 5;
  return t.min >= from && t.min < to ? at - (t.min - from + 1) * 60e3 : at;
}
