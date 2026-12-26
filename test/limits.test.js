// Limits against checkCircuit itself: every limit passes and the next double fails.
// The hand-computed cases use round inputs and the formulas in the README.
import test from "node:test";
import assert from "node:assert/strict";
import { checkCircuit, circuitLimits, iec } from "../dist/index.js";

const supply = { system: "TN-S", phases: 3, u0: 230, lineVoltage: 400 };
const rules = { ratings: iec, maxDropPercent: 5, cmin: 0.95 };
const wire = { material: "Cu", insulation: "PVC", method: "B1", grouping: 1, ambientC: 30, operatingC: 70 };
const size = (mm2, drop = { xOhmKm: 0.08 }, cpcMm2 = mm2) => ({ mm2, cpcMm2, drop });
const draft = (amps, cable = {}, phase = "L1") => ({ id: "a", loads: [{ phase, amps, pf: 1 }],
  cable: { ...wire, ...cable } });
const breaker = (inA, curve = "B") => ({ inA, curve });

function next(value) {
  const bits = new BigInt64Array(new Float64Array([value]).buffer);
  bits[0] += 1n;
  return new Float64Array(bits.buffer)[0];
}

/** checkCircuit at the limits, with one of them replaced. */
function at(limits, s, input, chosen, device, limit, change = {}) {
  const values = { lengthM: limits.ze?.lengthM ?? input.cable.lengthM ?? limits.lengthM, ze: s.ze ?? limits.ze?.ohm,
    ra: s.ra ?? limits.ra,
    letThroughA2s: limits.letThroughA2s, grouping: input.cable.grouping, ...change };
  const { lengthM, ze, ra, letThroughA2s, grouping } = values;
  return checkCircuit({ ...s, ...(s.system === "TT" ? { ra } : { ze }), prospectiveA: 6000 },
    { ...input, device: { ...device, breakingA: 6000, letThroughA2s },
      cable: { ...input.cable, ...chosen, lengthM, grouping } }, { ...limit, demand: { a: 1 } });
}

function* cases() {
  for (const [inA, curve] of [[6, "B"], [16, "C"], [20, "B"], [63, "C"]]) {
    for (const mm2 of [1.5, 4, 16]) {
      for (const drop of [{ xOhmKm: 0.08 }, { mvPerAmpM: 11 }]) {
        for (const phase of ["L1", "ABC"]) {
          for (const system of ["TN-C-S", "TT"]) {
            for (const lengthM of [undefined, 1.7, 12.3]) {
              for (const ze of system === "TT" ? [undefined] : [undefined, 0.35]) {
                yield { s: { ...supply, system, ze }, input: { ...draft(0.8 * inA, { lengthM }, phase),
                  ...(system === "TT" ? { rcd: { deltaA: 0.03, type: "A" } } : {}) },
                chosen: size(mm2, drop, 2.5), device: breaker(inA, curve) };
              }
            }
          }
        }
      }
    }
  }
}

test("every limit passes checkCircuit and the next double beyond it fails", () => {
  const value = { ze: limits => limits.ze?.ohm ?? null, ra: limits => limits.ra };
  const seen = { together: 0, beyond: 0, lengthM: 0, ze: 0, ra: 0, letThroughA2s: 0, grouping: 0 };
  for (const { s, input, chosen, device } of cases()) {
    const limits = circuitLimits(s, input, chosen, device, rules);
    const check = change => at(limits, s, input, chosen, device, rules, change);
    const failed = row => ["drop", "fault", "thermal", "breaking"].filter(name => !row[name].pass);
    const possible = limits.lengthM !== null && (limits.ze ?? limits.ra) !== null;
    if (!possible) continue;
    const declaredM = input.cable.lengthM;
    if (limits.ze) assert.equal(limits.ze.lengthM, declaredM ?? limits.lengthM);
    if (limits.ze?.lengthM < limits.lengthM && s.ze === undefined) {
      // The pair is exact in its run too: the impedance does not hold at a run that is noticeably longer.
      assert.deepEqual(check({ lengthM: limits.ze.lengthM * 1.001 }).fault.pass, false);
      seen.beyond++;
    }
    if (!(declaredM > limits.lengthM)) {
      assert.deepEqual(failed(check()), []);
      seen.together++;
    }
    assert.equal(check().capacity.pass, limits.capacity.pass);
    assert.equal(check({ lengthM: limits.lengthM }).drop.pass, true);
    const longer = failed(check({ lengthM: next(limits.lengthM) }));
    assert.ok(longer.includes("drop") || (s.ze !== undefined && longer.includes("fault")));
    seen.lengthM++;
    for (const field of ["ze", "ra"]) {
      const limit = value[field](limits);
      if (limit === null) continue;
      const own = { ...s, [field]: undefined };
      const reach = x => at(limits, own, input, chosen, device, rules, { [field]: x }).fault.pass;
      assert.deepEqual([reach(limit), reach(next(limit))], [true, false]);
      seen[field]++;
    }
    assert.deepEqual(failed(check({ letThroughA2s: next(limits.letThroughA2s) })).includes("thermal"), true);
    seen.letThroughA2s++;
    for (const grouping of iec.groupings) {
      assert.equal(check({ grouping }).capacity.pass, grouping <= (limits.grouping ?? 0));
      seen.grouping++;
    }
  }
  assert.ok(Object.values(seen).every(count => count > 40), JSON.stringify(seen));
});

