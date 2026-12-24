# Changelog

## Unreleased

- Add `aich-elec/solar`: `stringRange`, `checkArray`, `checkConnection` and `stringLayouts` for the strings of a
  roof array, their inverter and its connection to the board. `vmpCoefficient` derives a substitute for a Vmpp
  coefficient that the data sheet leaves out.
- Add an `exports` map with the entries `aich-elec` and `aich-elec/solar`. The first is unchanged.

## 0.1.1

- Document circuit and board checks with executable examples and correct the A1 PVC column description.
- Add a cable sizing and voltage drop calculator, API reference and validation guide.
- Add repository and homepage links and a tag workflow for release archives and npm staging.
- Keep calculation behavior unchanged.
