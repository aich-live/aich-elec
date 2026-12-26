// Random circuits from a seed, valid and invalid, for the comparisons with an earlier build.
/** mulberry32: a 32-bit generator, so a seed gives the same circuits everywhere. */
let seed = 0;
export function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const pick = values => values[Math.floor(random() * values.length)];
export const between = (low, high) => low + random() * (high - low);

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

export function* circuits(count, start) {
  seed = start;
  for (let index = 0; index < count; index++) yield build();
}

export function attempt(run) {
  try {
    return { value: run() };
  } catch (error) {
    return { error };
  }
}
