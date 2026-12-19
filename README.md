# aich-elec

TypeScript and ESM for Node.js 22+. The functions evaluate declared radial AC circuits.
They do not select conductors, assign phases, route cables or infer loads.

Run `npm ci` before building or testing. `npm test` runs aich-numcheck, TypeScript and
`node --test`. `npm run prepack` builds JavaScript and declarations in `dist`.

## One circuit

The example uses synthetic project inputs. The demand factor, voltage limit, conductor
properties and device energy must come from the project and device data.

```js
import { checkBoard, iec } from "aich-elec";

const supply = {
  system: "TN-S", phases: 1, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000,
};
const rules = { ratings: iec, demand: { kitchen: 1 }, maxDropPercent: 5, cmin: 0.95 };
const circuit = {
  id: "kitchen",
  loads: [{ phase: "L1", watts: 2300, pf: 1 }],
  cable: {
    material: "Cu", insulation: "PVC", method: "C", mm2: 2.5, cpcMm2: 1.5,
    lengthM: 20, grouping: 1, ambientC: 30, operatingC: 70,
    rho20: 0.018, alpha: 0.004, drop: { xOhmKm: 0 },
  },
  device: { curve: "B", inA: 16, breakingA: 6000, letThroughA2s: 13225 },
  disconnectS: 0.4,
};
const board = checkBoard(supply, [circuit], rules);
console.log(board.rows[0]); // Ib 10 A, Iz 27 A, drop 3.456 V, Zs 0.6608 ohm
```

`checkCircuit(supply, circuit, rules)` returns one schedule row. Each row includes the
declared equipment, design demand, capacity, drop, fault, thermal and breaking results.
The clause fields identify the applied criteria. A failed criterion sets `pass` to false.
Invalid declarations and unsupported table entries throw. Board IDs must be unique.
The board reports the sum of apparent loads, phase currents and their maximum spread.
Unused phases on a single-phase supply read zero and are excluded from the spread.

## Units

| Fields | Units or domain |
| --- | --- |
| u0, lineVoltage, volts | V phase-neutral, V line-line, V drop or touch voltage |
| ze, ra, r1, r2, zs | Ω including TT electrode and protective path in ra |
| prospectiveA, breakingA, inA, amps, deltaA, ib, it, iz, i2, ia, phaseA, spreadA | A |
| watts, va, totalVA | W input power, VA, VA |
| pf, demand by circuit ID, cmin, ci | dimensionless, greater than zero through one |
| ca, cg, grouping | temperature factor, grouping factor, circuit count including this circuit |
| mm2, cpcMm2, minimumMm2 | mm² |
| lengthM, ambientC, operatingC | one-way m, °C, °C |
| rho20, alpha, xOhmKm | Ω·mm²/m at 20 °C, 1/°C, Ω/km per conductor |
| mvPerAmpM, vdPercent, maxDropPercent | mV/A/m, %, % |
| disconnectS, letThroughA2s, k | s, A²s, A·√s/mm² |

## Data sources and scope

- IEC 60364-5-52:2009 C.52.1, [Schneider G21][ratings]. `iec` uses unburied method C,
  two loaded conductors for a phase-neutral circuit and three for balanced loads.
  Cu sizes are 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50 and 70 mm². Al spans 2.5 through
  25 mm² in the same series. Both PVC and XLPE are supported.
- IEC 60364-5-52:2009 B.52.14 and B.52.17, [Schneider G12 and G16][air].
  Air temperatures are 30, 35 and 40 °C. Bunched groups cover one through nine circuits.
  Optional project factor ci defaults to unity. There is no interpolation.
- EIT 2001-56 Table 5-20, [Thai Yazaki Technical Data A24][thai]. Select `ratings: eit`
  and method `"group2-single"` for single-core Cu PVC in group 2 conduit at 40 °C,
  one circuit, two or three loaded conductors, sizes 1.5, 2.5, 4, 6 and 10 mm².
  Other EIT values are unverified and omitted. Only the capacity data change.
  Protection and voltage criteria remain IEC. Custom ratings implement the exported
  `Ratings` interface with a source and a factors function.
- IEC 60364-4-43:2008 Table 43A, [Schneider G52][heat]. The same material and insulation
  apply to both cores including the CPC. Initial temperatures are bounded by 70 °C for
  PVC and 90 °C for XLPE. Both areas are limited to 300 mm².
- IEC 60898-1:2015 Table 7, [ABB MCB technical details][abb]. Conventional tripping
  current is 1.45 In. B, C and D magnetic thresholds use 5, 10 and 20 times In.
  Coordination and breaking checks use IEC 60364-4-43:2008 433.1 and 434.5.1.
- IEC 60364-4-41:2005+A1:2017 411.4 and 411.5.3, [Schneider F19][tn] and [F12][tt].
  The TT threshold is 50 V. TN-S and TN-C-S require a declared 0.4 or 5 s limit.
  Both use the guaranteed magnetic region within 0.1 s. Slower thermal operation
  that could satisfy a 5 s limit is outside this model.

## Calculation limits

Each circuit uses L1, L2, L3 or balanced ABC throughout. Single-phase supplies use L1.
Use watts with lagging pf or amps. Amp inputs also require pf for the R/X method.
The design current sums magnitudes with one explicit demand factor per circuit.
There is no phasor cancellation, harmonic model, neutral sizing or feeder accumulation.
For tabulated drop use `drop: { mvPerAmpM: 18 }` with a project coefficient already
accounting for topology and power factor. R/X uses linear resistivity correction from
20 °C, equal line and neutral areas, and the declared operating temperature.
TN uses scalar Ze plus hot line and CPC resistances, without loop reactance.

TT requires supply ra and checks `rcd: { deltaA: 0.03, type: "A" }` using the declared
sensitivity. Missing RCD protection fails TT. Type is recorded only. RCD selection,
time verification, additional protection, selectivity and backup protection are excluded.
Supply prospective current applies at every device. The adiabatic check needs a declared
upper bound on let-through energy covering both fault paths for clearing times up to 5 s.
The verdict covers only the listed calculations.

Worked checks in `test/check.test.js` use Schneider Electrical Installation Guide
[examples G31 and G32][drop] for individual cable drops, [F11][tt] for TT sensitivity
and [the iC60N example after G53][heat] for thermal energy.

[ratings]: https://www.electrical-installation.org/enwiki/Recommended_simplified_approach_for_cable_sizing
[air]: https://www.electrical-installation.org/enwiki/General_method_for_cable_sizing
[thai]: https://www.poonsincable.co.th/wp-content/uploads/2020/01/YAZAKI.pdf#page=33
[abb]: https://library.e.abb.com/public/c874b174d67c4892b7d28f5b94aa48b9/B_ELSB_Cat_2022_01_MCBs.pdf#page=6
[tn]: https://www.electrical-installation.org/enwiki/TN_system_-_Principle
[tt]: https://www.electrical-installation.org/enwiki/TT_system_-_Principle
[drop]: https://www.electrical-installation.org/enwiki/Calculation_of_voltage_drop_in_steady_load_conditions
[heat]: https://www.electrical-installation.org/enwiki/Verification_of_the_withstand_capabilities_of_cables_under_short-circuit_conditions
