// A fixed grid of synthetic circuits shared by the tests. No value describes a real installation.
export function* grid() {
  const wires = [["C", 30], ["B1", 35], ["E", 40], ["A1", 30], ["D2", 25], ["D1", 20], ["F", 30]];
  for (const phase of ["L1", "ABC"]) {
    for (const [method, ambientC] of wires) {
      for (const mm2 of [1.5, 2.5, 6, 16, 70]) {
        for (const lengthM of [7, 31.4]) {
          for (const drop of [{ xOhmKm: 0.08 }, { mvPerAmpM: 11 }]) {
            for (const system of ["TN-S", "TT"]) yield build(phase, method, ambientC, mm2, lengthM, drop, system);
          }
        }
      }
    }
  }
}

function build(phase, method, ambientC, mm2, lengthM, drop, system) {
  const buried = method.startsWith("D");
  return {
    supply: { system, phases: 3, u0: 230, lineVoltage: 400, prospectiveA: 4300,
      ...(system === "TT" ? { ra: 41.3 } : { ze: 0.27 }) },
    circuit: {
      id: "a", loads: [{ phase, watts: 1900, pf: 0.9 }, { phase, amps: 3.7, pf: 0.83 }],
      device: { curve: "C", inA: 16, breakingA: 6000, letThroughA2s: 21000 },
      cable: { material: "Cu", insulation: buried ? "PVC" : lengthM > 20 ? "XLPE" : "PVC", method, mm2,
        cpcMm2: mm2, lengthM, grouping: 2, ambientC, operatingC: 70, drop,
        ...(buried ? { soilResistivity: 1.5 } : {}) },
      ...(system === "TT" ? { rcd: { deltaA: 0.3, type: "A" } } : {}),
    },
    limits: { demand: { a: 0.6 }, maxDropPercent: 3, cmin: 0.95 },
  };
}