const near = (actual, expected) => assert.ok(Math.abs(actual / expected - 1) < 1e-12, `${actual} ${expected}`);

test("hand-computed limits", () => {
  // 1. 4 mm² Cu PVC withstands (115 × 4)² = 211,600 A²s and 1.5 mm² withstands 172.5² = 29,756.25 A²s.
  const limits = chosen => circuitLimits(supply, draft(20), chosen, breaker(20), rules);
  assert.equal(limits(size(4)).letThroughA2s, 211600);
  near(limits(size(1.5)).letThroughA2s, 29756.25);
  near(limits(size(4, { xOhmKm: 0.08 }, 1.5)).letThroughA2s, 29756.25);
  // 2. 5% of 230 V is 11.5 V. At 11 mV/A/m and 20 A the run is 11.5 / 0.22 = 52.27 m.
  near(limits(size(4, { mvPerAmpM: 11 })).lengthM, 11.5 / 0.22);
  // 3. B20 trips at 100 A, so Zs is at most 0.95 × 230 / 100 = 2.185 Ω. Line and CPC of 20 m of 4 mm² at
  // 70 °C take 2 × 0.00461 × 1.1965 × 20 = 0.2206346 Ω, which leaves 1.9643654 Ω.
  const { ze } = circuitLimits(supply, draft(20, { lengthM: 20 }), size(4), breaker(20), rules);
  near(ze.ohm, 2.185 - 0.2206346);
  assert.equal(ze.lengthM, 20);
  // 4. A 30 mA device keeps 50 V up to 50 / 0.03 = 1,666.7 Ω.
  near(circuitLimits({ ...supply, system: "TT" }, { ...draft(20), rcd: { deltaA: 0.03, type: "A" } }, size(4),
    breaker(20), rules).ra, 50 / 0.03);
  // 5. 4 mm² in B1 carries 31 A. Four circuits leave 0.65 × 31 = 20.15 A and five leave 18.6 A. 2.5 mm² carries
  // 23 A, and two circuits leave 18.4 A.
  assert.equal(limits(size(4)).grouping, 4);
  assert.equal(limits(size(2.5)).grouping, 1);
  assert.equal(limits(size(1.5)).grouping, null);
});

test("with Ze declared the loop can end the run before the voltage drop", () => {
  const run = (ze, curve) => circuitLimits({ ...supply, ze }, draft(20), size(4), breaker(20, curve), rules);
  // C20 trips at 200 A: 1.0925 − 0.8 = 0.2925 Ω at 0.01103173 Ω/m.
  near(run(0.8, "C").lengthM, 0.2925 / (2 * 0.00461 * 1.1965));
  assert.equal(run(0.1, "B").lengthM, run(undefined, "B").lengthM);
  assert.equal(run(1.1, "C").lengthM, null);
  // At the longest run for 5% drop, a D breaker leaves nothing for the source.
  const open = run(undefined, "D");
  assert.ok(open.lengthM > 0);
  assert.equal(open.ze, null);
});

test("the source impedance names its run, which may be shorter than the longest one", () => {
  // C16 in 2.5 mm²: 160 A leaves 1.365625 Ω. A run of 10 m takes 2 × 0.00741 × 1.1965 × 10 Ω of it.
  const limits = circuitLimits(supply, draft(16, { lengthM: 10 }), size(2.5), breaker(16, "C"), rules);
  assert.equal(limits.ze.lengthM, 10);
  near(limits.ze.ohm, 1.365625 - 2 * 0.00741 * 1.1965 * 10);
  assert.ok(limits.lengthM > 40);
  const open = circuitLimits(supply, draft(16), size(2.5), breaker(16, "C"), rules);
  assert.equal(open.ze.lengthM, limits.lengthM);
  assert.ok(open.ze.ohm < limits.ze.ohm);
});

