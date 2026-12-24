// The same bits on every platform. JSON prints each double in its shortest exact form, so equal text means equal values.
// The digest was taken on Linux x64 and is compared on every platform that runs the tests.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { sample } from "../../bench/solar-sample.mjs";

test("solar results have one digest", () => {
  const digest = createHash("sha256").update(JSON.stringify(sample())).digest("hex");
  assert.equal(digest, "2aaff00777ba5b631ea5f3de6eee172dc768ba831d6fa18bc5d766da6ce44a4f");
});
