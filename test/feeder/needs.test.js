// Remove every field of a feeder in turn: the criteria that need it name it, the others keep their row, and none passes.
import test from "node:test";
import assert from "node:assert/strict";
import { assessCircuit, assessFeeder, iec } from "../../dist/index.js";

const criteria = ["capacity", "drop", "fault", "thermal", "breaking"];
const cable = names => names.map(name => `feeder.cable.${name}`);
const metal = cable(["material", "insulation", "mm2"]);
const lines = path => ["L1", "L2", "L3"].map(line => `${path}.${line}`);

function input({ system = "TN-S", method = "C", drop = { xOhmKm: 0.08 }, one, supplied = 3, trip5sA, pf } = {}) {
  const amps = one ? { [one]: 31 } : { L1: 31, L2: 22, L3: 5 };
  return {
    from: { supply: { system, phases: supplied, u0: 230, lineVoltage: 400, prospectiveA: 6000,
      ...(system === "TT" ? { ra: 41 } : { ze: 0.35 }) },
      lostPercent: supplied === 1 ? { L1: 0.4 } : { L1: 0.4, L2: 0.9, L3: -0.1 } },
    feeder: { id: "f", ...(one && supplied === 3 ? { phases: 1 } : {}), amps,
      pf: pf ?? Object.fromEntries(Object.keys(amps).map(line => [line, 0.9])),
      device: { curve: "C", inA: 40, breakingA: 6000, letThroughA2s: 30000, ...(trip5sA ? { trip5sA } : {}) },
      cable: { material: "Cu", insulation: "PVC", method, mm2: 16, cpcMm2: 16, lengthM: 18, grouping: 1,
        ambientC: 30, operatingC: 70, drop, ...(method === "D1" ? { soilResistivity: 1.5 } : {}) },
      ...(system === "TT" ? { rcd: { deltaA: 0.3, type: "S" } } : {}) },
    rules: { ratings: iec, maxDropPercent: 5, cmin: 0.95 },
  };
}

/** The fields each criterion needs, written out independently of the library. */
function needs({ from, feeder }) {
  const one = Object.keys(feeder.amps).length === 1 && Object.keys(feeder.amps)[0];
  const reactive = "xOhmKm" in feeder.cable.drop;
  const amps = one ? [`feeder.amps.${one}`] : lines("feeder.amps");
  const pf = typeof feeder.pf === "number" ? ["feeder.pf"] : one ? [`feeder.pf.${one}`] : lines("feeder.pf");
  const stated = "phases" in feeder;
  const phases = [...(stated ? ["feeder.phases"] : []), ...(stated && one === "L1" ? [] : ["from.supply.phases"])];
  return {
    capacity: [...phases, ...amps, ...(one ? [] : pf), "feeder.device.inA", ...metal,
      ...cable(["method", "grouping", "ambientC", ...(feeder.cable.method === "D1" ? ["soilResistivity"] : [])]),
      "rules.ratings"],
    drop: [...phases, ...amps, ...(one && !reactive ? [] : pf), "from.supply.u0",
      ...(one ? [`from.lostPercent.${one}`] : lines("from.lostPercent")), ...cable(["lengthM"]),
      ...(reactive ? [...metal, ...cable(["operatingC", "drop.xOhmKm"])] : cable(["drop.mvPerAmpM"])),
      "rules.maxDropPercent"],
    fault: from.supply.system === "TT" ? ["from.supply.system", "from.supply.ra", "feeder.rcd.deltaA"]
      : ["from.supply.system", "from.supply.ze", "from.supply.u0", "rules.cmin", "feeder.device.curve",
        "feeder.device.inA", ...metal, ...cable(["cpcMm2", "lengthM", "operatingC", "drop.xOhmKm"]),
        ...("trip5sA" in feeder.device ? ["feeder.device.trip5sA"] : [])],
    thermal: [...metal, ...cable(["cpcMm2"]), "feeder.device.letThroughA2s"],
    breaking: ["from.supply.prospectiveA", "feeder.device.breakingA"],
  };
}

