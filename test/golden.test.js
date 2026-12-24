// The rows and refusals of 0.1.1 over the shared grid, as one digest. Any changed bit changes it.
import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { checkBoard, checkCircuit, iec } from "../dist/index.js";
import { grid } from "./grid.mjs";

test("circuit and board results keep the bits of 0.1.1", () => {
  const hash = createHash("sha256");
  let rows = 0;
  for (const { supply, circuit, limits } of grid()) {
    const rules = { ...limits, ratings: iec, incomerA: 40, maxSpreadA: 9 };
    for (const check of [() => checkCircuit(supply, circuit, rules),
      () => checkBoard(supply, [circuit], rules)]) {
      try {
        hash.update(JSON.stringify(check()) + "\n");
        rows++;
      } catch (error) {
        assert.ok(error instanceof RangeError);
        hash.update(error.message + "\n");
      }
    }
  }
  assert.equal(rows, 864);
  assert.equal(hash.digest("hex"),
    "fc713df6216e1f648c2a6e2949c9f04535164034fb9ffeef79e3675213b09ba3");
});
