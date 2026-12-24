# Changelog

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
