// Compare this build with an earlier one over random circuits, valid and invalid.
// Build the earlier revision inside node_modules, where it finds the same dependencies:
//   git archive --prefix=node_modules/.baseline/ <revision> | tar -x
//   npx tsc -p node_modules/.baseline
//   npm run build && node bench/random.mjs node_modules/.baseline/dist/index.js [count] [seed]
// Exits 1 if a result differs, or if assessCircuit disagrees with checkCircuit.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as current from "../dist/index.js";

const [path, count = "400000", start = "7"] = process.argv.slice(2);
if (!path) throw new Error("Usage: node bench/random.mjs <earlier dist/index.js> [count] [seed]");
const earlier = await import(pathToFileURL(resolve(path)));
const criteria = ["capacity", "drop", "fault", "thermal", "breaking"];

/** mulberry32: a 32-bit generator, so a seed gives the same circuits everywhere. */
let seed = Number(start);
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = values => values[Math.floor(random() * values.length)];
const between = (low, high) => low + random() * (high - low);

/** Half of the circuits are free of planted faults. In the others each value may be replaced. */
function build() {
  const faults = random() < 0.5 ? 0 : 0.02;
  let planted = 0;
  const hit = () => random() < faults && ++planted > 0;
  const or = value => hit() ? pick([0, -1, NaN, Infinity, null]) : value;
  const phase = pick(["L1", "L1", "L2", "ABC"]);
  const system = pick(["TN-S", "TN-C-S", "TT"]);
  const supply = { system, phases: pick([1, 3, 3]), u0: or(pick([230, 120])), lineVoltage: or(400),
    ze: or(between(0.01, 1)), prospectiveA: or(between(1, 10000)),
    ...(system === "TT" ? { ra: or(between(1, 300)) } : {}) };
  const load = () => {
    const power = random() < 0.5 ? { watts: or(between(1, 9000)) } : { amps: or(between(0.01, 50)) };
    return { phase: hit() ? "L3" : phase, ...power,
      ...(hit() ? {} : { pf: or(between(0.1, 1)) }) };
  };
  const method = pick(["A1", "B1", "B2", "C", "E", "D1", "D2", ...(faults ? ["F"] : [])]);
  const buried = method.startsWith("D");
  const cable = { material: pick(["Cu", "Cu", "Al"]), insulation: pick(["PVC", "PVC", "XLPE"]), method,
    mm2: or(pick([1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70])), cpcMm2: or(pick([1.5, 2.5, 4, 16])),
    lengthM: or(between(0.1, 100)), grouping: or(pick([1, 2, 3, 6, 9])),
    ambientC: pick(buried ? [20, 25, 30] : [30, 35, 40]), operatingC: or(pick([50, 70, 75, 90])),
    drop: random() < 0.4 ? { mvPerAmpM: or(between(0.1, 30)) } : { xOhmKm: or(between(0.01, 0.1)) },
    ...(buried ? { soilResistivity: pick([1, 2.5, 3]) } : {}), ...(random() < 0.3 ? { ci: or(between(0.1, 1)) } : {}) };
  const circuit = { id: "a", cable, loads: Array.from({ length: pick([1, 2, 3, 4]) }, load),
    device: { curve: pick(["B", "C", "D"]), inA: or(pick([6, 10, 16, 20, 32, 63])),
      breakingA: or(between(1, 10000)), letThroughA2s: or(between(1, 200000)) },
    ...(random() < 0.6 ? { rcd: { type: "A", deltaA: or(pick([0.03, 0.3])) } } : {}) };
  const rules = { maxDropPercent: or(5), cmin: or(0.95), demand: hit() ? {} : { a: or(between(0.1, 1)) } };
  return { supply, circuit, rules, planted };
}

function attempt(run) {
  try {
    return { value: run() };
  } catch (error) {
    return { error };
  }
}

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
for (let index = 0; index < Number(count); index++) {
  const { supply, circuit, rules, planted } = build();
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
