# Solar

`aich-elec/solar` checks the strings of a roof array against an inverter, and the inverter's circuit against
the board. It does not estimate yield, choose an array size or cover batteries. The caller supplies data sheet
values and picks a layout.

## What it needs

| Input | Where it comes from |
| --- | --- |
| Module voltages, currents, coefficients, system voltage, series fuse rating | Module data sheet |
| Input voltage limit, tracker window and currents, largest output current | Inverter data sheet |
| Coldest and hottest cell temperature | Site weather and the cell model below |
| Plane and shading class of the modules in each string | Roof layout |
| Cable resistance at 20 °C, length, temperature, rating after derating | Cable data sheet and route |
| Board rating, incoming device, supply, circuit cable and device | Electrical design |

Coefficients are fractions per °C. A sheet's −0.24 %/°C is `-0.0024`.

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
import { checkArray, checkConnection, stringLayouts, stringRange } from "aich-elec/solar";

const cellC = (airC, noctC, wattsM2) => airC + (noctC - 20) * wattsM2 / 800;
const cell = { minC: 5, maxC: cellC(40, 45, 1000) };
const module = { vocV: 39.5, vmpV: 33.2, iscA: 14.3, impA: 13.2, betaVocPerC: -0.0024,
  betaVmpPerC: -0.003, maxSystemV: 1500, seriesFuseA: 25, currentFactor: 1 };
const tracker = { minV: 90, maxV: 560, maxInputA: 15, maxShortCircuitA: 20 };
const inverter = { phases: 1, acMaxA: 22.8, dcMaxV: 600, trackers: [tracker, tracker],
  separated: false, typeBNotRequired: true };

