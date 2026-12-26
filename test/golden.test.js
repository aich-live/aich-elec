// The rows and refusals over the shared grid, as one digest. Any changed bit changes it.
// They are those of 0.1.1 except for what follows from the conductor resistance, now a table by size.
import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { checkBoard, checkCircuit, iec } from "../dist/index.js";
import { grid } from "./grid.mjs";

test("circuit and board results have one digest", () => {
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
    "689dc00e5a1ee3c12ce41cd7b5e4f9ae62d338af323ff0279b4975462f7fbd44");
});
