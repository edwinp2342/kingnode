// The Heatseeker's strike step, read out of app.html: the smallest gap between listed strikes, printed clean.   `node --test test/strike-gap.test.mjs`
// Before 2026-12-06 the step came straight from a float subtraction, so a placeholder chain rescaled to the real SPX price (strikes 7273.52,
// 7297.07, …) offered "Step 23.549999999999272" and "Step 47.0999999999985" in the Heatseeker's step menu.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function appFn(name) {
  const html = fs.readFileSync(new URL("../app.html", import.meta.url), "utf8"); const js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const i = js.indexOf(`function ${name}(`); assert.ok(i >= 0, `${name} lives in app.html`); let j = js.indexOf("{", i), depth = 0;
  for (; j < js.length; j++) { if (js[j] === "{") depth++; else if (js[j] === "}") { depth--; if (!depth) break; } }
  const ctx = { Math }; vm.createContext(ctx); vm.runInContext(js.slice(i, j + 1) + `\nthis.fn = ${name};`, ctx); return ctx.fn;
}

test("app: strikeGap is the smallest strike spacing, free of float noise, and 1 when there is nothing to measure", () => {
  const strikeGap = appFn("strikeGap");
  const rescaled = [7179.72, 7203.27, 7226.82, 7250.37, 7273.92, 7297.47]; // 25-point placeholder strikes × 7297.47 / 7743.41, as the app rescales them
  const gap = strikeGap(rescaled);
  assert.equal(gap, 23.55, "the placeholder gap prints as 23.55");
  assert.equal(String(gap * 2), "47.1"); assert.equal(String(gap * 5), "117.75"); // the step menu multiplies the gap
  assert.equal(strikeGap([7275, 7300, 7325, 7350]), 25, "a real SPX chain");
  assert.equal(strikeGap([145, 147.5, 150, 155, 160]), 2.5, "the smallest gap wins, not the first");
  assert.equal(strikeGap([0.5, 1, 1.5]), 0.5);
  assert.equal(strikeGap([100]), 1); assert.equal(strikeGap([]), 1);
  assert.equal(strikeGap([100, 100.00001]), 1, "two strikes that differ by less than a hundredth of a cent are the same strike, not a 0 step");
});
