// The feeders of the drop comparison. Synthetic, from a seed, the same everywhere.
// Fixed before the comparison: one to three cables of 10 to 70 mm² Cu and 5 to 60 m, each with a board behind it. Every
// line of a board draws nothing (12 %) or 1 A up to a share of the cable's breaker, at pf 0.8 to 1. A quarter of the
// chains end in a one-phase cable on any line, and one in five is one-phase throughout. A chain is kept if its
// greatest calculated drop is 0.1 to 5 %, the greatest drop that IEC 60364-5-52 Table G.52.1 gives for a public supply.
import { add, axes, polar, size } from "./nodal.mjs";

export const u0 = 230;
export const names = ["L1", "L2", "L3"];
const breakers = { 10: 63, 16: 80, 25: 100, 35: 125, 50: 150, 70: 190 };
/** Ω/km of Cu at 20 °C from LAPP Table T11, written out here and not taken from the library. */
const ohmKm20 = { 10: 1.83, 16: 1.15, 25: 0.727, 35: 0.524, 50: 0.387, 70: 0.268 };
const xOhmKm = 0.08;

export function generator(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const cable = (mm2, lengthM, drop = { xOhmKm }) => ({ material: "Cu", insulation: "PVC", method: "C", mm2,
  cpcMm2: mm2, lengthM, grouping: 1, ambientC: 30, operatingC: 70, drop });
export const ohms = ({ mm2, lengthM }) => ({
  r: ohmKm20[mm2] * (1 + 0.00393 * 50) * lengthM / 1000, x: xOhmKm * lengthM / 1000 });

/** What a caller does: add the currents of every board behind the cable, each at its angle to the nominal voltage. */
function flow(loads, lines) {
  const amps = {};
  const pf = {};
  for (const line of lines) {
    const sum = loads.map(row => polar(row[line].amps, -Math.acos(row[line].pf))).reduce(add);
    amps[names[line]] = size(sum);
    pf[names[line]] = size(sum) ? Math.min(1, sum[0] / size(sum)) : 1;
  }
  return { amps, pf };
}

function draw(random) {
  const pick = values => values[Math.floor(random() * values.length)];
  const between = (low, high) => low + random() * (high - low);
  const depth = pick([1, 2, 3]);
  const single = random() < 0.2;
  const last = single ? 0 : random() < 0.25 ? pick([0, 1, 2]) : null;
  const all = [0, 1, 2];
  const cables = [];
  const loads = [];
  const lines = [];
  for (let k = 0; k < depth; k++) {
    const mm2 = pick([10, 16, 25, 35, 50, 70]);
    cables.push(cable(mm2, between(5, 60)));
    lines.push(single || (k === depth - 1 && last !== null) ? [last] : all);
    loads.push(all.map(line => lines[k].includes(line) && random() >= 0.12
      ? { amps: between(1, breakers[mm2] / depth), pf: between(0.8, 1) } : { amps: 0, pf: 1 }));
  }
  return { cables, loads, lines };
}

/** Chains as the caller states them: `feeders` from the origin outwards, with the loads behind them for the nodes. */
export function* chains(count, seed = 11) {
  const random = generator(seed);
  for (let kept = 0; kept < count;) {
    const { cables, loads, lines } = draw(random);
    const flows = lines.map((here, k) => flow(loads.slice(k), here));
    if (flows.some(({ amps }) => !Object.values(amps).some(Boolean))) continue;
    const feeders = flows.map(({ amps, pf }, k) => ({ id: `f${k}`, phases: lines[k].length, amps, pf, cable: cables[k],
      device: { curve: "B", inA: breakers[cables[k].mm2], breakingA: 10000, letThroughA2s: 30000 } }));
    const worst = greatest(feeders, lines);
    if (worst < 0.1 || worst > 5) continue;
    kept++;
    yield { feeders, loads, lines, ohms: cables.map(ohms) };
  }
}

/** Greatest drop at any board by the in-phase part of each conductor's voltage, for the selection only. */
function greatest(feeders, lines) {
  const lost = [0, 0, 0];
  let worst = 0;
  feeders.forEach(({ amps, pf, cable: c }, k) => {
    const { r, x } = ohms(c);
    const currents = lines[k].map(line => polar(amps[names[line]], axes[line] - Math.acos(pf[names[line]])));
    const neutral = currents.reduce(add);
    lines[k].forEach((line, index) => {
      const sum = add(currents[index], neutral);
      const [cos, sin] = [Math.cos(axes[line]), Math.sin(axes[line])];
      lost[line] += 100 * (r * (sum[0] * cos + sum[1] * sin) + x * (sum[0] * sin - sum[1] * cos)) / u0;
      worst = Math.max(worst, lost[line]);
    });
  });
  return worst;
}
