// Compare every entry point of an earlier release with this build, over random and partly declared input.
//   npm install --prefix <folder> <package of the release>
//   npm run build && node bench/entries.mjs <folder>/node_modules/aich-elec/dist/index.js [count] [seed]
// Results must be the same JSON, and errors the same type and message. Exits 1 at a difference.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as current from "../dist/index.js";
import { attempt, circuits, pick, random } from "./circuits-at-random.mjs";

const [path, count = "100000", start = "3"] = process.argv.slice(2);
if (!path) throw new Error("Usage: node bench/entries.mjs <earlier dist/index.js> [count] [seed]");
const earlier = await import(pathToFileURL(resolve(path)));

/** Leave out each field with the given chance. */
function thin(value, chance) {
  if (Array.isArray(value)) return value.map(item => thin(item, chance));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(() => random() >= chance)
    .map(([key, item]) => [key, thin(item, chance)]));
}

const breaker = inA => ({ curve: "B", inA, breakingA: 10000, letThroughA2s: 13225 });
const devices = [6, 16, 32, 63].map(breaker);
const sizes = [1.5, 4, 10, 25].map(mm2 => ({ mm2, cpcMm2: mm2, drop: { xOhmKm: 0.08 } }));

/** The calls for one random circuit. */
function calls({ supply, circuit, rules }) {
  const few = pick([0.02, 0.1, 0.4]);
  const open = [supply, circuit, rules].map(part => thin(part, few));
  const { mm2, cpcMm2, drop, ...cable } = circuit.cable;
  const { ze, prospectiveA, ...source } = supply;
  const { device, ...draft } = circuit;
  const board = [circuit, { ...circuit, id: "b" }];
  const shared = { ...rules, demand: { ...rules.demand, b: 1 }, incomerA: 40, maxSpreadA: 9 };
  return {
    checkCircuit: [supply, circuit, rules],
    checkBoard: [supply, board, shared],
    assessCircuit: open,
    chooseCircuit: [supply, { ...draft, cable }, { devices, sizes }, rules],
    circuitLimits: [pick([supply, source]), { ...draft, cable }, { mm2, cpcMm2, drop }, device, rules],
  };
}

const told = ({ value, error }) => error ? `${error.constructor.name} ${error.message}` : JSON.stringify(value);
const tally = {};
let differences = 0;
for (const drawn of circuits(Number(count), Number(start))) {
  for (const [name, given] of Object.entries(calls(drawn))) {
    const answers = [earlier, current].map(library => {
      const rules = given.at(-1);
      const rated = { ...rules, ...(name === "assessCircuit" && !("cmin" in rules) ? {} : { ratings: library.iec }) };
      return told(attempt(() => library[name](...given.slice(0, -1), rated)));
    });
    const kind = `${name}: ${answers[0] !== answers[1] ? "DIFFERENT" : /^\w*Error /.test(answers[0]) ? "same error" : "same result"}`;
    tally[kind] = (tally[kind] ?? 0) + 1;
    if (answers[0] !== answers[1] && differences++ < 3) console.log(name, JSON.stringify(given), ...answers);
  }
}
console.log(tally);
process.exitCode = differences ? 1 : 0;
