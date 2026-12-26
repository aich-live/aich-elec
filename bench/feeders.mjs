// Compare the drop of feeders with a nodal solution under three meanings of the declared current, in points of nominal voltage.
//   npm run build && node bench/feeders.mjs [count] [seed]
//   node bench/feeders.mjs --cases 20 > cases.json     the chains that bench/feeders.py gives to pandapower
import { assessFeeder, iec } from "../dist/index.js";
import { nodalDrop } from "../test/feeder/nodal.mjs";
import { chains, u0 } from "../test/feeder/population.mjs";

const rules = { ratings: iec, maxDropPercent: 5, cmin: 0.95 };
const origin = { supply: { system: "TN-S", phases: 3, u0, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 },
  lostPercent: 0 };

/** The answers of the library for every cable of a chain. */
function answers(feeders) {
  let from = origin;
  return feeders.map(feeder => {
    const result = assessFeeder(from, feeder, rules);
    from = result.to;
    return result.drop;
  });
}

const row = values => {
  values.sort((a, b) => a - b);
  return { lowest: values[0], median: values[values.length >> 1], highest: values.at(-1),
    "above 0.1": values.filter(value => value > 0.1).length, of: values.length };
};
const rounded = object => Object.fromEntries(Object.entries(object).map(([key, value]) => [key, +value.toFixed(4)]));

function compare(count, seed) {
  const all = [...chains(count, seed)].map(chain => ({ ...chain, drops: answers(chain.feeders) }));
  const figures = {};
  for (const meaning of ["nominal", "own", "power"]) {
    const [points, each] = [[], []];
    let over = 0;
    for (const { ohms, loads, lines, drops } of all) {
      const exact = nodalDrop(ohms, loads, u0, meaning);
      drops.forEach((drop, k) => {
        const most = Math.max(...lines[k].map(line => exact[k][line]));
        points.push(drop.lostPercent - most);
        for (const line of lines[k]) {
          const { lostPercent } = drop.lines[`L${line + 1}`];
          each.push(lostPercent - exact[k][line]);
          if (lostPercent <= rules.maxDropPercent && exact[k][line] > rules.maxDropPercent) over++;
        }
      });
    }
    figures[`${meaning}, points`] = rounded(row(points));
    figures[`${meaning}, every line, points`] = { ...rounded(row(each)), "passes above the limit": over };
  }
  console.table(figures);
}

/** One cable: the most that a line loses in any state of the others, over the larger of all together and alone. */
function states(count, seed) {
  const ratios = [];
  for (const { feeders: [feeder] } of chains(count, seed)) {
    if (!("L2" in feeder.amps) || !("L1" in feeder.amps)) continue;
    const worst = on => {
      const amps = Object.fromEntries(Object.entries(feeder.amps).map(([line, value], k) => [line, on & (1 << k) ? value : 0]));
      return Object.values(amps).some(Boolean) ? assessFeeder(origin, { ...feeder, amps }, rules).drop.lostPercent : 0;
    };
    const asked = Math.max(...[7, 1, 2, 4].map(worst));
    ratios.push(100 * (Math.max(asked, ...[3, 5, 6].map(worst)) / asked - 1));
  }
  const { "above 0.1": _, ...figures } = row(ratios);
  console.log("two lines on, above the larger of all together and each alone, % of the drop:", rounded(figures));
}

if (process.argv[2] === "--cases") {
  const wanted = Number(process.argv[3]);
  const cases = [...chains(1500)].filter((_, index) => index % Math.floor(1500 / wanted) === 0).slice(0, wanted);
  console.log(JSON.stringify({ u0, cases: cases.map(({ feeders, loads, lines, ohms }) => ({ loads, lines, ohms,
    library: answers(feeders).map(({ lostPercent }) => lostPercent),
    nominal: nodalDrop(ohms, loads, u0), power: nodalDrop(ohms, loads, u0, "power") })) }));
} else {
  const [count, seed] = [Number(process.argv[2] ?? 1500), Number(process.argv[3] ?? 11)];
  compare(count, seed);
  states(count, seed);
}
