# Solar

`aich-elec/solar` checks the strings of a roof array against an inverter, and the inverter's circuit against
the board. It does not estimate yield, choose an array size or cover batteries. The caller supplies data sheet
values and picks a layout.

## What it needs

| Input | Where it comes from |
| --- | --- |
| Module voltages, currents, coefficients of Voc, Isc and Pmax, system voltage, series fuse rating | Module data sheet |
| Input voltage limit, tracker window and currents, largest output current | Inverter data sheet |
| Coldest and hottest cell temperature | Site weather and the cell model below |
| Plane and shading class of the modules in each string | Roof layout |
| Cable resistance at 20 °C, length, temperature, rating after derating | Cable data sheet and route |
| Board rating, incoming device, supply, circuit cable and device | Electrical design |

Coefficients are fractions per °C. A sheet's −0.24 %/°C is `-0.0024`.

Take module voltages and currents from the column for standard test conditions (STC, 1000 W/m² and 25 °C). Many sheets print a
second column for nominal operating conditions (NOCT or NMOT, 800 W/m²). Its lower voltages allow strings that are too long,
because the coefficients start at 25 °C.

## Cell temperature

Before sunrise the cell is close to air temperature, so use the lowest air temperature for the cold end.
In sun it is hotter than the air. With the nominal operating cell temperature (NOCT) from the data sheet and
irradiance G in W/m², [Ross (1981), as given by pvlib][ross], is

    cell = air + (NOCT - 20) × G / 800

