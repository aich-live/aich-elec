# aich-elec

Calculate load current, cable capacity, voltage drop and protection checks for radial AC circuits.

[![CI](https://github.com/aich-live/aich-elec/actions/workflows/ci.yml/badge.svg)](https://github.com/aich-live/aich-elec/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT_OR_Apache--2.0-blue)](#license)

[![Dwelling board with cable, voltage drop and protection results for each circuit](https://raw.githubusercontent.com/aich-live/aich-elec/main/docs/demo.webp)](https://elec.aich.live)

**[Live demo](https://elec.aich.live)** · [Guide](https://elec.aich.live/guide) · [Examples](https://elec.aich.live/examples) · [API](https://elec.aich.live/api) · [Validation](https://elec.aich.live/validation)

**Speed:** 67,273 twelve-circuit boards per second in Node.js. [Conditions and more figures](#performance)

## Why use it
<!-- #region why -->
- Apply demand factors at the board while checking each cable at full load.
- Correct cable ratings for temperature and grouping. Unsupported combinations raise an error.
- Calculate voltage drop from resistance and reactance or a supplied mV/A/m coefficient.
- See overload, TN loop or TT touch voltage, thermal withstand and breaking checks separately.
- Choose the smallest passing pair from the devices and cable sizes you offer.
- Assess each criterion of a partly declared circuit and list the fields it still needs.
- Find the longest run and the highest source impedance and let-through energy a size holds for.
- Assess the cable between two boards with unequal lines, and hand its loss and loop impedance on to the next one.

You supply the route, loads, limits, device data and offered sizes. The library has no defaults for them.
<!-- #endregion why -->

## Performance
<!-- #region performance -->
Median throughput of version 0.3.0 over three runs for the default dwelling on Intel Xeon Platinum 8255C at 2.50 GHz (Linux x64) with Node.js v22.23.4, excluding setup and drawing.

| Calculation | Result |
| --- | --- |
| 12 circuits per board | 67,273 boards/s |
| [G31/G32 drops][drop], [F11 touch voltage][tt], [G53 withstand][heat] | 4 of 4 agree |
<!-- #endregion performance -->

## Install
<!-- #region install -->
Use ES modules with Node.js 22 or later.

```
npm install https://github.com/aich-live/aich-elec/releases/download/v0.4.0/aich-elec-0.4.0.tgz
```
<!-- #endregion install -->

## Quick start
<!-- #region quick -->
Check a synthetic 2.3 kW load. Print design current (A), corrected rating (A), drop (V) and circuit status.

```js
import { checkCircuit, iec } from "aich-elec";
const s = { system: "TN-S", phases: 1, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
const rules = { ratings: iec, demand: { line: 1 }, maxDropPercent: 5, cmin: 0.95 };
const device = { curve: "B", inA: 16, breakingA: 6000, letThroughA2s: 13225 };
const cable = { material: "Cu", insulation: "PVC", method: "C", mm2: 2.5, cpcMm2: 1.5,
  lengthM: 20, grouping: 1, ambientC: 30, operatingC: 70, drop: { xOhmKm: 0 } };
const loads = [{ phase: "L1", watts: 2300, pf: 1 }];
const circuit = { id: "line", loads, device, cable };
const row = checkCircuit(s, circuit, rules);
console.log(row.ib, row.iz, row.drop.volts.toFixed(4), row.pass);
```

```text
10 27 3.5464 true
```
<!-- #endregion quick -->

## API
<!-- #region api -->
### checkCircuit

    checkCircuit(s: Supply, c: Circuit, rules: Rules)

| Parameter | Unit | Meaning |
| --- | --- | --- |
| s | V, Ω, A | Supply voltages, earthing and prospective fault current |
| c | W or A, m, mm² | One radial circuit with loads, cable and device |
| rules | %, ratios | Rating provider, demand factors and limits |

Returns a row with `design`, `capacity`, `drop`, `fault`, `thermal`, `breaking` and `warnings`.
Check `ib`, `iz`, `vdPercent` and `zs` (null for TT). Any failed check sets `pass` to false.
Invalid ranges, mixed phases, missing demand factors and unsupported ratings raise `RangeError`.

**Data-sheet resistance.** Set `ohmKm20` on the cable for the line conductor and `cpcOhmKm20`
for the protective conductor. Each is a positive finite resistance in Ω/km at 20 °C. Each omitted
value uses the solid or stranded table for its own area and material. A flexible cable can have a
higher resistance. Both sources use the same temperature correction. A supplied `mvPerAmpM`
still controls voltage drop, while the conductor resistances determine `r1`, `r2` and the loop.

### checkBoard

    checkBoard(s: Supply, circuits: readonly Circuit[], rules: Rules)

| Parameter | Unit | Meaning |
| --- | --- | --- |
| s | V, Ω, A | Common supply |
| circuits | list | Nonempty schedule with unique IDs |
| rules | A, %, ratios | Circuit rules and optional board limits |

Returns full-load `rows`, demand-adjusted `totalVA` and `phaseA`, and the largest phase difference
`spreadA`. Single-phase spread and unused currents are zero. Optional positive `incomerA` limits
the largest current. Nonnegative `maxSpreadA` limits spread. Equality passes.
Each of `incomer` and `imbalance` reports pass, fail or not assessed.
Board `pass` is false for any failure, true if all checks pass and null if limits remain unassessed.
Circuit errors propagate. Empty schedules, duplicate IDs, invalid limits and overflow raise `RangeError`.

### chooseCircuit

    chooseCircuit(s: Supply, draft: Draft, offer: Offer, rules: Rules)

| Parameter | Meaning |
| --- | --- |
| s, rules | As for checkCircuit |
| draft | A circuit without `device`, and a cable without size, drop or conductor resistance fields |
| offer | `devices` as in Circuit, and `sizes` with `mm2`, `cpcMm2`, `drop` and optional `ohmKm20`, `cpcOhmKm20` |

Device ratings are tried in ascending order. For each rating the search takes the smallest size, by `mm2` and then
`cpcMm2`, that passes `checkCircuit` with any device of that rating. The order of the offer only breaks a tie. The result
has one of three `status` values.

| status | Other fields |
| --- | --- |
| `chosen` | `circuit`, its `row`, `smaller` and `unrated` |
| `above devices` | `ib` and `largestA`. Divide the load between circuits or offer a larger device |
| `no size` | `ib`, every trial in `trials`, and `unrated` |

A trial has `inA`, `curve`, `mm2`, `cpcMm2` and the criteria it `failed`. `smaller` is the trial of the next smaller rated
size with the same device, or null if none is offered. `unrated` lists offered sizes that the rating provider
refuses. They are never reported as failures. If no offered size is rated, the provider's `RangeError` is raised.
For both `chooseCircuit` and `circuitLimits`, state resistances on each size. A shared value on the draft raises `RangeError`.
Empty offers, repeated pairs of `mm2` and `cpcMm2`, repeated devices, and invalid values anywhere in the offer raise `RangeError`.

### assessCircuit

    assessCircuit(s: Declared<Supply>, c: Declared<Circuit>, rules: Declared<Rules>)

Any field may be absent. `capacity`, `drop`, `fault`, `thermal` and `breaking` are each the row that
`checkCircuit` returns, or `{ missing }` with the paths that criterion needs, such as
`circuit.cable.lengthM`, `supply.ze` or `rules.maxDropPercent`. `capacity` can also be `{ refused }` with the
provider's reason: every field is present, but its table lacks the combination. `pass` is false if any criterion fails, true if
all pass and null otherwise. `ib` is null until the loads, their phase and their voltage are declared.

- A load on L2, L3 or ABC needs `supply.phases`, because a single-phase supply has only L1.
- A load needs watts or amps. The path of an absent value ends in `watts`. An empty load list counts as absent.
- Fields that depend on an undeclared choice are not listed before it. The earthing system decides between `ze`
  and `ra`, the drop method between a coefficient and reactance, and the load phase between `u0` and `lineVoltage`.
- An absent demand factor, circuit ID or `supply.phases` blocks no criterion.
- TT without `rcd` fails, as in `checkCircuit`.
- A missing field is listed before a refusal. The other criteria are assessed in both cases.
- A present but invalid value raises `RangeError`, whichever criterion uses it.

### circuitLimits

    circuitLimits(s: OpenSupply, draft: OpenDraft, size: Size, device: OpenDevice, rules: OpenRules)

Turns the checks round for one device and size: up to which values the pair holds. The run, `ze`, `ra`,
`prospectiveA`, `breakingA`, `letThroughA2s` and the demand factor may be absent.

| Field | Meaning |
| --- | --- |
| `ib` | Design current of the declared loads |
| `capacity` | The row of `checkCircuit` at the declared method, temperature and grouping, or `{ refused }` |
| `grouping` | Greatest tabulated number of grouped circuits with enough capacity |
| `lengthM` | Longest run for the voltage drop and, if `ze` is declared, for the loop with that `ze` |
| `ze` | On TN, a pair: the greatest source impedance `ohm` for a run of `lengthM` |
| `ra` | On TT, greatest electrode resistance for the declared residual current |
| `letThroughA2s` | Greatest energy that the line and the protective conductor withstand |
| `warnings` | Warnings of `checkCircuit` at the declared grouping or at the greatest one |

- Each limit is the greatest double whose row in `checkCircuit` passes. The next one fails.
- `ze.ohm` holds for `ze.lengthM`, which is the declared run, or the longest one if none is declared. Cable and source share
  the loop, so at a longer run `ze.ohm` is too high. With a declared run, do not combine it with the longest run in
  `lengthM`: call again with the new run.
- The other limits hold together with that pair, as long as the declared run is not above `lengthM`.
- A load in amperes may leave out `pf`. With `xOhmKm` its voltage drop is then taken at the worst angle, current times
  impedance, so the run is never too long. A load in watts needs `pf`, because its current depends on it.
- A limit is null if no value passes, or if it does not apply to the earthing system. At the longest run for its voltage
  drop a D device can leave no `ze`. Declare a shorter run to share the loop between the cable and the source.
- `capacity` decides first. If it fails or is refused, the other limits do not make the pair usable.
- The limits hold for the declared loads. A larger load shortens the run. To cover every load that the device is meant to
  carry, give its rating in amperes and leave out `pf`. With `pf: 1` a load at another angle can lower the longest run by
  0.2 % at 16 mm² and 3 % at 70 mm².
- The breaking capacity needs no search: it must be at least the prospective current.

### assessFeeder

    assessFeeder(from: Origin, f: Declared<Feeder>, rules: Declared<FeederRules>)

Assesses one cable between two boards. Call it once for each cable, from the origin outwards.

| Parameter | Meaning |
| --- | --- |
| from | `supply` of the board the cable starts at, and `lostPercent`: what each line has lost before it, in % of `u0` |
| f | `id`, `phases` of the cable, `amps` and `pf` of each line, `cable`, `device` with an optional `trip5sA`, and optional `rcd` |
| rules | `ratings`, `cmin` and `maxDropPercent`, the limit from the origin |

At the origin `lostPercent` is 0 and must be stated. After that, `to` of one answer is `from` of the next: its `supply`
has the impedance `ze` at the far board, and its `lostPercent` the sum for each line. What could not be calculated is absent
in `to`, so the next cable names it. A final circuit takes `to.supply` as its supply, and what is left of the limit:

    const left = rules.maxDropPercent - to.lostPercent.L1;
    const row = left > 0 ? assessCircuit(to.supply, circuit, { ...rules, maxDropPercent: left })
      : { pass: false, reason: "The feeder uses the whole voltage drop." };

With nothing left no circuit behind the feeder passes. A `maxDropPercent` of 0 or less is not a limit and raises `RangeError`,
so test for it first. A single-phase circuit takes the loss of its own line, and a three-phase one the largest of the three.

`capacity`, `drop`, `fault`, `thermal`, `breaking` and `pass` follow `assessCircuit`. Paths start with `from.`, `feeder.` or
`rules.`. A row with `missing` can have a `reason`.

- `amps` has one value for a one-phase cable, on the line it is connected to, or `L1`, `L2` and `L3`. A line of a three-phase
  cable without a load has 0. The board behind a one-phase cable has only L1, as every one-phase supply.
- At a three-phase board a one-phase cable must state `phases: 1`. With one current and no `phases` the capacity and the drop are missing
  `feeder.phases`: a three-phase cable whose other currents are undefined looks the same, also after JSON, and carries less.
- `pf` has the same shape, or is one number for every line. It is always taken as lagging, so a leading power factor, such as that of a
  capacitor bank, cannot be stated. Its angle is that to the nominal voltage of the line,
  and `amps` is the current at nominal voltage. The sum of the currents behind the cable, each at its angle, gives both.
- `drop.lines` has `volts` between line and neutral, `vdPercent` of this cable and `lostPercent` from the origin.
  `drop.worst` names the line that has lost most, and the limit applies to it. A lightly loaded line can lose less than nothing,
  because the current in the neutral raises its voltage.
- **Loads of constant power lose more.** Electronic power supplies and inverter motors draw more current as the voltage
  falls. In 20,000 synthetic chains with a drop of up to 5 % it was up to 0.41 points of nominal voltage higher than calculated, so a pass
  close to the limit can be over it: 189 of 98,228 lines passed at 5 % and lost more.
- `neutralA` is the current in the neutral. It can be higher than that of the fullest line: 40 A at pf 0.8 on L1 with 40 A at
  pf 1 on L2 gives 59.9 A. `ib` is the larger of the two, and the cable and the breaker are judged by it.
- On TN a distribution circuit has 5 s to disconnect ([ABB, page 17][five]). A loop low enough for the magnetic release
  passes. A higher one is judged by `trip5sA`, the current at the upper edge of the maker's curve at 5 s. Both conductors must withstand
  that current for 5 s (`fault.minimumMm2`), which `letThroughA2s` does not cover. ABB gives the formula for times up to 5 s ([page 51][heated]).
  If only the size fails, `fault.reason` says so.
- At a higher current, up to the magnetic threshold, a breaker trips sooner but can let through more energy. Read from the curves that
  [Siemens prints on pages 69 and 70][curves] it is up to 3 % more for C, which is not added, and 10 to 11 % more for D. D is judged
  with 11 % more. Curves of other makers can differ.
- Without `trip5sA` a loop too high for the magnetic release is missing `feeder.device.trip5sA`, not failed. A `trip5sA` of
  1.45 × `inA` or less raises `RangeError`.
- `zs` adds the impedance of line and protective conductor, with the reactance of both, to `ze` as plain numbers. The sum
  is never below the one of complex numbers. A higher impedance is not safe for a breaking capacity, so `prospectiveA`
  goes on unchanged from the origin, where it is highest.
- A coefficient `mvPerAmpM` serves the drop of one line or of three equal ones. Unequal lines and the fault loop need `xOhmKm`.
- `open` lists what the verdict does not cover, each with a stable `code` and a `text`.

| code | Listed for | Meaning |
| --- | --- | --- |
| `selectivity` | every cable | Whether only the nearest breaker trips is not checked |
| `simultaneous-currents` | three lines | The drop holds for these currents together. With another line switched off a line can lose more. The largest over the seven combinations of loaded lines covers every smaller load at the same power factors. A line whose loads differ in power factor needs more states: a motor alone can raise the drop of its neighbour where the motor with a heater does not |
| `equal-neutral` | three lines | The neutral has the section of the lines |
| `harmonics` | three lines | Harmonic currents are not calculated. From a third harmonic of 15 % the cable carries less |
| `flexible-conductor` | `xOhmKm` and either resistance omitted | A flexible cable has up to 10 % more resistance, as under `checkCircuit` |
| `zero-reactance` | `xOhmKm: 0` | The reactance is left out, so drop and fault loop read low |

### Input types and rating providers

| Export | Fields and purpose |
| --- | --- |
| Phase | L1, L2, L3 or balanced ABC |
| Supply | phases (1 or 3), u0, lineVoltage, prospectiveA, system (TN-S or TN-C-S with ze, TT with ra) |
| Load | phase and either watts with pf or amps with optional pf (required for R/X) |
| Circuit | id, loads, cable, device (B/C/D curve, inA, breakingA, letThroughA2s), optional rcd (type, deltaA) |
| Cable | material, insulation, method, mm2, cpcMm2, lengthM, grouping, ambientC, operatingC and drop |
| Rules | ratings, demand keyed by ID, maxDropPercent, cmin and optional board limits |
| Ratings | source string, factors(cable, balanced) returning RatingFactors, and optional soilMethods and groupings |
| RatingFactors | it (table current), ca, cg and optional cs (correction factors) |
| RatedCable | Cable fields a rating may depend on: material, insulation, method, mm2, grouping, ambientC, soilResistivity |
| Device, Size, Draft, Offer, Choice, Trial | Inputs and results of chooseCircuit |
| Declared, Assessment, Missing, Refused, Criterion | Inputs and results of assessCircuit |
| OpenSupply, OpenDraft, OpenDevice, OpenRules, Limits | Inputs and results of circuitLimits |
| Origin, Feeder, FeederRules, Line, Lines, LineLosses | Inputs of assessFeeder |
| FeederAssessment, FeederDrop, FeederFault, LineDrop, OpenPoint, FarBoard | Results of assessFeeder |
| CircuitRow | Result of checkCircuit |
| iec, eit | Built-in Ratings objects for the tables below |

Use one drop field, `mvPerAmpM` or `xOhmKm`. Set `soilResistivity` for buried cables and
optional `ci` for extra derating. The balanced flag selects three loaded conductors instead of two.
Both providers reject missing table entries with `RangeError`. `soilMethods` names the methods that need
`soilResistivity`, so `assessCircuit` can list it as missing. `groupings` lists the numbers of circuits in its tables, which
`circuitLimits` searches. Without it only the declared grouping is tried.

### Solar

`aich-elec/solar` checks string lengths against an inverter and the inverter's circuit against the board.
See the [worked example, sources and refusals](https://elec.aich.live/solar).

    import { checkArray, checkConnection, stringLayouts, stringRange, vmpCoefficient } from "aich-elec/solar";

    stringRange(module: PvModule, inverter: Inverter, tracker: number, cell: CellRange)
    checkArray(inverter: Inverter, strings: readonly PvString[], cell: CellRange, rules?: { maxDropPercent?: number })
    checkConnection(s: Supply, c: SourceCircuit, board: SourceBoard, rules: Rules)
    stringLayouts(module: PvModule, inverter: Inverter, cell: CellRange, plane: { modules: number, trackers?: number[] })
    vmpCoefficient(gammaPmaxPerC: number, alphaIscPerC: number)

| Function | Returns |
| --- | --- |
| stringRange | Fewest (`min`) and most (`max`) modules in series, and the most the voltage limits allow (`maxByVoltage`). `fits` is false if no count fits |
| checkArray | Voltage, window, reverse current, fuse, cable capacity and drop of each string, short-circuit current of each tracker, with input current and mixed parallel strings as warnings |
| checkConnection | A `checkCircuit` row, voltage rise, board and incomer with back-feed, RCD type and phase imbalance |
| stringLayouts | `layouts` without string fuses, those without a warning first, then fewest strings. If there are none, `removedBy` names the limit that removed the last one |
| vmpCoefficient | γ(Pmax) − α(Isc), a substitute for a missing Vmpp coefficient of crystalline silicon |

Each check has `value`, `limit` and `pass`. A missing input makes `pass` null, never a pass. Temperature coefficients
are fractions per °C, so −0.24 %/°C is `-0.0024`. Cell temperature is an input. Mixed planes or shading
classes in one string and unequal strings in parallel raise `RangeError`.

Import `aich-elec/solar` in TypeScript with `moduleResolution` `bundler`, `node16` or `nodenext`: `node10` does not find it, and a CommonJS file under `node16` gets TS1479.

An input current above the tracker's limit loses energy and does no damage. It is listed in `warnings` and leaves `pass` alone.
So do parallel strings on different planes or in different shading. The short-circuit check takes 1.25 × Isc, which
SMA Australia quotes from AS/NZS 5033:2021. Set `shortCircuitFactor` on the inverter where its maker accepts less.
Reverse current is compared with the printed module rating, without the 1.35 allowance in Schneider's guide.
The `incomer` check, all sources against the incoming device, is derived here and not taken from a document.
So is the method of `imbalance`, the largest difference between phases with load, inverter and other sources each on or off.
`withInverterA` and `withoutInverterA` show whether the inverter causes it. Beside a three-phase inverter, other one-phase
sources need `otherSourcesPhase`, or the result is null. `"ABC"` stands for a balanced source. Without an `rcd` the RCD check fails on TT, and on TN if the breaker is too slow.

Most sheets give no Vmpp coefficient, and the window check then stays null. Since Pmp = Vmp × Imp, β(Vmp) = γ(Pmax) − α(Imp).
`vmpCoefficient` uses the printed α(Isc) instead, which is strict while Imp rises no faster than Isc. That held for all 381
crystalline silicon modules with measured coefficients in pvlib's Sandia list. Against four sheets that print the coefficient,
the result differs by −0.08 to +0.01 %/°C, where a positive difference is not on the safe side. It suits crystalline silicon
only, and the caller passes it as `betaVmpPerC`. Do not use the Voc coefficient: it makes hot Vmpp too high.
[Check and limits](https://elec.aich.live/solar#a-substitute-for-the-vmpp-coefficient).

IEC 60364-7-712, IEC 62548, BS 7671 and AS/NZS 5033 are sold standards. Rules come from public documents that quote them.
Give `currentFactor` for bifacial modules, the derated `ratedA` of a roof cable and the operator's `maxImbalanceA`
as inputs. Yield, clipping, batteries, array size, price and equipment data are not included.

### Units

| Fields | Units or domain |
| --- | --- |
| u0, lineVoltage, volts | V phase-neutral, V line-line, V drop or touch voltage |
| ze, ra, dropR, r1, r2, zs | Ω including TT electrode and protective path in ra |
| prospectiveA, breakingA, trip5sA, inA, amps, neutralA, deltaA, ib, it, iz, i2, ia, phaseA, spreadA | A |
| watts, va, totalVA | W input power, VA, VA |
| pf, demand by circuit ID, cmin, ci | dimensionless, greater than zero through one |
| ca, cg, grouping | temperature factor, grouping factor, circuit count including this circuit |
| soilResistivity, cs | soil thermal resistivity in K·m/W and its dimensionless factor |
| mm2, cpcMm2, minimumMm2 | mm² |
| lengthM, ambientC, operatingC | one-way m, °C, °C |
| alpha, xOhmKm | 1/°C, Ω/km per conductor |
| mvPerAmpM, vdPercent, lostPercent, maxDropPercent | mV/A/m, %, %, % |
| letThroughA2s, k | A²s, A·√s/mm² |

### Rating tables and protection criteria

- IEC 60364-5-52:2009 C.52.1, [Schneider G21][ratings]. `iec` uses methods A1, A2, B1, B2, C and E,
  two loaded conductors for a phase-neutral circuit and three for balanced loads.
  Cu sizes are 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50 and 70 mm². Al spans 2.5 through
  25 mm² in the same series. Both PVC and XLPE are supported. Dashes are unavailable.
  G21 labels A1 PVC columns 3 and 4 as two and three loaded conductors respectively.
  The library reverses those columns and returns 19.5 A and 18 A respectively at 2.5 mm² Cu.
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
  [Table 5-47, pages A44 and A45][groups] defines the groups. Group 1 is conduit in a thermally insulated wall or ceiling with a
  thermal conductance of at least 10 W/m²·K. Group 2 is conduit in or on a concrete wall whose inner skin has a
  thermal resistivity of at most 2 K·m/W.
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
  Slower thermal operation and circuit-specific time limits are outside the circuit checks. `assessFeeder` takes 5 s on TN.
<!-- #endregion api -->

## Worked examples
<!-- #region worked -->
### Lighting branch

[Schneider G30 and G32][drop] give the tabulated approach. At 19 mV/A/m, 20 A over 20 m
drops 7.6 V. The example checks the branch alone.

```js
import { checkCircuit, iec } from "aich-elec";
const s = { system: "TN-S", phases: 1, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
const rules = { ratings: iec, demand: { line: 1 }, maxDropPercent: 5, cmin: 0.95 };
const device = { curve: "B", inA: 20, breakingA: 6000, letThroughA2s: 13225 };
const cable = { material: "Cu", insulation: "PVC", method: "C", mm2: 2.5, cpcMm2: 1.5,
  lengthM: 20, grouping: 1, ambientC: 30, operatingC: 70, drop: { mvPerAmpM: 19 } };
const loads = [{ phase: "L1", amps: 20 }];
const circuit = { id: "line", loads, device, cable };
const row = checkCircuit(s, circuit, rules);
console.log(row.ib, row.iz, row.drop.volts.toFixed(4), row.pass);
```

```text
20 27 7.6000 true
```

### Choose a cable and device

A synthetic 3.6 kW load runs 25 m with three other circuits in the conduit. It draws 15.65 A, so the search
starts at the 16 A device. The next smaller cable fails on capacity.

```js
import { chooseCircuit, iec } from "aich-elec";
const s = { system: "TN-S", phases: 1, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
const rules = { ratings: iec, demand: { line: 1 }, maxDropPercent: 5, cmin: 0.95 };
const cable = { material: "Cu", insulation: "PVC", method: "B1", lengthM: 25, grouping: 4,
  ambientC: 30, operatingC: 70 };
const draft = { id: "line", loads: [{ phase: "L1", watts: 3600, pf: 1 }], cable };
const devices = [10, 16, 20].map(inA => ({ curve: "B", inA, breakingA: 6000, letThroughA2s: 13225 }));
const sizes = [1.5, 2.5, 4, 6].map(mm2 => ({ mm2, cpcMm2: mm2, drop: { xOhmKm: 0.08 } }));
const choice = chooseCircuit(s, draft, { devices, sizes }, rules);
console.log(choice.status, choice.circuit.device.inA, choice.circuit.cable.mm2);
console.log(choice.smaller.mm2, choice.smaller.failed.join());
```

```text
chosen 16 4
2.5 capacity
```

### Board demand

At 230 V the load draws 10 A. A synthetic demand factor of 0.8 gives 8 A and 1840 VA
at the board. The circuit still carries its full design current.

```js
import { checkBoard, iec } from "aich-elec";
const s = { system: "TN-S", phases: 1, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
const rules = { ratings: iec, demand: { line: 0.8 }, maxDropPercent: 5, cmin: 0.95 };
const device = { curve: "B", inA: 16, breakingA: 6000, letThroughA2s: 13225 };
const cable = { material: "Cu", insulation: "PVC", method: "C", mm2: 2.5, cpcMm2: 1.5,
  lengthM: 20, grouping: 1, ambientC: 30, operatingC: 70, drop: { xOhmKm: 0 } };
const loads = [{ phase: "L1", watts: 2300, pf: 1 }];
const circuit = { id: "line", loads, device, cable };
const result = checkBoard(s, [circuit], { ...rules, incomerA: 16, maxSpreadA: 0 });
console.log(result.rows[0].ib, result.phaseA.L1, result.totalVA, result.pass);
```

```text
10 8 1840 true
```
### Garden house behind a feeder

A synthetic three-phase feeder of 35 m carries 38 A, 22 A and 6 A to a second board. It loses most on L1. The 0.1 s of the
C40 breaker are met with the loop at the second board. A socket circuit there gets what the feeder leaves of 5 %.

```js
import { assessCircuit, assessFeeder, iec } from "aich-elec";
const supply = { system: "TN-S", phases: 3, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
const rules = { ratings: iec, maxDropPercent: 5, cmin: 0.95 };
const wire = { material: "Cu", insulation: "PVC", method: "C", grouping: 1, ambientC: 30, operatingC: 70,
  drop: { xOhmKm: 0.08 } };
const feeder = { id: "garden", amps: { L1: 38, L2: 22, L3: 6 }, pf: { L1: 0.95, L2: 1, L3: 0.9 },
  cable: { ...wire, mm2: 10, cpcMm2: 10, lengthM: 35 },
  device: { curve: "C", inA: 40, breakingA: 6000, letThroughA2s: 40000 } };
const { drop, fault, neutralA, open, pass, to } = assessFeeder({ supply, lostPercent: 0 }, feeder, rules);
console.log(drop.worst, drop.lostPercent.toFixed(2), neutralA.toFixed(1), fault.zs.toFixed(3), pass);
console.log(open.map(({ code }) => code).join());
const sockets = { id: "sockets", loads: [{ phase: "L1", amps: 16, pf: 1 }],
  cable: { ...wire, mm2: 2.5, cpcMm2: 2.5, lengthM: 15 },
  device: { curve: "B", inA: 16, breakingA: 6000, letThroughA2s: 13225 } };
const left = rules.maxDropPercent - to.lostPercent.L1;
if (left > 0) {
  const row = assessCircuit(to.supply, sockets, { ...rules, maxDropPercent: left });
  console.log(row.drop.vdPercent.toFixed(2), left.toFixed(2), row.fault.zs.toFixed(3), row.pass);
} else console.log("The feeder uses the whole voltage drop.");
```

```text
L1 2.07 35.1 0.353 true
selectivity,simultaneous-currents,equal-neutral,harmonics,flexible-conductor
1.85 2.93 0.619 true
```
<!-- #endregion worked -->

## Validation
<!-- #region validation -->
[Calculation tests](https://github.com/aich-live/aich-elec/blob/main/test/check.test.js) compare individual drops with
[Schneider G31 and G32][drop], TT sensitivity with [F11][tt] and cable withstand with
[the 4 mm² XLPE value of G53][heat], 327,184 A²s.
[Rating tests](https://github.com/aich-live/aich-elec/blob/main/test/ratings.test.js) cover table selection, corrections and refusals.
[Lighting tests](https://github.com/aich-live/aich-elec/blob/main/test/readme.test.js) check rounding.
[Choice tests](https://github.com/aich-live/aich-elec/blob/main/test/choose.test.js) compare each result with an exhaustive
search and select 4 mm² for a let-through energy equal to [its withstand in G53][heat]. [Circuit C7 of G69][sizing] needs 95 mm² by method F.
Neither is in the rating table, so the test expects a refusal.
[Assessment tests](https://github.com/aich-live/aich-elec/blob/main/test/assess.test.js) remove every field in turn.
[Limit tests](https://github.com/aich-live/aich-elec/blob/main/test/limits.test.js) put each limit and the next double into
`checkCircuit` and compare five cases computed by hand.
[The acceptance script](https://github.com/aich-live/aich-elec/blob/main/bench/acceptance.mjs) sizes 87 synthetic circuits, and
[the comparison script](https://github.com/aich-live/aich-elec/blob/main/bench/random.mjs) checks random circuits against an earlier build.

**Feeders.** The [drop tests](https://github.com/aich-live/aich-elec/blob/main/test/feeder/drop.test.js) give G31's 15 V and G32's
10.1 V with the guide's coefficients. By R and X at 70 °C G32 gives 9.50 V: the guide has 0.59 V/A/km instead of 0.555 and 19 instead of 17.7.
One line alone gives the drop of `checkCircuit` bit for bit. Three equal lines give its volts divided by √3 within 10⁻¹² of the value.

The drop is also compared with a [nodal solution](https://github.com/aich-live/aich-elec/blob/main/test/feeder/nodal.mjs) of the
four conductors with complex numbers, on 1,500 synthetic chains of one to three cables with a drop of up to 5 %. The accepted
difference is −0.01 to +0.1 points of nominal voltage. Points are used because the limit is in percent of nominal voltage: a
percentage of the drop itself makes much of a small one. The result depends on what the power factor refers to:

| Loads in the nodal solution | Calculated drop minus nodal drop, 1,500 chains | 20,000 chains |
| --- | --- | --- |
| The declared amperes at their angle to the nominal voltage, as `assessFeeder` defines them | 0 to +0.09 points | 0 to +0.11, above 0.1 at 2 of 39,820 boards |
| The declared amperes at that angle to the voltage at their own board | −0.06 to +0.11 | −0.08 to +0.17 |
| Constant power: the watts and vars at nominal voltage | −0.33 to +0.01 | −0.41 to +0.06 |

Of the 98,228 lines of the 20,000 chains (`node bench/feeders.mjs 20000 77`) all that pass at 5 % also hold it with the declared amperes. With the
angle to the voltage at their own board 7 lose more than 5 %, and with constant power 189.

The first row is never negative, because the part of the drop in phase with the voltage, which IEC 60364-5-52 Annex G takes, is
never below the difference of the magnitudes. On 20 of the chains with 43 boards the nodal solution agrees with the three-phase power
flow of pandapower 3.5.6 within 0.00001 points, once each load there is adjusted to its declared current and also with constant power
([script](https://github.com/aich-live/aich-elec/blob/main/bench/feeders.py)). The library is 0 to 0.03 points above it.

The [fault tests](https://github.com/aich-live/aich-elec/blob/main/test/feeder/fault.test.js) compare the loop along two boards with a
complex sum for 5,000 pairs of cables and any angle of the source impedance. It is never lower. ABB's 95 mm² feeder with a 5 s current of
2,400 A is protected at its printed 93 m and not at 200 m ([page 32][protected]).
[Field tests](https://github.com/aich-live/aich-elec/blob/main/test/feeder/needs.test.js) remove each field in turn: no feeder passes without
one that it needs.

[Five executable examples](https://github.com/aich-live/aich-elec/blob/main/test/examples.mjs) compare stdout exactly.
<!-- #endregion validation -->

## Limits
<!-- #region limits -->
Declare all equipment and phases. The library does not route cables, estimate loads or group points into circuits.
`chooseCircuit` picks only from the offer. Its result depends on every declared input.
Use project-specific limits, demand factors and device data. A pass covers only these checks.

Each circuit uses L1, L2, L3 or balanced ABC throughout. Single-phase supplies use L1.
Use watts with lagging pf or amps. Amp inputs also require pf for the R/X method.
Circuit current and drop use full load magnitudes. Each ID requires a board demand factor.
Boards and circuits have no phasor cancellation. Only `assessFeeder` adds currents by their angles and accumulates
the drop. There is no neutral sizing.

There is no harmonic model, in circuits as in feeders. With a third harmonic of 15 % of the line current or more a three-phase
cable carries only 0.86 of its capacity, and above 33 % the neutral carries more than a line (Schneider Electrical
Installation Guide 2018, Fig. G19). `xOhmKm: 0` is accepted without a warning in circuits, and feeders name it in `open`. At 35 mm²
and pf 0.8 the drop is then 8.7 % lower than with 0.08 Ω/km.

The drop takes the current at nominal voltage, in `checkCircuit` as in `assessFeeder`. A load of constant power, such as an
electronic power supply, draws more as the voltage falls. A resistive single-phase circuit calculated at 4.75 % then loses 5 %, and
one at 2.91 % loses 3 %. Results between these values and the limit pass here and can miss it with such loads.

A feeder is one radial cable with its own neutral. L1, L2 and L3 must follow each other in this order: with the order
reversed and unequal power factors the neutral current is another one. The heat of the neutral as a fourth loaded conductor is
not counted: at pf 0.8 to 1 it equals up to 6.5 % more current in all three lines. No demand factor is applied: state the currents the cable is meant to carry.

For 2.5 mm² Cu single-phase lighting at unity pf, [G30][drop] gives
`drop: { mvPerAmpM: 19 }`. Tabulated drop requires a coefficient already
accounting for topology and power factor. R/X uses the largest resistance that a conductor of its size may have
at 20 °C, a linear temperature correction, equal line and neutral areas, and the temperature floor below.
The values are those of IEC 60228 class 1 and 2 (solid and stranded, plain metal) as cable makers print them: for Cu
from 0.5 to 300 mm² [LAPP][lapp] and [Bayka][bayka], for Al from 10 to 300 mm² [Bayka][bayka] and [Faber][faber], and
from 25 to 240 mm² also [HES][hes]. They agree at every size. An area that the makers do not list, such as Al below 10 mm²,
takes the greatest product of resistance and area in the table: 19.35 Ω·mm²/km for Cu and 32.05 for Al.
Flexible conductors of class 5 have up to 10 % more resistance, in both makers' tables 13.3 instead of 12.1 Ω/km at 1.5 mm². They are not
covered: a cord reads low in drop and fault loop, as `checkCircuit` states, and only `assessFeeder` names it.
Skin and proximity effect are not covered either, so copper above 185 mm² reads low. [alfanar][alfanar] prints AC resistances of single-core
PVC cables at 70 °C and 60 Hz that are up to 3.2 % above the calculated ones at 185 mm², 5.5 % at 240 mm² and 8.5 % at 300 mm². Both effects
grow with about the square of the frequency, which gives 2, 4 and 6 % at 50 Hz. The built-in ratings end at 70 mm².
[Table 6.14.1b][alpha] gives temperature coefficients of 0.00393 for IACS Cu and 0.00403 for AAC per °C.
G30 uses rounded coefficients. At 90 °C the calculation gives about 18.90, 1.009 and
0.592 V/A/km for the G32 branch, G31 running motor and G32 feeder respectively.

TN requires positive Ze and adds hot line and CPC resistances without loop reactance. `assessFeeder` includes the reactance.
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
<!-- #endregion limits -->

## Determinism and platforms

The built-in tables and calculations use no clock, network or random state.
CI runs Node.js 22 on Linux (x64 and Arm64), macOS and Windows. Round only for display.

## Development

Run `npm ci`, then `npm run build`. Run `npm test` for lint, compilation and tests or
`node --test test/examples.mjs` after building for examples alone.
Use `npm run site:dev` for local preview and `npm run site:build` for static HTML.

## License

MIT OR Apache-2.0. Copyright 2026 aich-live contributors. See NOTICE, LICENSE-MIT and LICENSE-APACHE.
IEC and EIT retain their standards. The linked guides identify the data and worked checks.
The library has no runtime dependencies. Development tools use @stdlib under Apache-2.0.

<!-- #region sources -->
[ratings]: https://www.electrical-installation.org/enwiki/Recommended_simplified_approach_for_cable_sizing
[air]: https://www.electrical-installation.org/enwiki/General_method_for_cable_sizing
[groups]: https://www.poonsincable.co.th/wp-content/uploads/2020/01/YAZAKI.pdf#page=53
[thai]: https://www.poonsincable.co.th/wp-content/uploads/2020/01/YAZAKI.pdf#page=33
[abb]: https://library.e.abb.com/public/c874b174d67c4892b7d28f5b94aa48b9/B_ELSB_Cat_2022_01_MCBs.pdf#page=6
[tn]: https://www.electrical-installation.org/enwiki/TN_system_-_Principle
[tt]: https://www.electrical-installation.org/enwiki/TT_system_-_Principle
[five]: https://library.e.abb.com/public/32aa7684881542b4b206969ca5298243/1SDC007102G0202.pdf#page=19
[curves]: https://cache.industry.siemens.com/dl/files/792/45302792/att_1328163/v1/MAN_L1V30914799-04_en_en-US.pdf#page=71
[alfanar]: https://www.alfanar.com/catalogs/cables_wires/LV_power_cables.pdf
[protected]: https://library.e.abb.com/public/32aa7684881542b4b206969ca5298243/1SDC007102G0202.pdf#page=34
[heated]: https://library.e.abb.com/public/32aa7684881542b4b206969ca5298243/1SDC007102G0202.pdf#page=53
[drop]: https://www.electrical-installation.org/enwiki/Calculation_of_voltage_drop_in_steady_load_conditions
[heat]: https://www.electrical-installation.org/enwiki/Verification_of_the_withstand_capabilities_of_cables_under_short-circuit_conditions
[sizing]: https://www.electrical-installation.org/enwiki/Worked_example_of_cable_calculation
[lapp]: https://t3.lappcdn.com/fileadmin/DAM/Miltronic_Denmark/4_servicecenter/T11.pdf
[bayka]: https://www.bayka.de/en/service/technical-information/conductor-resistance
[faber]: https://shop.faberkabel.de/out/downloads/uploads/EN/dbl_nayy.pdf
[hes]: https://www.hes.com.tr/assets/doc/urunler-pdf/en/211.pdf
[alpha]: https://policy.asiapacificenergy.org/sites/default/files/edl_technical_standard.pdf#page=64
[duct]: https://electrical.theiet.org/media/2716/wiring-matters-issue-87-september-2021.pdf#page=19
[buried]: https://library.e.abb.com/public/a5861200ea7c59fec1256dc50039e0ed/1SDC010001D0201.pdf#page=24
<!-- #endregion sources -->