function leaves(value, path = []) {
  if (value === iec || typeof value !== "object") return [path];
  return Object.entries(value).flatMap(([key, item]) => leaves(item, [...path, key]));
}
function change(value, path, replacement) {
  if (value === iec || !path.length) return replacement;
  const [key, ...rest] = path;
  return { ...value, [key]: change(value[key], rest, replacement) };
}
function drop(value, path) {
  const [key, ...rest] = path;
  if (rest.length) return { ...value, [key]: drop(value[key], rest) };
  const { [key]: _, ...others } = value;
  return others;
}
const run = ({ from, feeder, rules }) => assessFeeder(from, feeder, rules);

const inputs = [{}, { one: "L1" }, { one: "L2" }, { system: "TT" }, { method: "D1" }, { pf: 0.9 }, { one: "L3", pf: 0.9 },
  { trip5sA: 250 }, { one: "L1", system: "TT", drop: { mvPerAmpM: 2.8 } }, { one: "L1", supplied: 1 }].map(input);

test("every complete feeder passes", () => {
  // The one with trip5sA has a run too long for the magnetic release.
  inputs[7].feeder.cable.lengthM = 100;
  for (const item of inputs) assert.equal(run(item).pass, true, JSON.stringify(run(item)));
  assert.equal(run(inputs[7]).fault.seconds, 5);
});

test("without any one field no feeder passes, and only the criteria that need it are open", () => {
  let removed = 0;
  for (const item of inputs) {
    const expected = needs(item);
    const whole = run(item);
    const needed = new Set(Object.values(expected).flat());
    for (const path of leaves(item)) {
      const field = path.join(".");
      // Absent and undefined are the same.
      for (const result of [run(change(item, path, undefined)), run(drop(item, path))]) {
        for (const name of criteria) {
          if (!expected[name].includes(field)) assert.deepEqual(result[name], whole[name], `${field} ${name}`);
          else assert.ok(result[name].missing.some(at => field === at || field.startsWith(at)), `${field} ${name}`);
        }
        if (needed.has(field)) assert.equal(result.pass, null, field);
      }
      removed++;
    }
    // Every field that is needed was among those removed.
    for (const field of needed) assert.ok(leaves(item).some(path => path.join(".") === field), field);
  }
  assert.ok(removed > 200);
});

test("what is absent goes on as absent, and the next cable and circuit name it", () => {
  const { from, feeder, rules } = input();
  const next = to => assessFeeder(to, { ...feeder, id: "g" }, rules);
  const without = (path, base = { from, feeder, rules }) => run(drop(base, path.split("."))).to;
  const noZe = without("from.supply.ze");
  assert.equal("ze" in noZe.supply, false);
  assert.deepEqual(next(noZe).fault, { missing: ["from.supply.ze"] });
  for (const path of ["feeder.cable.lengthM", "feeder.cable.operatingC", "feeder.cable.mm2", "from.supply.u0"]) {
    const to = without(path);
    assert.equal("lostPercent" in to, false, path);
    assert.ok(next(to).drop.missing.includes("from.lostPercent"), path);
    assert.equal(next(to).pass, null);
  }
  const circuit = { id: "c", loads: [{ phase: "L1", amps: 10, pf: 1 }], device: { ...feeder.device, inA: 16 },
    cable: { ...feeder.cable, mm2: 2.5, cpcMm2: 2.5 } };
  assert.deepEqual(assessCircuit(noZe.supply, circuit, rules).fault, { missing: ["supply.ze"] });
});

test("the limits and the breaker do not stop what the next board needs", () => {
  const { from, feeder, rules } = input();
  const whole = run({ from, feeder, rules }).to;
  assert.deepEqual(assessFeeder(from, { ...feeder, device: undefined }, {}).to, whole);
  assert.deepEqual(whole.supply, { ...from.supply, ze: whole.supply.ze });
  assert.ok(whole.supply.ze > from.supply.ze);
});

