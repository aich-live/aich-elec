// Synthetic dwelling shared by the interactive diagram and the throughput measurement.
// Each branch has a separate route and equal line, neutral and protective conductor areas.
export const supply = {
  system: "TN-S", phases: 1, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000,
};

function branch(id, amps, inA, mm2, lengthM, factor) {
  return { id, amps, inA, mm2, lengthM, factor };
}

export const branches = [
  branch("Garage sockets", 16, 20, 2.5, 46, 0.3),
  branch("EV charger", 30, 32, 6, 32, 1),
  branch("Cooker", 28, 32, 6, 12, 0.5),
  branch("Kitchen sockets", 17, 20, 2.5, 18, 0.5),
  branch("Water heater", 19, 20, 4, 24, 0.6),
  branch("Living room AC", 10, 16, 2.5, 22, 0.7),
  branch("Bedroom AC", 7, 10, 1.5, 28, 0.7),
  branch("Hall lighting", 2, 6, 1.5, 15, 1),
  branch("Garden lighting", 3, 6, 1.5, 54, 1),
  branch("Bedroom sockets", 9, 16, 2.5, 26, 0.4),
  branch("Laundry sockets", 12, 16, 2.5, 20, 0.5),
  branch("Fridge", 2, 6, 1.5, 14, 1),
];

export function defaults() {
  return { method: "C", ambientC: 30, lengths: branches.map(b => b.lengthM) };
}

export function schedule(ratings, { method, ambientC, lengths } = defaults()) {
  const circuits = branches.map(({ id, amps, inA, mm2 }, index) => ({
    id,
    loads: [{ phase: "L1", amps, pf: 1 }],
    device: { curve: "B", inA, breakingA: 10000, letThroughA2s: 13225 },
    cable: {
      material: "Cu", insulation: "PVC", method, mm2, cpcMm2: mm2,
      lengthM: lengths[index], grouping: 1, ambientC, operatingC: 70, drop: { xOhmKm: 0 },
    },
  }));
  const demand = Object.fromEntries(branches.map(b => [b.id, b.factor]));
  const rules = { ratings, demand, maxDropPercent: 5, cmin: 0.95 };
  return { circuits, rules };
}
