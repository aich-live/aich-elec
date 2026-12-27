# Changelog

## 0.4.0 (2026-12-27)

- Set `ohmKm20` and `cpcOhmKm20` independently in Ω/km at 20 °C for the line and
  protective conductor. Missing values still use the table. A separate voltage drop
  coefficient still takes precedence for voltage drop.
- Supply the resistances on each offered size for `chooseCircuit` and `circuitLimits`.
  A resistance shared across a draft is rejected.
- Check solar phase loads and tracker limits against independent enumeration.

## 0.3.0

- Browser bundles can omit unused calculations. The package now uses the native square root
  directly and has no runtime dependencies.
- Take the conductor resistance from a table of the largest values by size and material, as cable makers print them, instead of
  one resistivity for each metal. Voltage drop by R and X, loop impedance and voltage rise follow it.
- Who gets a different answer: circuits with aluminium or with copper of 50 or 70 mm² have a higher drop and loop impedance, so some that
  passed now fail. With copper up to 35 mm² both are slightly lower, except for 2.5 mm², so a few that failed now pass.

  | mm² | Cu before, Ω/km at 20 °C | Cu now | Change | Al before | Al now | Change |
  | --- | --- | --- | --- | --- | --- | --- |
  | 0.5 | 37.02 | 36.0 | −2.8 % | – | – | – |
  | 0.75 | 24.68 | 24.5 | −0.7 % | – | – | – |
  | 1 | 18.51 | 18.1 | −2.2 % | – | – | – |
  | 1.5 | 12.34 | 12.1 | −1.9 % | – | – | – |
  | 2.5 | 7.404 | 7.41 | +0.1 % | 11.76 | 12.8 | +9.0 % |
  | 4 | 4.628 | 4.61 | −0.4 % | 7.353 | 8.01 | +9.0 % |
  | 6 | 3.085 | 3.08 | −0.2 % | 4.902 | 5.34 | +9.0 % |
  | 10 | 1.851 | 1.83 | −1.1 % | 2.941 | 3.08 | +4.7 % |
  | 16 | 1.157 | 1.15 | −0.6 % | 1.838 | 1.91 | +3.9 % |
  | 25 | 0.7404 | 0.727 | −1.8 % | 1.176 | 1.20 | +2.0 % |
  | 35 | 0.5289 | 0.524 | −0.9 % | 0.8403 | 0.868 | +3.3 % |
  | 50 | 0.3702 | 0.387 | +4.5 % | 0.5882 | 0.641 | +9.0 % |
  | 70 | 0.2644 | 0.268 | +1.4 % | 0.4201 | 0.443 | +5.4 % |

  The makers list no Al below 10 mm². It takes the greatest product of resistance and area in the table, as any other size that they do not
  list. From 95 to 300 mm², which the built-in rating tables do not reach, Cu changes by −2.6 to +0.5 % and Al by +2.0 to +5.1 %.
- State that flexible cables, such as cords to cookers and chargers, have up to 10 % more resistance than the table.
- Of 400,000 random circuits 166,891 are answered. In these, 345 drops and 333 fault loops that passed now fail, all but
  one of each with Al or with Cu from 50 mm². 139 drops and 108 fault loops that failed now pass. No field without a resistance
  changes. In 10,293 random choices from an offer, 21 of 3,206 with Al take a larger size. With Cu 5 of 7,087 take a larger and 9 a
  smaller one. The 87 circuits of the acceptance script keep their choices.
- Add `assessFeeder`, which assesses the cable between two boards with unequal lines. The drop includes the neutral and is
  judged on the sum from the origin. `to` in the answer is the origin of the next cable, with its loss for each line and the
  impedance of the fault loop.
- Ask for `phases` of a feeder when a three-phase supply and one current leave open whether the cable has one line or three.
- Judge the capacity of a feeder by the larger of its fullest line and its neutral, which can carry more.
- Give a feeder on TN 5 s to disconnect if the breaker's 5 s current is declared as `trip5sA` and the cable withstands it so long.
  D breakers are judged with 11 % more energy. A `reason` tells if the loop holds and only the conductor size fails.
- List in `open` what a feeder's verdict leaves out: selectivity, other states of the loads, a smaller neutral, harmonics,
  flexible conductors and a reactance declared as 0.
- Add an optional `reason` to `Missing`.
- State in the limits that copper above 185 mm² reads low, by about 6 % at 300 mm² and 50 Hz, because skin and proximity effect are left out.
- State in the limits that loads of constant power lose more than the calculated drop, in circuits as in feeders.
- Apart from the conductor resistance, keep every result of the other functions unchanged, bit for bit.

## 0.2.0

- Add `aich-elec/solar`: `stringRange`, `checkArray`, `checkConnection` and `stringLayouts` for the strings of a
  roof array, their inverter and its connection to the board. `vmpCoefficient` derives a substitute for a Vmpp
  coefficient that the data sheet leaves out.
- Add an `exports` map with the entries `aich-elec` and `aich-elec/solar`. Imports from `aich-elec` stay as they were.
- Add `chooseCircuit`, which picks the smallest passing device rating and cable size from an offer.
- Add `assessCircuit`, which assesses each criterion of a partly declared circuit and lists its missing fields.
  A combination the rating table lacks is reported as `refused`, and the other criteria still answer.
- Add `circuitLimits`, which gives the longest run, the highest source impedance with the run it holds at, and the highest
  electrode resistance, let-through energy and grouping that a device and size hold for.
- Add the optional `soilMethods` and `groupings` fields to `Ratings` and export the `CircuitRow`, `RatedCable` and `RatingFactors` types.
- Raise `RangeError` instead of `TypeError` when the device, rating provider, demand factors or RCD type are absent, or a load or the supply is malformed.
- State the thermal conditions of the EIT installation groups from Table 5-47.
- Document circuit and board checks with executable examples and correct the A1 PVC column description.
- Add a cable sizing and voltage drop calculator, API reference and validation guide.
- Add repository and homepage links and a tag workflow for release archives and npm staging.
- Keep every result of `checkCircuit` and `checkBoard` for complete input unchanged, bit for bit.
