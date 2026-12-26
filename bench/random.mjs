// Compare this build with an earlier one over random circuits, valid and invalid.
// Build the earlier revision inside node_modules, where it finds the same dependencies:
//   git archive --prefix=node_modules/.baseline/ <revision> | tar -x
//   npx tsc -p node_modules/.baseline
//   npm run build && node bench/random.mjs node_modules/.baseline/dist/index.js [count] [seed]
// Exits 1 if a result differs, or if assessCircuit disagrees with checkCircuit.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as current from "../dist/index.js";
import { attempt, circuits } from "./circuits-at-random.mjs";

const [path, count = "400000", start = "7"] = process.argv.slice(2);
if (!path) throw new Error("Usage: node bench/random.mjs <earlier dist/index.js> [count] [seed]");
const earlier = await import(pathToFileURL(resolve(path)));
const criteria = ["capacity", "drop", "fault", "thermal", "breaking"];

/** What assessCircuit owes for a circuit that checkCircuit accepts, refuses as unrated, or rejects. */
function agrees({ value: row, error }, assessed) {
  const result = assessed.value;
  if (row) {
    return !!result && [...criteria, "ib", "warnings", "pass"]
      .every(key => JSON.stringify(result[key]) === JSON.stringify(row[key]));
  }
  if (error.message.startsWith("Unsupported IEC rating")) {
    return result?.capacity.refused === error.message && criteria.slice(1).every(key => "pass" in result[key]);
  }
  if (assessed.error) return assessed.error instanceof RangeError;
  if (error.message === "Missing demand factor") return true;
  return error.message === "Missing pf"
    && criteria.some(key => result[key].missing?.some(name => name.endsWith(".pf")));
}

const tally = {};
const add = key => { tally[key] = (tally[key] ?? 0) + 1; };
let failed = false;
for (const { supply, circuit, rules, planted } of circuits(Number(count), Number(start))) {
  const check = library => attempt(() => library.checkCircuit(supply, circuit, { ...rules, ratings: library.iec }));
  const [before, after] = [check(earlier), check(current)];
  if (before.value || after.value) {
    const same = JSON.stringify(before.value) === JSON.stringify(after.value);
    add(same ? "same row" : "DIFFERENT ROW");
    failed ||= !same;
  } else {
    // With several faults the first one found is named, and the order of the checks may change.
    const messages = [before.error, after.error].map(error => error.message);
    const faults = planted + Number(messages.some(message => message.startsWith("Unsupported IEC rating")));
    const same = messages[0] === messages[1];
    add(same ? "same refusal" : faults > 1 ? "refusal names another of several faults" : "DIFFERENT REFUSAL");
    failed ||= (!same && faults < 2) || !(after.error instanceof RangeError);
  }
  const assessed = attempt(() => current.assessCircuit(supply, circuit, { ...rules, ratings: current.iec }));
  const agreed = agrees(after, assessed);
  add(agreed ? "assessment agrees" : "ASSESSMENT DISAGREES");
  if (assessed.value?.capacity.refused) add("capacity refused, other criteria answered");
  if (!agreed && !failed) console.log(JSON.stringify({ supply, circuit, rules }), after.error?.message, assessed);
  failed ||= !agreed;
}
console.log(tally);
process.exitCode = failed ? 1 : 0;
