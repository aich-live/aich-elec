// Assess partly declared circuits against checkCircuit and against the fields each criterion needs.
import test from "node:test";
import assert from "node:assert/strict";
import { assessCircuit, checkCircuit, iec } from "../dist/index.js";
import { grid } from "./grid.mjs";

const criteria = ["capacity", "drop", "fault", "thermal", "breaking"];
const cable = names => names.map(name => `circuit.cable.${name}`);
const metal = cable(["material", "insulation", "mm2"]);
const loads = ["circuit.loads.0.phase", "circuit.loads.0.watts", "circuit.loads.0.pf", "circuit.loads.1.phase",
  "circuit.loads.1.watts"];

/** The fields each criterion needs, written out independently of the library. */
function needs({ supply, circuit }) {
  const balanced = circuit.loads[0].phase === "ABC";
  const voltage = balanced ? "supply.lineVoltage" : "supply.u0";
  const reactive = "xOhmKm" in circuit.cable.drop;
  const buried = circuit.cable.method.startsWith("D");
  const phases = circuit.loads[0].phase === "L1" ? [] : ["supply.phases"];
  return {
    capacity: [...phases, ...loads, voltage, "circuit.device.inA", ...metal, ...cable(["method", "grouping", "ambientC"]),
      ...(buried ? cable(["soilResistivity"]) : []), "rules.ratings"],
    drop: [...phases, ...loads, voltage, ...cable(["lengthM"]), "rules.maxDropPercent",
      ...(reactive ? ["circuit.loads.1.pf", ...metal, ...cable(["operatingC", "drop.xOhmKm"])]
        : cable(["drop.mvPerAmpM"]))],
    fault: supply.system === "TT" ? ["supply.system", "supply.ra", "circuit.rcd.deltaA"]
      : ["supply.system", "supply.ze", "supply.u0", "rules.cmin", "circuit.device.curve", "circuit.device.inA",
        ...metal, ...cable(["cpcMm2", "lengthM", "operatingC"])],
    thermal: [...metal, ...cable(["cpcMm2"]), "circuit.device.letThroughA2s"],
    breaking: ["supply.prospectiveA", "circuit.device.breakingA"],
  };
}

const complete = [...grid()].flatMap(item => {
  const input = { supply: item.supply, circuit: item.circuit, rules: { ...item.limits, ratings: iec } };
  try {
    return [{ input, row: checkCircuit(input.supply, input.circuit, input.rules) }];
  } catch {
    return [];
  }
});

function leaves(value, path = []) {
  if (value === iec || typeof value !== "object") return [path];
  return Object.entries(value).flatMap(([key, item]) => leaves(item, [...path, key]));
}

function change(value, path, replacement) {
  if (value === iec || !path.length) return replacement;
  const [key, ...rest] = path;
  const copy = Array.isArray(value) ? [...value] : { ...value };
  copy[key] = change(copy[key], rest, replacement);
  return copy;
}
/** A load current may be declared in watts or amperes. The missing path names watts. */
const named = path => path.join(".").replace(/(loads\.\d+\.)amps$/, "$1watts");
const run = ({ supply, circuit, rules }) => assessCircuit(supply, circuit, rules);

test("complete input gives the rows of checkCircuit", () => {
  assert.ok(complete.length > 400);
  for (const { input, row } of complete) {
    const result = run(input);
    for (const name of [...criteria, "ib", "warnings", "pass"]) {
      assert.equal(JSON.stringify(result[name]), JSON.stringify(row[name]), name);
    }
  }
});

test("each absent field is listed by the criteria that need it and changes no other row", () => {
  for (const { input, row } of complete) {
    const expected = needs(input);
    for (const path of leaves(input)) {
      const result = run(change(input, path, undefined));
      const field = named(path);
      for (const name of criteria) {
        if (expected[name].includes(field)) assert.deepEqual(result[name], { missing: [field] }, field + name);
        else assert.equal(JSON.stringify(result[name]), JSON.stringify(row[name]), field + name);
      }
      const rows = criteria.map(name => result[name].pass);
      assert.equal(result.pass, rows.includes(false) ? false : rows.includes(undefined) ? null : true);
    }
  }
});

