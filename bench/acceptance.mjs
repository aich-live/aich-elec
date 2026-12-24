// Run node bench/acceptance.mjs after npm run build.
// Counts what assessCircuit answers without each group of inputs and what chooseCircuit picks.
import assert from "node:assert/strict";
import { assessCircuit, checkCircuit, chooseCircuit, iec } from "../dist/index.js";
import { circuits, limits, supply } from "./circuits.mjs";

const criteria = ["capacity", "drop", "fault", "thermal", "breaking"];
const total = circuits.length;
const rulesFor = ({ id }) => ({ ...limits, ratings: iec, demand: { [id]: 1 } });
const omit = (value, names) => Object.fromEntries(Object.entries(value).filter(([key]) => !names.includes(key)));

const cable = (...names) => ({ circuit, ...rest }) =>
  ({ ...rest, circuit: { ...circuit, cable: omit(circuit.cable, names) } });
const without = {
  "nothing": input => input,
  "route and grouping": cable("lengthM", "grouping"),
  "ambient temperature": cable("ambientC"),
  "loads": ({ circuit, ...rest }) =>
    ({ ...rest, circuit: { ...circuit, loads: circuit.loads.map(load => omit(load, ["watts", "pf"])) } }),
  "supply, limits and phase": ({ circuit, rules }) => ({ supply: {},
    rules: omit(rules, ["cmin", "maxDropPercent", "demand"]),
    circuit: { ...circuit, loads: circuit.loads.map(load => omit(load, ["phase"])) } }),
  "device data except its rating": ({ circuit, ...rest }) =>
    ({ ...rest, circuit: { ...circuit, device: { inA: circuit.device.inA } } }),
  "cable construction": cable("material", "insulation", "method", "operatingC", "ci", "drop"),
  "cable size": cable("mm2", "cpcMm2"),
};
// Set from the fields each criterion reads, not from a run.
const answered = {
  "nothing": [total, total, total, total, total],
  "route and grouping": [0, 0, 0, total, total],
  "ambient temperature": [0, total, total, total, total],
  "loads": [0, 0, total, total, total],
  "supply, limits and phase": [0, 0, 0, total, 0],
  "device data except its rating": [total, total, 0, 0, 0],
  "cable construction": [0, 0, 0, 0, total],
  "cable size": [0, 0, 0, 0, total],
};

console.log(`Criteria answered for ${total} circuits\n`);
console.log(`| Without | ${criteria.join(" | ")} |\n| --- | --- | --- | --- | --- | --- |`);
for (const [name, remove] of Object.entries(without)) {
  const counts = criteria.map(() => 0);
  for (const { circuit } of circuits) {
    const input = remove({ supply, circuit, rules: rulesFor(circuit) });
    const result = assessCircuit(input.supply, input.circuit, input.rules);
    const row = checkCircuit(supply, circuit, rulesFor(circuit));
    criteria.forEach((criterion, index) => {
      if (!("pass" in result[criterion])) return;
      counts[index]++;
      assert.deepEqual(result[criterion], row[criterion]);
    });
  }
  console.log(`| ${name} | ${counts.join(" | ")} |`);
  assert.deepEqual(counts, answered[name], name);
}

const areas = [1.5, 2.5, 4, 6, 10, 16, 25, 35];
const ratings = [6, 10, 16, 20, 25, 32, 40, 50, 63];

function choose(circuit, largestA) {
  const { device, cable: { mm2, cpcMm2, drop, ...route }, ...rest } = circuit;
  const devices = ratings.filter(inA => inA <= largestA).map(inA => ({ ...device, inA }));
  const sizes = areas.map(area => ({ mm2: area, cpcMm2: area, drop }));
  return chooseCircuit(supply, { ...rest, cable: route }, { devices, sizes }, rulesFor(circuit));
}

console.log("\n| Devices up to | chosen | above devices | next smaller fails | at 1.5 mm² |");
console.log("| --- | --- | --- | --- | --- |");
for (const [largestA, expectedCounts] of [[63, [87, 0, 38, 49]], [32, [76, 11, 27, 49]]]) {
  const counts = [0, 0, 0, 0];
  for (const { circuit, expected: [inA, mm2, governs] } of circuits) {
    const choice = choose(circuit, largestA);
    if (choice.status === "above devices") {
      counts[1]++;
      assert.ok(inA > largestA && choice.ib > largestA);
      continue;
    }
    assert.equal(choice.status, "chosen");
    counts[0]++;
    const chosen = choice.circuit;
    assert.deepEqual([chosen.device.inA, chosen.cable.mm2], [inA, mm2], circuit.id);
    assert.ok(checkCircuit(supply, chosen, rulesFor(circuit)).pass);
    assert.equal(choice.smaller?.failed.join(" + ") ?? "", governs);
    if (!choice.smaller) {
      counts[3]++;
      assert.equal(mm2, areas[0]);
      continue;
    }
    counts[2]++;
    const smaller = { ...chosen.cable, mm2: choice.smaller.mm2, cpcMm2: choice.smaller.mm2 };
    assert.equal(areas.indexOf(choice.smaller.mm2), areas.indexOf(mm2) - 1);
    assert.ok(!checkCircuit(supply, { ...chosen, cable: smaller }, rulesFor(circuit)).pass);
  }
  console.log(`| ${largestA} A | ${counts.join(" | ")} |`);
  assert.deepEqual(counts, expectedCounts);
}
console.log("\nEvery count and choice agrees with the expected value.");