test("a load current without a power factor takes the worst angle", () => {
  for (const [mm2, amps, ohmKm] of [[2.5, 16, 7.41], [16, 63, 1.15], [35, 100, 0.524], [70, 160, 0.268]]) {
    for (const [phase, factor] of [["L1", 2], ["ABC", 1]]) {
      const run = pf => circuitLimits(supply, { ...draft(1, { method: "E" }), loads: [{ phase, amps, pf }] }, size(mm2),
        breaker(amps), rules).lengthM;
      // Drop per metre is current times |z|, both ways for one phase. For three it is √3 of 400 V, or once of 230.94 V.
      const nominal = phase === "ABC" ? 400 / Math.sqrt(3) : 230;
      near(run(undefined), 0.05 * nominal / (factor * amps * Math.hypot(ohmKm / 1000 * 1.1965, 0.00008)));
      for (let pf = 0.01; pf <= 1; pf += 0.01) assert.ok(run(undefined) <= run(pf) * (1 + 1e-12), `${mm2} ${pf}`);
    }
  }
  const tabulated = pf => circuitLimits(supply, { ...draft(1), loads: [{ phase: "L1", amps: 16, pf }] },
    size(2.5, { mvPerAmpM: 18 }), breaker(16), rules).lengthM;
  assert.equal(tabulated(undefined), tabulated(0.7));
});

test("the buried grouping warning of checkCircuit is given at the declared and at the greatest grouping", () => {
  const s = { ...supply, ze: 0.2 };
  const seen = { both: 0, greatest: 0, none: 0 };
  for (const method of ["D1", "D2"]) {
    for (const soilResistivity of [1, 2.5]) {
      for (const grouping of [1, 2, 3, 4]) {
        for (let amps = 6; amps <= 32; amps++) {
          const input = draft(amps, { method, soilResistivity, grouping, ambientC: 20, lengthM: 10 }, "ABC");
          const limits = circuitLimits(s, input, size(4), breaker(32), rules);
          const warnings = value => at(limits, s, input, size(4), breaker(32), rules, { grouping: value }).warnings;
          const [stated, greatest] = [warnings(grouping), limits.grouping ? warnings(limits.grouping) : []];
          assert.deepEqual(limits.warnings, stated.length ? stated : greatest);
          seen[stated.length ? "both" : greatest.length ? "greatest" : "none"]++;
        }
      }
    }
  }
  assert.ok(Object.values(seen).every(count => count > 0), JSON.stringify(seen));
});

test("a protective device for residual current is needed for a limit on TT", () => {
  const limits = circuitLimits({ ...supply, system: "TT" }, draft(20), size(4), breaker(20), rules);
  assert.deepEqual([limits.ra, limits.ze], [null, null]);
});

test("an unrated combination refuses the capacity and leaves the other limits", () => {
  const rated = circuitLimits(supply, draft(20), size(4), breaker(20), rules);
  const unrated = circuitLimits(supply, draft(20, { ambientC: 31 }), size(4), breaker(20), rules);
  assert.match(unrated.capacity.refused, /^Unsupported IEC rating/);
  assert.equal(unrated.grouping, null);
  for (const field of ["lengthM", "ze", "letThroughA2s"]) assert.deepEqual(unrated[field], rated[field]);
});

test("invalid values are refused, also in a field that has a limit", () => {
  const call = (s = {}, cable = {}, device = {}, chosen = {}, limit = {}) => () => circuitLimits({ ...supply, ...s },
    draft(20, cable), { ...size(4), ...chosen }, { ...breaker(20), ...device }, { ...rules, ...limit });
  assert.doesNotThrow(call());
  for (const loads of [null, undefined, {}, [], [null], [undefined], "ab", [{ phase: "L1", watts: 100 }]]) {
    assert.throws(() => circuitLimits(supply, { ...draft(20), loads }, size(4), breaker(20), rules), RangeError);
  }
  for (const s of [null, undefined]) {
    assert.throws(() => circuitLimits(s, draft(20), size(4), breaker(20), rules), RangeError);
  }
  for (const bad of [call({ ze: 0 }), call({ prospectiveA: -1 }), call({ system: "IT" }), call({ u0: NaN }),
    call({}, { lengthM: 0 }), call({}, { grouping: 1.5 }), call({}, { method: 5 }), call({}, {}, { inA: 0 }),
    call({}, {}, { letThroughA2s: -1 }), call({}, {}, { breakingA: NaN }), call({}, {}, {}, { mm2: 0 }),
    call({}, {}, {}, {}, { cmin: 2 }), call({}, {}, {}, {}, { maxDropPercent: 0 }),
    call({}, { method: "D1", ambientC: 20, soilResistivity: -1 })]) assert.throws(bad, RangeError);
});
