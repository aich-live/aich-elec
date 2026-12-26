// Inputs for the shared performance check of aich-live/.github. Synthetic circuits and modules only.
// Every case also runs with the last release, so a case for assessFeeder can join once a release has it.
const supply = { system: "TN-S", phases: 1, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
const areas = [1.5, 2.5, 4, 6, 10, 16, 25, 35];
const ampsOf = [6, 10, 16, 20, 25, 32, 40, 50, 63];
const wire = { material: "Cu", insulation: "PVC", method: "C", grouping: 1, ambientC: 30, operatingC: 70 };
const offered = mm2 => ({ mm2, cpcMm2: mm2, drop: { xOhmKm: 0.08 } });
const breaker = inA => ({ curve: "B", inA, breakingA: 10000, letThroughA2s: 13225 });

function board(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `c${i}`, loads: [{ phase: "L1", amps: 4 + i % 9, pf: 1 }], device: breaker(16),
    cable: { ...wire, ...offered(2.5), lengthM: 10 + i % 30 },
  }));
}

export default [
  {
    name: "check a board, by circuits",
    size: 24,
    prepare({ checkBoard, iec }, size) {
      const circuits = board(size);
      const demand = Object.fromEntries(circuits.map(({ id }) => [id, 0.5]));
      return { checkBoard, circuits, rules: { ratings: iec, demand, maxDropPercent: 5, cmin: 0.95 } };
    },
    run: ({ checkBoard, circuits, rules }) => checkBoard(supply, circuits, rules),
  },
  {
    name: "choose a circuit, by length of the offer",
    size: 24,
    prepare({ chooseCircuit, iec }, size) {
      // The run is too long for every small cable, so the search goes through the offer.
      const draft = { id: "a", loads: [{ phase: "L1", amps: 15, pf: 1 }], cable: { ...wire, lengthM: 90 } };
      const sizes = Array.from({ length: size }, (_, i) =>
        ({ ...offered(areas[i % areas.length]), cpcMm2: 1 + i / size }));
      const offer = { devices: ampsOf.map(breaker), sizes };
      return { chooseCircuit, draft, offer, rules: { ratings: iec, demand: { a: 1 }, maxDropPercent: 0.5, cmin: 0.95 } };
    },
    run: ({ chooseCircuit, draft, offer, rules }) => chooseCircuit(supply, draft, offer, rules),
  },
  {
    name: "limits of a cable, by circuits",
    size: 12,
    prepare: ({ circuitLimits, iec }, size) => ({
      circuitLimits, circuits: board(size), rules: { ratings: iec, maxDropPercent: 5, cmin: 0.95 },
    }),
    run: ({ circuitLimits, circuits, rules }) => circuits.map(({ id, loads }) => circuitLimits(
      { system: "TN-S", phases: 1, u0: 230, lineVoltage: 400 }, { id, loads, cable: wire }, offered(4),
      { inA: 16, curve: "B" }, rules)),
  },
  {
    name: "string layouts, by modules",
    entry: "/solar",
    size: 16,
    prepare: ({ stringLayouts }, modules) => ({ stringLayouts, modules }),
    run({ stringLayouts, modules }) {
      const module = { vocV: 40, vmpV: 33, iscA: 12, impA: 11, betaVocPerC: -0.0025, betaVmpPerC: -0.003,
        maxSystemV: 1000, seriesFuseA: 25, currentFactor: 1 };
      const tracker = { minV: 90, maxV: 900, maxInputA: 30, maxShortCircuitA: 50 };
      const inverter = { phases: 3, acMaxA: 16, dcMaxV: 1000, trackers: [tracker, tracker] };
      return stringLayouts(module, inverter, { minC: 0, maxC: 70 }, { modules });
    },
  },
];
