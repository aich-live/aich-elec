# Solar: battery, backup and array size

These steps are energy calculations over a year. They use no cable or protection function.

## 5. Battery and backup

- **Dispatch.** Generation serves the load, the surplus charges, the rest is exported. Limits are stored
  energy, power and round-trip efficiency. REopt's `outage_simulator.jl` starts an outage at every hour of the year
  and counts the hours until the critical load is not met. The result is a distribution, not one number.
- **Power.** The backup inverter must carry the largest simultaneous load of the circuits it keeps, including motor
  starting. An hourly load cannot show that peak. Loads of the circuits are needed.
- **DC or AC side.** A DC-coupled battery shares the inverter and its AC limit. An AC-coupled one adds its own current
  to the back-feed sum.
- **Earthing in island mode.** The neutral is no longer earthed by the network. EIG Fig. K59, quoting IEC
  60364-8-82, tabulates the allowed changes between connected and island mode. Fault current from an inverter may be
  too small to trip a breaker, so the loop check must be repeated with the inverter's contribution or rely on
  residual current devices. This part is refused without the maker's fault current.

Inputs: battery energy, power, efficiency and coupling; circuits on the backup board with loads; hourly load.

## 6. How large the array should be

Repeat the hourly year for a few sizes that fit the roof. Report generation, self-use, export and import
for each, then cost with local prices and tariffs. REopt solves an optimisation with many financial inputs. A
short table over real module counts is easier to verify and needs no solver.

Inputs: hourly generation of one module per plane, hourly load, tariff for import and export, installed price.
Prices, tariffs and export rules are local data. A repository's defaults describe the United States and are not used.

## Verification

- Energy balance each hour: generation = self-use + charging + export + clipping.
- A battery of zero size reproduces the case without one. An outage longer than stored energy divided by a constant load fails at
  that hour.
- Marginal self-use never rises with array size for a fixed load and no battery.
