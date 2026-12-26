# Discrimination, sub-boards and cumulative drop

`assessFeeder` covers feeders with the drop and the loop impedance along the board tree. **Gap.** Selectivity and cascading are
not assessed, and each circuit is checked with the prospective current at the origin.

## Who solves it

- python-electric walks the network and adds the drop of each connection. It compares an upstream and a
  downstream device by current and by time.
- LV-Design-Studio adds the loop impedance along the board tree. It compares the upstream no-trip current with the
  largest fault at the downstream device and reports total selectivity or a limit.
- pandapower computes fault currents and clearing times of fuses and overcurrent relays on a network model.

## Method

- **Drop**: add the per-phase voltage drop of each segment from the origin. The limit applies to the sum.
- **Fault level**: add segment resistance and reactance to the source impedance. This gives a lower prospective
  current at a sub-board and a larger loop impedance at the end of the circuit.
- **Selectivity**: below the upstream instantaneous no-trip current two breakers discriminate by current.
  The lower edges are 3, 5 and 10 times In for curves B, C and D (ABB S 200, tripping characteristics, for
  IEC/EN 60898-1). Above that current only a manufacturer's table can answer.
- **Cascading** (a downstream breaking capacity below the fault level) always needs a manufacturer's table
  (EIG *Coordination between circuit-breakers*).

EIG states that selectivity is mandatory for safety services and recommended elsewhere. In a dwelling a missing
answer is a remark, not a failure.

- **Residual current devices** discriminate when the upstream device is selective or delayed and its sensitivity
  is at least three times that downstream (EIG *Coordination of residual current protective devices*).

## Inputs

The board tree, and cable and device of each feeder. For time selectivity, manufacturer data.

## Verification

EIG G32 has a feeder and a final circuit with cumulative drop, and the feeder tests use it. The residual current rule can be tested on
EIG Fig. F61 and F62.