At 40 °C, NOCT 45 °C and 1000 W/m² the cell reaches 71.25 °C. [GoodWe's string sizing note][goodwe] has the
same figure for the same input. The formula ignores wind and mounting. A module with little air behind it runs hotter.

## Worked example

Eighteen modules lie on one south plane. The values are synthetic and typical of a 440 W module and a 5 kW
single-phase inverter. The coldest air is 5 °C and the hottest 40 °C.

```js
import { iec } from "aich-elec";
import { checkArray, checkConnection, stringLayouts, stringRange, vmpCoefficient } from "aich-elec/solar";

const cellC = (airC, noctC, wattsM2) => airC + (noctC - 20) * wattsM2 / 800;
const cell = { minC: 5, maxC: cellC(40, 45, 1000) };
const module = { vocV: 39.5, vmpV: 33.2, iscA: 14.3, impA: 13.2, betaVocPerC: -0.0024,
  betaVmpPerC: vmpCoefficient(-0.003, 0.0005), maxSystemV: 1500, seriesFuseA: 25, currentFactor: 1 };
const tracker = { minV: 90, maxV: 560, maxInputA: 15, maxShortCircuitA: 20 };
const inverter = { phases: 1, acMaxA: 22.8, dcMaxV: 600, trackers: [tracker, tracker],
  separated: false, typeBNotRequired: true };

// How many modules fit in series, and which layouts take all 18?
const range = stringRange(module, inverter, 0, cell);
console.log(cell.maxC, range.vocColdV.toFixed(2), range.vmpHotV.toFixed(2), range.min, range.max);
const { layouts } = stringLayouts(module, inverter, cell, { modules: 18 });
for (const { trackers } of layouts) {
  console.log(trackers.map(t => `${t.series}x${t.strings}`).join(" + "));
}

// Take 9 + 9 and add the cables.
const cable = { ohmKm20: 5.09, lengthM: 15, conductorC: 90, ratedA: 40 };
const parts = [{ count: 9, plane: "south", shading: "open" }];
const strings = [0, 1].map(i => ({ id: `string ${i + 1}`, module, parts, tracker: i, cable }));
const array = checkArray(inverter, strings, cell, { maxDropPercent: 3 });
const [first] = array.strings;
console.log(first.voltage.value.toFixed(1), first.windowLow.value.toFixed(1), first.drop.value.toFixed(2), array.pass);

// Connect the inverter to the board.
const supply = { system: "TN-S", phases: 1, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
const rules = { ratings: iec, demand: {}, maxDropPercent: 5, cmin: 0.95 };
const circuit = { id: "pv", inverter, phase: "L1", maxRisePercent: 1,
  device: { curve: "B", inA: 25, breakingA: 6000, letThroughA2s: 30000 },
  cable: { material: "Cu", insulation: "PVC", method: "C", mm2: 6, cpcMm2: 6, lengthM: 12,
    grouping: 1, ambientC: 30, operatingC: 70, drop: { xOhmKm: 0 } } };
for (const ratedA of [80, 100]) {
  const row = checkConnection(supply, circuit, { ratedA, incomerA: 63, otherSourcesA: 0 }, rules);
  console.log(ratedA, row.board.value.toFixed(1), row.board.pass, row.rise.value.toFixed(2), row.pass);
}
```

```text
71.25 41.40 27.83 4 14
14x1 + 4x1
13x1 + 5x1
12x1 + 6x1
11x1 + 7x1
10x1 + 8x1
9x1 + 9x1
372.6 250.4 0.86 true
80 85.8 false 0.88 false
100 85.8 true 0.88 true
```

- **Range.** 39.5 × (1 + 0.0024 × 20) = 41.40 V in the cold, and 600 / 41.40 allows 14 modules. The
  sheet has no Vmpp coefficient, so −0.30 %/°C for Pmax and +0.05 %/°C for Isc give −0.35 %/°C. Hot,
  33.2 × (1 − 0.0035 × 46.25) = 27.83 V, and 90 / 27.83 needs 4.
- **Layouts.** Each line places all 18 modules. The two trackers are equal, so 14 + 4 and 4 + 14 appear once. A string of
  18 is above the voltage limit.
- **Board.** The incoming device lets 63 A in and the inverter adds 22.8 A. The busbar can carry 85.8 A, more than an 80 A
  board allows.

## Missing data

A check with a missing input has `pass: null`, and so does the whole. A failure elsewhere still gives `false`.
Most module data sheets print coefficients for Voc, Isc and Pmax, and none for Vmpp. Without `betaVmpPerC`:

- `stringRange` returns `min: null`, `max: null` and `fits: null`. `maxByVoltage` still holds the limit that protects the inverter.
- `checkArray` fails a string whose Vmpp is outside the window at 25 °C already. Otherwise the window stays null.
- `stringLayouts` lists layouts with `pass: null`.

The library never fills the gap by itself. `vmpCoefficient` derives a substitute, and you pass it as `betaVmpPerC`.

## A substitute for the Vmpp coefficient

Pmp = Vmp × Imp, so for small changes the coefficients add: γ(Pmax) = β(Vmp) + α(Imp). Sheets print α(Isc) and rarely
α(Imp). `vmpCoefficient(gammaPmaxPerC, alphaIscPerC)` returns

    β(Vmp) ≈ γ(Pmax) − α(Isc)

If Imp rises no faster than Isc, this falls at least as fast as the true value. Vmpp is then too low when hot and too high
when cold, and both window checks are strict. A sheet with −0.350 %/°C for Pmax and +0.045 %/°C for Isc gives −0.395 %/°C.

**Do not use the Voc coefficient.** Vmpp falls faster than Voc when the cell warms. The Voc coefficient makes Vmpp too high
when hot and passes strings with too few modules.

**Sheets that print a Vmpp coefficient**, in %/°C:

| Module | Pmax and Isc | Vmpp printed | Substitute | Difference |
| --- | --- | --- | --- | --- |
| [Evergreen ES-A fa3][evergreen] | −0.43, +0.05 | −0.40 | −0.48 | −0.08, safe |
| [Kyocera KD260GX-LFB2][kd260] (copy in a trade directory) | −0.45, +0.06 | −0.48 | −0.51 | −0.03, safe |
| [Kyocera KD145SX-UFU][kd145] (reseller's copy) | −0.46, +0.06 | −0.52 | −0.52 | 0 |
| [Kyocera KD185GX-LPU][kd185] (copy in a sheet collection) | −0.45, +0.06 | −0.52 | −0.51 | +0.01, not safe |

For KD185GX-LPU the error at 71.25 °C is 0.46% of Vmpp at 25 °C. Kyocera's printed values do not satisfy γ = β(Vmp) + α(Imp):
they miss it by 0.01 to 0.06 %/°C. These are four older silicon modules from two makers. No current sheet with a printed
Vmpp coefficient was found.

**Module lists of [pvlib][pvlib] 0.16.2**, script `bench/vmp-coefficient.py`:

- The Sandia list holds measured coefficients. For all 381 crystalline silicon modules Imp rises more slowly than Isc.
  The substitute is 0.02 to 0.13 %/°C on the safe side.
- The single-diode model over 20,946 crystalline silicon modules of the CEC list, at 1000 W/m²: the substitute is on the safe
  side for 99.8% at 71.25 °C and for 99.3% at −18.75 °C. The median margin is 2.1% and 1.6% of Vmpp at 25 °C. The worst
  module is 4.1% and 4.5% on the wrong side. The model is fitted to the coefficients of each sheet, so this is not independent
  evidence. With the Voc coefficient the median Vmpp is 5.7% too high at 71.25 °C.

**Limits.** Use it for crystalline silicon only. For the 589 thin-film and other modules of the CEC list it is safe for 60% at
71.25 °C and for 47% at −18.75 °C. It is an estimate: a small number of modules fall outside it, so keep a margin when a string ends close to a window
limit. The function refuses an Isc coefficient below 0 or above 0.002 per °C.

**GoodWe's example.** [GoodWe][goodwe] uses the Voc coefficient, −0.265 %/°C, for both voltages. It gets 14 to 18 modules for
a 550 W module between −18.75 and 71.25 °C. The library returns the same with the same inputs. GoodWe prints no coefficient
for Pmax or Isc. [JA's sheet][ja] for a module with the same voltages and currents (reseller's copy) prints −0.350 and
+0.045 %/°C. The substitute then gives 15 to 17: 14 modules reach 480 V when hot, below the 510 V of the window.

## A module without a Voc coefficient

`betaVocPerC` is required. For crystalline silicon the [DTI guide][dti], section 2.1.2, uses Voc × 1.15 instead. It was
written for the United Kingdom, so it is too low for a colder site. The library does not apply it.

## No result

`stringRange` returns `fits: false` when no number of modules is within every limit. `min` is then above `max`, or not even
one module is below the voltage limits.

`stringLayouts` returns `{ layouts, removedBy }`. When `layouts` is empty, first compare the number of modules with `max` from
`stringRange`, or `maxByVoltage` if that is null. One string holds no more than that, so a larger number needs more strings or trackers.
`removedBy` may then name `reverse` or `shortCircuit`, the limits of parallel strings.

`removedBy` names one limit. The limits are added in the order `voltage`, `system`, `windowHigh`, `windowLow`, `reverse` and
`shortCircuit`, and it is the first one that leaves no layout. Others may block too, so call again after a change. For
`shortCircuit` see the factor below. For `reverse`, string fuses may help, and the list has none.

## Refused input

- A string over two planes or two shading classes. Modules in series carry one current, and
  [Tesla][tesla] states the same rule for its inverter.
- Parallel strings on one tracker with unequal module counts or module types. The reverse current rule assumes equal strings.
- Voltage and power coefficients that are not between −0.01 and 0 per °C, which catches percentages.
- A tracker the inverter does not have, a phase that does not match the inverter, and values that are missing or not positive.

## Rules

| Check | Rule | Source |
| --- | --- | --- |
| `voltage`, `system` | N × Voc cold ≤ inverter input limit and module system voltage | [SMA planning guidelines 3.2.2][smapl] |
| `windowLow`, `windowHigh` | N × Vmpp hot ≥ window minimum, N × Vmpp cold ≤ window maximum | SMA 3.2.2.2, [GoodWe 2.1][goodwe] |
| `warnings`, input current | P × current factor × Impp above the largest input current. The inverter limits it and energy is lost | [GoodWe 2.1][goodwe210] |
| `warnings`, mixed strings | Parallel strings on different planes or in different shading | [SMA: "aligned and tilted identically"][smadc] |
| `shortCircuit` | P × F × current factor × Isc ≤ short-circuit limit, with F = 1.25 unless `shortCircuitFactor` is given | AS/NZS 5033:2021 3.3.3, [quoted by SMA Australia][as5033] |
| `reverse` | (P − 1) × 1.25 × current factor × Isc, or the fuse, ≤ series fuse rating | [DTI 2006 2.1.10][dti] |
| `fuse` | 1.5 × Isc < In < 2.4 × Isc, and In > 1.25 × current factor × Isc | IEC 60364-7-712:2017, [quoted by Schneider][safety], and [Canadian Solar v1.8][csi] |
| `capacity` | Rating ≥ 1.25 × current factor × Isc, the reverse current without a fuse, or the fuse | DTI 2006 2.1.2, 2.1.5 and 2.1.10 |
| `drop` | Both conductors at operating temperature, at current factor × Impp, against N × Vmpp at 25 °C | DTI 2006 2.1.4.1 recommends below 3% |
| `rise` | Drop of the inverter circuit with the current reversed, unity power factor | DTI 2006 2.3.1 recommends at most 1% |
| `board` | Incoming device + all sources ≤ board rating | BS 7671 551.7.2, [quoted by the IET][iet] |
| `incomer` | All sources ≤ incoming device, for the hours without load | Derived here, not taken from a document: the same device carries the export |
| `rcd` | Type B, unless separated or declared unnecessary by the maker. See below | IEC 60364-7-712, [quoted by Schneider][quality] |
| `imbalance` | Largest difference between phases, with load, inverter and other sources each on or off | Derived here. See below |

**Warnings.** `checkArray` has `warnings` for both kinds, and each layout for its input currents. A warning names the tracker and
does not change `pass`. Layouts with one are listed after those without.

**Short-circuit factor.** SMA Australia quotes 1.25 × Isc from AS/NZS 5033:2021. Some makers accept less. [GoodWe][goodwe210]
connects one string of a 210 mm module with 18.26 A to the 22.5 A input of its SDT-G2, and 1.25 × 18.26 is 22.8 A. If the
maker states such a case, set `shortCircuitFactor: 1` on the inverter. It changes this check only.

**String fuse.** Canadian Solar's manual for bifacial modules suggests a fuse above 1.25 × Isc × the larger of 1.175 and the
simulated gain. The library uses your `currentFactor`, so give at least 1.175 for such a module. The floor passes 1.5 × Isc
above a factor of 1.2.

**Reverse current.** Schneider allows 1.35 times the module's reverse current rating before it asks for string fuses. The
check does not use that allowance and compares with the printed rating itself. Data sheets mostly print a fuse rating, and
[LONGi][longi] and [Qcells][qcells] require protection for more than two strings.

**RCD.** Names are read without regard to case. Type B+ counts as type B: [Doepke][bplus] describes it as detecting smooth DC as
well. Type A and F pass where type B is not needed. [SMA][smarcd] names type A for that case. No source read names type AC for it,
so AC and unknown names have `pass: null` there. Without an RCD the check passes only if the breaker disconnects in time on a TN
supply: a photovoltaic circuit needs none as such ([IET][wm99], [SMA][smarcd] 2.3). A TT supply needs one, as SMA 2.1 states. Additional protection, fire protection and rules of the
operator can also require one. Those are not checked.

If the breaker does not disconnect in time on a TN supply, SMA names an RCD as the remedy. The loop check here judges the breaker
alone, so adding an `rcd` does not turn its failure into a pass.

**Phase balance.** [Schneider][quality] recommends spreading one-phase inverters evenly over the phases and gives no method.
[SMA's leaflet on VDE-AR-N 4105][sma4105] (German, 2012) adds up the uncoupled one-phase inverters of a phase and allows
4.6 kVA, 20 A, in total. So `otherSourcesA` counts on the inverter's phase. Beside a three-phase inverter, name the phase in
`otherSourcesPhase`. Without it the verdict is null. Give `"ABC"` for a balanced source. It adds nothing to the difference, and
`board` and `incomer` still count it. Taking the largest difference over load, inverter and other sources, each on or
off, is derived here. `withInverterA` and `withoutInverterA` split the result. If only the second is above the limit, the load
or the other sources break it and the inverter is not the cause. A three-phase inverter without
one-phase sources makes no difference, so the result is 0 and an unequal load is not judged. The limit belongs to the network operator and is an input.

**Connection upstream of the board.** The `board` check assumes that the inverter feeds the busbar. The [IET][iet] also shows an
extra device directly upstream of the board with the inverter connected before it. The busbar then carries at most the
rating of that device, and InA ≥ In is enough. Do not use the `board` result for that arrangement.

**Export limit.** `acMaxA` is the inverter's largest current, with or without an export limiter. The limiter acts at the
meter, while the busbar can still carry the full output to the loads. `incomer` is therefore strict where one is fitted.

The standards IEC 60364-7-712, IEC 62548, BS 7671 and AS/NZS 5033 are sold. Their rules appear here only where a public
document quotes them. Current factors for bifacial modules, derating of cables on a roof and operator limits are inputs.

## Not checked

Fuse voltage rating, DC isolators, surge protection, insulation, main DC cables after a combiner, start voltage,
strings per terminal, largest array power, export limiters, earthing of frames and the inverter's own share of the fault current. Add that share
to `prospectiveA` yourself.

An RCD on a circuit with generation must be bidirectional and switch all live conductors, including the neutral
([IET Wiring Matters 99][wm99]). Neither is checked. Compact RCBOs are typically
unidirectional.

A maker can have more rules than the data sheet shows. For its SMT series [GoodWe][goodwe] asks for less than 120 V between the
trackers of one inverter. Such rules are not checked, so read the maker's string design note.

[ross]: https://pvlib-python.readthedocs.io/en/stable/reference/generated/pvlib.temperature.ross.html
[goodwe]: https://community.goodwe.com/static/images/2023-10-0790362.pdf
[evergreen]: https://www.evergreensolar.com/upload/es-a%20fa3%20datasheets/ES-A_fa3_200_205_210_EN_010409.pdf
[kd260]: https://www.enf.com.cn/Product/pdf/Crystalline/5785e8adcc09b.pdf
[kd145]: https://www.khmersolar.com/documents/Kyocera%20145W%20specification%20sheet.pdf
[kd185]: https://reenergyhub.com/files/hersteller/Kyocera/pdf/Kyocera_KD185GX-LPU_EN.pdf
[pvlib]: https://pvlib-python.readthedocs.io/en/stable/
[ja]: https://www.enerklima.it/wp-content/uploads/2023/05/ja-solar-jam72s30-525-530-540-545-550-scheda-tecnica-pannelli-solari.monocristallini.pdf
[smadc]: https://manuals.sma.de/SBxx-1AV-41/en-US/391157771.html
[csi]: https://static.csisolar.com/wp-content/uploads/sites/5/2021/04/19170115/Installation_Manual_of_Bifacial_Module_en_v1.8.pdf
[bplus]: https://www.doepke.de/uploads/tx_doepkeproducts/datenblatt/doepke_09136895_dbl_en.pdf
[smarcd]: https://files.sma.de/downloads/RCD-TI-en-45.pdf
[sma4105]: https://files.sma.de/downloads/Flyer_Niederspr-ADE123016w.pdf
[tesla]: https://energylibrary.tesla.com/docs/Public/EnergyStorage/Powerwall/3/SystemDesign/en-us/GUID-E43D0BF8-6B91-469A-813A-C3EFC27D87DB.html
[smapl]: https://files.sma.de/downloads/DC-PL-en-11.pdf
[goodwe210]: https://community.goodwe.com/static/images/2023-05-26417097.pdf
[as5033]: https://www.sma-australia.com.au/for-solar-professionals/as-nzs-5033-2021-array-current-calculations-for-sma-inverters
[dti]: https://mcscertified.com/wp-content/uploads/2025/06/Guide_to_the_installation_of_PV_systems_2nd_Edition.pdf
[safety]: https://www.electrical-installation.org/enwiki/PV_System:_how_to_ensure_safety_during_normal_operation
[wm99]: https://electrical.theiet.org/media/qitdhq0x/wiring-matters-issue-99-march-2024.pdf
[iet]: https://electrical.theiet.org/wiring-matters/years/2024/103-november-2024/how-does-the-installation-of-microgeneration-affect-the-rated-current-of-a-consumer-unit
[quality]: https://www.electrical-installation.org/enwiki/Power_quality_-_impact_of_solar_self-consumption
[longi]: https://static.longi.com/Installation_Manual_for_LON_Gi_Solar_PV_Modules_V17_15f62c5b73.pdf
[qcells]: https://us.qcells.com/wp-content/uploads/2023/07/Q_CELLS_Installation_manual_DUO-G6_TS_module_series_2020-11_Rev02_NA.pdf
