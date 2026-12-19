# aich-elec

TypeScript and ESM for Node.js 22+. The functions evaluate declared radial AC circuits.
They do not select conductors, assign phases, route cables or infer loads.

Run `npm ci` before building or testing. `npm test` runs aich-numcheck, TypeScript and
`node --test`. `npm run prepack` builds JavaScript and declarations in `dist`.

## One circuit

The example uses synthetic project inputs. The demand factor, voltage limit
and device energy must come from the project and device data.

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
    drop: { xOhmKm: 0 },
  },
  device: { curve: "B", inA: 16, breakingA: 6000, letThroughA2s: 13225 },
};
const board = checkBoard(supply, [circuit], rules);
console.log(board.rows[0]); // Ib 10 A, Iz 27 A, drop 3.5435544 V, Zs 0.67247392 ohm
```

`checkCircuit(supply, circuit, rules)` returns one schedule row. Each row includes the
declared equipment, full design current, capacity, drop, fault, thermal and breaking results.
The clause fields identify the applied criteria. A failed criterion sets `pass` to false.
Invalid declarations and unsupported table entries throw. Board IDs must be unique.
Board totals apply the rule set's demand factors to apparent power and phase currents.
Optional rules `incomerA` (positive) and `maxSpreadA` (nonnegative) limit the largest
phase current and maximum phase difference in amperes. Equality passes. The board
reports `incomer` and `imbalance` as "pass", "fail" or "not assessed" for an absent limit.
Board `pass` is false for any failed row or limit, true when all rows and both limits
pass, and null otherwise. The example omits both limits, so board.pass is null.
Unused phases on a single-phase supply read zero and are excluded from the spread.

## Units

| Fields | Units or domain |
| --- | --- |
| u0, lineVoltage, volts | V phase-neutral, V line-line, V drop or touch voltage |
| ze, ra, dropR, r1, r2, zs | Ω including TT electrode and protective path in ra |
| prospectiveA, breakingA, inA, amps, deltaA, ib, it, iz, i2, ia, phaseA, spreadA | A |
| watts, va, totalVA | W input power, VA, VA |
| pf, demand by circuit ID, cmin, ci | dimensionless, greater than zero through one |
| ca, cg, grouping | temperature factor, grouping factor, circuit count including this circuit |
| soilResistivity, cs | soil thermal resistivity in K·m/W and its dimensionless factor |
| mm2, cpcMm2, minimumMm2 | mm² |
| lengthM, ambientC, operatingC | one-way m, °C, °C |
| rho20, alpha, xOhmKm | Ω·mm²/m at 20 °C, 1/°C, Ω/km per conductor |
| mvPerAmpM, vdPercent, maxDropPercent | mV/A/m, %, % |
| letThroughA2s, k | A²s, A·√s/mm² |

## Data sources and scope

- IEC 60364-5-52:2009 C.52.1, [Schneider G21][ratings]. `iec` uses methods A1, A2, B1, B2, C and E,
  two loaded conductors for a phase-neutral circuit and three for balanced loads.
  Cu sizes are 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50 and 70 mm². Al spans 2.5 through
  25 mm² in the same series. Both PVC and XLPE are supported. Dashes are unavailable.
  G21 labels A1 PVC columns 3 and 4 as two and three loaded conductors respectively.
  This gives 18 A and 19.5 A respectively at 2.5 mm² Cu.
- IEC 60364-5-52:2009 B.52.14 and B.52.17, [Schneider G12 and G16][air].
  Air temperatures are 30, 35 and 40 °C. Bunched and enclosed groups (including
  conduit) cover 1–9, 12, 16 and 20 circuits.
  Optional project factor ci defaults to unity. There is no interpolation.
- For buried multicore PVC, set `method: "D1"` (or `"D"`) for one cable per duct,
  or `"D2"` for direct burial. Use ground temperature for `ambientC` (10–60 °C in 5 °C
  steps) and declare `soilResistivity` (0.5, 0.7, 1, 1.5, 2, 2.5 or 3 K·m/W).
  Reference conditions are 20 °C, 2.5 K·m/W and 0.7 m depth. Assume uniform soil
  without drying. Capacity is `it × ca × cs × cg × ci`.
  [Schneider G20][air] gives IEC 60364-5-52:2009 B.52.4 three-loaded ratings
  for the above sizes except D2 Al (16 and 25 mm² only). Two loaded conductors
  require ducted armoured Cu per [IET Wiring Matters 87, Fig. 6][duct], BS 7671:2018+A1:2020
  Appendix 4 Table 4D4A. Other buried combinations, including XLPE, are unverified and omitted.
  [G13, G14 and G18][air] give ground, soil and touching direct burial factors
  (B.52.15, B.52.16 and B.52.18). Use 1–9, 12, 16 or 20 circuits for D2 and
  1–6 for touching ducts ([ABB vol. 2 §2.2 Table 12][buried]). No spacing credit.
  IEC 60364-5-52 Tables B.52.18 and B.52.19 tabulate buried grouping factors at
  0.7 m depth and 2.5 K·m/W soil resistivity. At other resistivities, when more than
  one circuit is grouped and `ib` is within 10% of `iz`, the circuit's `warnings` array
  recommends a project-specific thermal calculation. This does not change `pass`.
- EIT 2001-56 Table 5-20, [Thai Yazaki Technical Data A24][thai]. Select `ratings: eit`
  with `group1-single`, `group1-multi`, `group2-single` or `group2-multi` for single-core
  or multicore Cu PVC in conduit at 40 °C. One circuit with two or three loaded
  conductors is supported from 1 through 70 mm² in the catalogue series.
  [Group 1][groups] covers conduit surrounded by thermal insulation in walls or ceilings.
  Group 2 covers conduit on a wall or embedded in masonry without thermal insulation.
  Other EIT values are unverified and omitted. Only the capacity data change.
  Protection and voltage criteria remain IEC. Custom ratings implement the exported
  `Ratings` interface with a source and a factors function.
- IEC 60364-4-43:2008 Table 43A, [Schneider G52][heat]. The same material and insulation
  apply to both cores including the CPC. Thermal k assumes initial temperatures of 70 °C for
  PVC and 90 °C for XLPE. Both areas are limited to 300 mm².
- IEC 60898-1:2015 Table 7, [ABB MCB technical details][abb]. Conventional tripping
  current is 1.45 In. B, C and D magnetic thresholds use 5, 10 and 20 times In.
  Coordination and breaking checks use IEC 60364-4-43:2008 433.1 and 434.5.1.
- IEC 60364-4-41:2005+A1:2017 411.4 and 411.5.3, [Schneider F19][tn] and [F12][tt].
  The TT threshold is 50 V. TN-S and TN-C-S check magnetic operation within 0.1 s.
  Slower thermal operation and circuit-specific time limits are outside this model.

## Calculation limits

Each circuit uses L1, L2, L3 or balanced ABC throughout. Single-phase supplies use L1.
Use watts with lagging pf or amps. Amp inputs also require pf for the R/X method.
Circuit current and drop use full load magnitudes. Each ID requires a board demand factor.
There is no phasor cancellation, harmonic model, neutral sizing or feeder accumulation.
For 2.5 mm² Cu single-phase lighting at unity pf, [G30][drop] gives
`drop: { mvPerAmpM: 19 }`. Tabulated drop requires a coefficient already
accounting for topology and power factor. R/X uses linear resistivity correction from
20 °C, equal line and neutral areas, and the temperature floor below.
The [Schneider cable resistivity table][rho] gives effective 20 °C values of 0.01851
for Cu and 0.02941 for Al in Ω·mm²/m. [Table 6.14.1b][alpha] gives temperature
coefficients of 0.00393 for IACS Cu and 0.00403 for AAC per °C. Material selects both.
G30 uses rounded coefficients. At 90 °C the linear model gives about 18.88, 1.018 and
0.584 V/A/km for the G32 branch, G31 running motor and G32 feeder respectively.

TN requires positive Ze and adds hot line and CPC resistances without loop reactance.
For dropR, r1 and r2 the temperature is the greater of operatingC and the insulation rating
(70 °C PVC or 90 °C XLPE). Higher inputs do not change the thermal k assumptions.
TT ignores Ze.

TT requires supply ra and checks `rcd: { deltaA: 0.03, type: "A" }` using the declared
sensitivity. Missing RCD protection fails TT. Type is recorded only. RCD selection,
time verification, additional protection, selectivity and backup protection are excluded.
Supply prospective current applies at every device. The adiabatic check needs a declared
upper bound on let-through energy covering both fault paths for clearing times up to 5 s.
The verdict covers only the listed calculations.

The [G32 example][drop] rounds the feeder to 4.4 V line-line and 2.54 V line-neutral.
With K = 19 the total rounds to 10.1 V (4.4%).
This total uses tabulated coefficients and the rounded feeder contribution.

Worked checks in `test/check.test.js` use Schneider Electrical Installation Guide
[examples G31 and G32][drop] for individual cable drops, [F11][tt] for TT sensitivity
and [the iC60N example after G53][heat] for thermal energy.

[ratings]: https://www.electrical-installation.org/enwiki/Recommended_simplified_approach_for_cable_sizing
[air]: https://www.electrical-installation.org/enwiki/General_method_for_cable_sizing
[groups]: https://www.diw.go.th/safety/wp-content/uploads/2021/07/electrical_systemV.63.pdf#page=141
[thai]: https://www.poonsincable.co.th/wp-content/uploads/2020/01/YAZAKI.pdf#page=33
[abb]: https://library.e.abb.com/public/c874b174d67c4892b7d28f5b94aa48b9/B_ELSB_Cat_2022_01_MCBs.pdf#page=6
[tn]: https://www.electrical-installation.org/enwiki/TN_system_-_Principle
[tt]: https://www.electrical-installation.org/enwiki/TT_system_-_Principle
[drop]: https://www.electrical-installation.org/enwiki/Calculation_of_voltage_drop_in_steady_load_conditions
[heat]: https://www.electrical-installation.org/enwiki/Verification_of_the_withstand_capabilities_of_cables_under_short-circuit_conditions
[rho]: https://www.electrical-installation.org/enwiki/3-phase_short-circuit_current_(Isc)_at_any_point_within_a_LV_installation
[alpha]: https://policy.asiapacificenergy.org/sites/default/files/edl_technical_standard.pdf#page=64
[duct]: https://electrical.theiet.org/media/2716/wiring-matters-issue-87-september-2021.pdf#page=19
[buried]: https://library.e.abb.com/public/a5861200ea7c59fec1256dc50039e0ed/1SDC010001D0201.pdf#page=24