test("an invalid value is refused even where its criterion lacks another field", () => {
  const { input } = complete[0];
  const numbers = leaves(input).filter(path => typeof path.reduce((v, key) => v[key], input) === "number");
  assert.ok(numbers.length > 15);
  for (const path of numbers) {
    for (const value of [NaN, null, "1"]) {
      const { supply, circuit, rules } = change(input, path, value);
      assert.throws(() => assessCircuit(supply, circuit, rules), RangeError, path.join("."));
    }
  }
  for (const [s, c, r] of [
    [{ system: "IT" }, {}, {}], [{ ze: -1 }, {}, {}], [{ ra: 0 }, {}, {}], [{}, { cable: { mm2: 0 } }, {}],
    [{}, { device: { curve: "K" } }, {}], [{}, { cable: { material: "Fe" } }, {}], [{}, {}, { cmin: 2 }],
    [{}, { loads: [{ pf: 1.1 }] }, {}], [{}, { loads: [{ watts: 1, amps: 1 }] }, {}],
    [{ phases: 1 }, { loads: [{ phase: "L2" }] }, {}], [{}, { loads: [{ phase: "L1" }, { phase: "L2" }] }, {}],
    [{}, { cable: { ambientC: 40, operatingC: 30 } }, {}], [{}, { id: "a" }, { demand: { a: 2 } }],
    [{}, { rcd: { type: " " } }, {}], [{}, { cable: { drop: { xOhmKm: 0, mvPerAmpM: 1 } } }, {}],
    [null, {}, {}], [{}, { loads: null }, {}], [{}, { loads: {} }, {}], [{}, { loads: [undefined] }, {}],
    [{}, { loads: [null] }, {}], [{}, { loads: "ab" }, {}],
  ]) assert.throws(() => assessCircuit(s, c, r), RangeError, JSON.stringify([s, c, r]));
});

test("an empty declaration lists what can be named before the choices it depends on", () => {
  const result = assessCircuit({}, {}, {});
  assert.deepEqual(result.fault, { missing: ["supply.system"] });
  assert.deepEqual(result.drop, { missing: ["circuit.loads", "circuit.cable.lengthM", "circuit.cable.drop",
    "rules.maxDropPercent"] });
  assert.deepEqual([result.ib, result.pass, result.warnings], [null, null, []]);
});

test("a phase that only a three-phase supply has never passes without the supply's phases", () => {
  let changed = 0;
  for (const { input } of complete) {
    const { phase } = input.circuit.loads[0];
    const { phases: _, ...supply } = input.supply;
    const result = assessCircuit(supply, input.circuit, input.rules);
    if (phase === "L1") continue;
    assert.notEqual(result.pass, true);
    assert.deepEqual([result.capacity, result.ib], [{ missing: ["supply.phases"] }, null]);
    changed++;
  }
  assert.ok(changed > 40);
});

test("TT without a residual current device fails, as in checkCircuit", () => {
  const { fault } = assessCircuit({ system: "TT", ra: 20 }, {}, {});
  assert.equal(fault.pass, false);
  assert.equal(fault.volts, null);
});

test("an unsupported rating refuses the capacity criterion and leaves every other row", () => {
  let refused = 0;
  for (const { input, row } of complete) {
    for (const [field, value] of [["ambientC", 31], ["grouping", 10], ["method", "F"], ["mm2", 3]]) {
      const changed = change(input, ["circuit", "cable", field], value);
      const { supply, circuit, rules } = changed;
      const result = run(changed);
      let message;
      assert.throws(() => checkCircuit(supply, circuit, rules), error => {
        message = error.message;
        return error instanceof RangeError;
      });
      assert.deepEqual(result.capacity, { refused: message });
      assert.match(message, /^Unsupported IEC rating/);
      for (const name of field === "mm2" ? ["breaking"] : criteria.slice(1)) {
        assert.equal(JSON.stringify(result[name]), JSON.stringify(row[name]), field + name);
      }
      assert.equal(result.pass, criteria.slice(1).some(name => result[name].pass === false) ? false : null);
      assert.deepEqual([result.ib, result.warnings], [row.ib, []]);
      refused++;
    }
  }
  assert.equal(refused, 4 * complete.length);
});

test("a missing field comes before a refusal, and an invalid value is never one", () => {
  const { input } = complete.find(item => item.input.circuit.cable.method === "D1");
  const set = (field, value, from = input) => change(from, ["circuit", "cable", field], value);
  const both = change(set("ambientC", 31), ["circuit", "device", "inA"], undefined);
  assert.deepEqual(run(both).capacity, { missing: ["circuit.device.inA"] });
  assert.match(run(set("soilResistivity", 9)).capacity.refused, /soilResistivity=9/);
  for (const [field, value] of [["soilResistivity", -1], ["soilResistivity", NaN], ["method", 5], ["ambientC", NaN],
    ["grouping", 1.5]]) {
    assert.throws(() => run(set(field, value)), RangeError, field);
    assert.throws(() => run(set("mm2", undefined, set(field, value))), RangeError, field);
  }
});

test("a provider's own fault and an invalid factor are not refusals", () => {
  const { input: { supply, circuit, rules } } = complete[0];
  const using = factors => () => assessCircuit(supply, circuit, { ...rules, ratings: { source: "test", factors } });
  assert.throws(using(() => { throw new TypeError("broken"); }), TypeError);
  assert.throws(using(() => ({ it: NaN, ca: 1, cg: 1 })), RangeError);
});