// How many modules fit in series, and which layouts take all 18?
const range = stringRange(module, inverter, 0, cell);
console.log(cell.maxC, range.vocColdV.toFixed(2), range.vmpHotV.toFixed(2), range.min, range.max);
for (const { trackers } of stringLayouts(module, inverter, cell, { modules: 18 })) {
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
71.25 41.40 28.59 4 14
14x1 + 4x1
13x1 + 5x1
12x1 + 6x1
11x1 + 7x1
10x1 + 8x1
9x1 + 9x1
372.6 257.3 0.86 true
80 85.8 false 0.88 false
100 85.8 true 0.88 true
```

- **Range.** 39.5 × (1 + 0.0024 × 20) = 41.40 V in the cold, and 600 / 41.40 allows 14 modules. Hot,
  33.2 × (1 − 0.003 × 46.25) = 28.59 V, and 90 / 28.59 needs 4.
- **Layouts.** Each line places all 18 modules. The two trackers are equal, so 14 + 4 and 4 + 14 appear once. A string of
  18 is above the voltage limit.
- **Board.** The incoming device lets 63 A in and the inverter adds 22.8 A. The busbar can carry 85.8 A, more than an 80 A
  board allows.

## Missing data

A check with a missing input has `pass: null`, and so does the whole. A failure elsewhere still gives `false`.
Most module data sheets print coefficients for Voc, Isc and power, and none for Vmpp. Without `betaVmpPerC`:

- `stringRange` returns `min: null` and `max: null`. `maxByVoltage` still holds the limit that protects the inverter.
- `checkArray` fails a string whose Vmpp is outside the window at 25 °C already. Otherwise the window stays null.
- `stringLayouts` lists layouts with `pass: null`.

The library does not substitute another coefficient. GoodWe's note uses the one of Voc for both voltages. If you accept such
a substitute, pass it as `betaVmpPerC` and record it.

## Refused input

- A string over two planes or two shading classes. Modules in series carry one current, and
  [Tesla][tesla] states the same rule for its inverter.
- Parallel strings on one tracker with unequal module counts or module types. The reverse current rule assumes equal strings.
- Coefficients that are not between −0.01 and 0 per °C, which catches percentages.
- A tracker the inverter does not have, a phase that does not match the inverter, and values that are missing or not positive.

## Rules

| Check | Rule | Source |
| --- | --- | --- |
| `voltage`, `system` | N × Voc cold ≤ inverter input limit and module system voltage | [SMA planning guidelines 3.2.2][smapl] |
| `windowLow`, `windowHigh` | N × Vmpp hot ≥ window minimum, N × Vmpp cold ≤ window maximum | SMA 3.2.2.2, [GoodWe 2.1][goodwe] |
| `current` | P × Impp ≤ largest input current. A higher current is limited by the inverter and loses energy | [GoodWe 2.1][goodwe210] |
| `shortCircuit` | P × 1.25 × current factor × Isc ≤ short-circuit limit | AS/NZS 5033:2021 3.3.3, [quoted by SMA Australia][as5033] |
| `reverse` | (P − 1) × 1.25 × Isc, or the fuse, ≤ series fuse rating | [DTI 2006 2.1.10][dti] |
| `fuse` | 1.5 × Isc < In < 2.4 × Isc | IEC 60364-7-712:2017, [quoted by Schneider][safety] |
| `capacity` | Rating ≥ 1.25 × Isc, the reverse current without a fuse, or the fuse | DTI 2006 2.1.2, 2.1.5 and 2.1.10 |
| `drop` | Both conductors at operating temperature, at Impp, against N × Vmpp at 25 °C | DTI 2006 2.1.4.1 recommends below 3% |
| `rise` | Drop of the inverter circuit with the current reversed, unity power factor | DTI 2006 2.3.1 recommends at most 1% |
| `board` | Incoming device + all sources ≤ board rating | BS 7671 551.7.2, [quoted by the IET][iet] |
| `incomer` | All sources ≤ incoming device, for the hours without load | Derived: the same device carries the export. No document states it |
| `rcd` | Type B, unless separated or declared unnecessary by the maker | IEC 60364-7-712, [quoted by Schneider][quality] |
| `imbalance` | Largest phase difference with load alone, source alone and both | Schneider, same page |

Schneider allows 1.35 times the module's reverse current rating before it asks for string fuses. The check does not use that
allowance. Data sheets mostly print a fuse rating, and [LONGi][longi] and [Qcells][qcells] require protection for more than two
strings. The limit for `imbalance` belongs to the network operator and is an input.

The standards IEC 60364-7-712, IEC 62548, BS 7671 and AS/NZS 5033 are sold. Their rules appear here only where a public
document quotes them. Current factors for bifacial modules, derating of cables on a roof and operator limits are inputs.

## Not checked

Fuse voltage rating, DC isolators, surge protection, insulation, main DC cables after a combiner, start voltage,
strings per terminal, largest array power, earthing of frames and the inverter's own share of the fault current. Add that share
to `prospectiveA` yourself.

[ross]: https://pvlib-python.readthedocs.io/en/stable/reference/generated/pvlib.temperature.ross.html
[goodwe]: https://community.goodwe.com/static/images/2023-10-0790362.pdf
[tesla]: https://energylibrary.tesla.com/docs/Public/EnergyStorage/Powerwall/3/SystemDesign/en-us/GUID-E43D0BF8-6B91-469A-813A-C3EFC27D87DB.html
[smapl]: https://files.sma.de/downloads/DC-PL-en-11.pdf
[goodwe210]: https://community.goodwe.com/static/images/2023-05-26417097.pdf
[as5033]: https://www.sma-australia.com.au/for-solar-professionals/as-nzs-5033-2021-array-current-calculations-for-sma-inverters
[dti]: https://mcscertified.com/wp-content/uploads/2025/06/Guide_to_the_installation_of_PV_systems_2nd_Edition.pdf
[safety]: https://www.electrical-installation.org/enwiki/PV_System:_how_to_ensure_safety_during_normal_operation
[iet]: https://electrical.theiet.org/wiring-matters/years/2024/103-november-2024/how-does-the-installation-of-microgeneration-affect-the-rated-current-of-a-consumer-unit
[quality]: https://www.electrical-installation.org/enwiki/Power_quality_-_impact_of_solar_self-consumption
[longi]: https://static.longi.com/Installation_Manual_for_LON_Gi_Solar_PV_Modules_V17_15f62c5b73.pdf
[qcells]: https://us.qcells.com/wp-content/uploads/2023/07/Q_CELLS_Installation_manual_DUO-G6_TS_module_series_2020-11_Rev02_NA.pdf
