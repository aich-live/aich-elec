// Run the worked example of the site page against the package export and compare its output exactly.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("../../site/solar.md", import.meta.url), "utf8").replaceAll("\r\n", "\n");

test("the example on the solar page prints what the page shows", () => {
  const [, code, expected] = page.match(/^```js\n([\s\S]*?)^```\n\n```text\n([\s\S]*?)^```$/m);
  const output = execFileSync(process.execPath, ["--input-type=module", "--eval", code], { encoding: "utf8" });
  assert.equal(output.replaceAll("\r\n", "\n"), expected);
});

test("the page's cell temperature gives GoodWe's published cells", () => {
  // GoodWe SA-B-20230920-002, Table 2, NOCT 45 °C: -18.75 °C at -25 °C air and 71.25 °C at 40 °C air.
  // It states no irradiance. 200 and 1000 W/m² reproduce both.
  const [, body] = page.match(/^const cellC = (.*);$/m);
  const cellC = new Function(`return ${body}`)();
  assert.equal(cellC(-25, 45, 200), -18.75);
  assert.equal(cellC(40, 45, 1000), 71.25);
});
