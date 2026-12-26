# Changelog

## Unreleased

- Take the conductor resistance from a table of the largest values by size and material instead of one resistivity for each
  metal. Voltage drop by R and X, loop impedance and voltage rise read up to 4.3 % low for Cu 50 mm², 1.3 % for Cu 70 mm²
  and 2 to 4.5 % for Al from 10 to 25 mm². They now follow the values that cable makers print. An area that the
  makers do not list takes the greatest product of resistance and area. For Al below 10 mm² that is 9 % more than before.
- For Cu from 1.5 to 35 mm² the values fall by 0.2 to 1.9 %, except for 2.5 mm², where they rise by 0.1 %. Protective
  conductors of 0.5, 0.75 and 1 mm² Cu fall by 2.8, 0.7 and 2.2 %.
- Of 400,000 random circuits 166,891 are answered. In these, 345 drops and 333 fault loops that passed now fail, all but
  one of each with Al or with Cu from 50 mm². 139 drops and 108 fault loops that failed now pass. No field without a resistance
  changes. In 10,293 random choices from an offer, 21 of 3,206 with Al take a larger size. With Cu 5 of 7,087 take a larger and 9 a
  smaller one. The 87 circuits of the acceptance script keep their choices.
- Add `assessFeeder`, which assesses the cable between two boards with unequal lines. The drop includes the neutral and is
  judged on the sum from the origin. `to` in the answer is the origin of the next cable, with its loss for each line and the
  impedance of the fault loop.
- Judge the capacity of a feeder by the larger of its fullest line and its neutral, which can carry more.
- Give a feeder on TN 5 s to disconnect if the breaker's 5 s current is declared as `trip5sA` and the cable withstands it so long.
- List in `open` what a feeder's verdict leaves out: selectivity, other states of the loads, a smaller neutral, harmonics
  and a reactance declared as 0.
- Add an optional `reason` to `Missing`.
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