test("nothing declared lists the first choices", () => {
  const result = assessFeeder({ supply: {} }, {}, {});
  assert.deepEqual(result.fault, { missing: ["from.supply.system"] });
  assert.deepEqual(result.drop, { missing: ["feeder.amps", "from.supply.u0", "from.lostPercent", "feeder.cable.lengthM",
    "feeder.cable.drop", "rules.maxDropPercent"] });
  assert.deepEqual([result.ib, result.neutralA, result.pass, result.warnings], [null, null, null, []]);
  assert.deepEqual(result.to, { supply: {} });
});

test("a coefficient serves one line or three equal ones, and unequal lines ask for the reactance", () => {
  const base = input({ drop: { mvPerAmpM: 2.4 }, pf: 0.9 });
  const at = amps => run({ ...base, feeder: { ...base.feeder, amps } });
  assert.deepEqual(at({ L1: 31, L2: 22, L3: 5 }).drop.missing, ["feeder.cable.drop.xOhmKm"]);
  assert.match(at({ L1: 31, L2: 22, L3: 5 }).drop.reason, /mV\/A\/m/);
  assert.equal(at({ L1: 31, L2: 31, L3: 31 }).drop.pass, true);
  const other = run({ ...base, feeder: { ...base.feeder, amps: { L1: 9, L2: 9, L3: 9 }, pf: { L1: 1, L2: 1, L3: 0.8 } } });
  assert.deepEqual(other.drop.missing, ["feeder.cable.drop.xOhmKm"]);
  assert.equal(other.to.lostPercent, undefined);
});

test("an unrated cable refuses the capacity and leaves the rest", () => {
  const base = input();
  const { capacity, drop: row, pass } = run(change(base, ["feeder", "cable", "ambientC"], 31));
  assert.match(capacity.refused, /^Unsupported IEC rating/);
  assert.deepEqual([row, pass], [run(base).drop, null]);
});

test("invalid values are refused", () => {
  const base = input();
  const numbers = leaves(base).filter(path => typeof path.reduce((v, key) => v[key], base) === "number");
  assert.ok(numbers.length > 20);
  for (const path of numbers) {
    for (const value of [NaN, Infinity, null, "1"]) {
      assert.throws(() => run(change(base, path, value)), RangeError, path.join("."));
    }
  }
  const at = (path, value) => () => run(change(base, path.split("."), value));
  for (const [path, value] of [["feeder.amps", { L1: 0, L2: 0, L3: 0 }], ["feeder.phases", 1],
    ["feeder.amps", { L1: 1, N: 2 }], ["feeder.amps", { ABC: 3 }], ["feeder.amps", 5], ["feeder.amps", null],
    ["feeder.amps.L1", -1], ["feeder.pf", 0], ["feeder.pf", 1.01], ["feeder.pf", { L1: 1, L2: 1, L3: 1, N: 1 }],
    ["feeder.pf.L1", 0], ["feeder.pf", null], ["feeder.pf", "1"], ["from.supply.phases", 1], ["from.lostPercent", 2],
    ["from.lostPercent", null], ["from.lostPercent", { L4: 0 }], ["from.lostPercent.L1", 100], ["from.supply", undefined],
    ["from", null], ["feeder", null], ["rules", null], ["feeder.id", " "]]) {
    assert.throws(at(path, value), RangeError, `${path} ${JSON.stringify(value)}`);
  }
  assert.throws(() => run(change(input({ one: "L1" }), ["feeder", "amps"], { L1: 0 })), RangeError);
  const single = change(input({ one: "L1" }), ["from", "supply", "phases"], 1);
  assert.throws(() => run(single), RangeError);
  assert.equal(run(change(single, ["from", "lostPercent"], { L1: 0.4 })).pass, true);
  assert.throws(() => run(change(input({ one: "L1" }), ["feeder", "pf"], { L1: 1, L2: 1 })), RangeError);
});
