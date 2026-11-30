// Cron watchdog: the hourly schedule used to start a full loop that cancelled the healthy one (every restart costs two minutes of
// warm-up and a stale tape). Now a scheduled run only looks: if the feed wrote recently it exits; otherwise it dispatches a
// fresh loop (workflow_dispatch), which takes over through the loop's own concurrency group.
// "Recently" follows the loop's own cadence: index.json carries `next` (ms until the loop's next cycle — 60 s in market hours, 10 min
// when closed), so a healthy weekend heartbeat sitting 10.5 minutes old is not mistaken for a dead feed, while a loop that lost its
// runner (2026-11-29: the runner vanished at 14:42 ET on a Sunday and the cron covered weekdays only, so the feed stayed dark ten hours)
// is restarted at the next tick, any day of the week.
export const MIN_STALE_MIN = 10, GRACE_MIN = 5;
export function staleAfterMin(idx) { const next = Number(idx?.next) || 0; return Math.max(MIN_STALE_MIN, next / 60000 + GRACE_MIN); }
export function feedAge(idx, now = Date.now()) {
  const at = Math.max(Number(idx?.at) || 0, Number(idx?.fast?.at) || 0);
  return { at, ageMin: at ? (now - at) / 60000 : Infinity, staleAfter: staleAfterMin(idx) };
}
export function feedIsStale(idx, now = Date.now()) { const a = feedAge(idx, now); return a.ageMin >= a.staleAfter; }

if (process.argv[1] && /watchdog\.mjs$/.test(process.argv[1])) {
  const repo = process.env.GITHUB_REPOSITORY, token = process.env.GITHUB_TOKEN;
  const headers = { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" };
  let idx = null;
  try { const r = await fetch(`https://api.github.com/repos/${repo}/contents/index.json?ref=data`, { headers, signal: AbortSignal.timeout(20000) }); if (r.ok) { const j = await r.json(); idx = JSON.parse(Buffer.from(j.content, "base64").toString("utf8")); } } catch (e) { console.error("index read failed", e.message); }
  const { at, ageMin, staleAfter } = feedAge(idx);
  console.log(`feed last wrote ${at ? ageMin.toFixed(1) + " min ago" : "never"} (stale after ${staleAfter} min at this cadence)`);
  if (!feedIsStale(idx)) { console.log("healthy — nothing to do"); process.exit(0); }
  const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${process.env.FEED_WORKFLOW || "data.yml"}/dispatches`, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ ref: process.env.FEED_REF || "main" }), signal: AbortSignal.timeout(20000) });
  console.log(`stale — dispatched a fresh loop: http ${r.status}`); if (!r.ok) { console.error(await r.text()); process.exit(1); }
}
