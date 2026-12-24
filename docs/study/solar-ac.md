# Solar: the connection to the board

**Gap.** `checkBoard` knows loads only. An inverter is a source on the same busbar.

| Check | Rule | Source |
| --- | --- | --- |
| Dedicated circuit | No load and no socket on the inverter's circuit | DTI 2006 section 2.3.1 |
| Circuit | Ib is the inverter's largest output current; `checkCircuit` applies | |
| Board rating | InA ≥ In of the incoming device + sum of generator output currents | IET 2024, quoting BS 7671 551.7.2 |
| RCD | Type B unless separated or declared unnecessary by the maker. TT needs one, TN only if the breaker is too slow | EIG, see [special circuits](special-circuits.md), and SMA RCD-TI-en-45 |
| Voltage rise | At most 1% recommended between inverter and board | DTI 2006 section 2.3.1 |
| Fault level | Add the inverter's short-circuit contribution, from its maker | EIG prosumer pages |
| Phase balance | Single-phase inverters spread evenly over three phases | EIG *Power quality - impact of solar self-consumption* |

## Method

- **Back-feed.** The IET example fails: a 100 A board behind a 100 A device with a 16 A inverter needs 116 A.
  The article lists the remedies: a smaller incoming device, a board of higher rating, a board whose maker declares the arrangement,
  or a connection upstream.
- **Voltage rise.** The inverter pushes current toward the origin, so its terminals sit above the board by the
  same resistive and reactive terms as a drop, with the current reversed. The drop calculation applies at unity
  power factor. The trip voltage of the inverter belongs to the network operator's rules and is an input.
- **Phase balance.** Evaluate every mode: no sun with full load, full sun with no load, and both. Imbalance is the
  largest signed difference between phases. This method is derived here. SMA's leaflet on VDE-AR-N 4105 adds up the uncoupled
  one-phase inverters of a phase, at most 4.6 kVA, so other sources on the same phase count too.
- **Export limit.** A limit is an operator's number. It is compared with AC rating minus the smallest load, or met
  by a declared limiter.

## Inputs

Inverter phases, rated power, largest current, separation, fault contribution and the maker's RCD statement;
rated current of the board; incoming device; cable; operator limits.

## Verification

The IET example gives 116 A against 100 A (fail) and 125 A (pass). For the voltage rise, an inverter circuit and a load circuit with
the same current must give the same magnitude. The Fig. G30 and G31 drop examples cover the arithmetic.
