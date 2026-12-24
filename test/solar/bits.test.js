// The same bits on every platform. JSON prints each double in its shortest exact form, so equal text means equal values.
// The digest was taken on Linux x64 and is compared on every platform that runs the tests.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { sample } from "../../bench/solar-sample.mjs";

test("solar results have one digest", () => {
  const digest = createHash("sha256").update(JSON.stringify(sample())).digest("hex");
  assert.equal(digest, "173f936c72e075434f6915a8d79a2488abc1b58f52cea21b4aaaa0da0f30a245");
});
