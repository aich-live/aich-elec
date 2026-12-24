# Smallest passing cable and device

**Gap.** `checkCircuit` tests a declared cable and device. Someone must still choose them.

## Who solves it

- python-electric corrects the load current for temperature and grouping, takes the next device rating, then the
  smallest section with Ib ≤ In ≤ Iz. Drop, disconnection and short circuit are later checks. Its breaker
  adviser lists every candidate that passes and ranks them.
- LV-Design-Studio sizes breakers and wires from fixed lists with a minimum wire size per circuit use.
- pandapower has no selection of building cables. Its standard cables are utility types.

## Method

Search over the existing check instead of inverting each formula:

1. Sort the offered devices by rating. Skip those below the design current.
2. For each device, try the offered sizes from the smallest up. Skip a size the rating table does not list, and
   record that it was skipped. A missing table entry is a refusal, never a failure.
3. Return the first pair for which `checkCircuit` passes, and what the next smaller rated size failed.

The device order matters. A larger device can pass where a smaller one fails only on breaking capacity or let-through
energy, because those are properties of the device. The search is small: 9 devices by 10 sizes is
at most 90 circuit checks.

Three cases need an answer other than a size: the load exceeds every device (divide the circuit), no size
passes (report what the largest one fails), and the smallest offered size passes (no smaller size exists).

## Inputs

Loads, length, installation method, insulation, ambient temperature, grouping and supply, as for `checkCircuit`.
In addition:

- **Devices**: curve, rating, breaking capacity and let-through energy of each. Let-through energy is
  manufacturer data at the prospective current. It has no general value.
- **Sizes**: line and protective areas with their drop data. A tabulated mV/A/m coefficient belongs to one size.
- **Drop limit** per use. EIG *Maximum voltage drop limit*, Fig. G27: 3% lighting and 5% other uses from a
  public low-voltage network; 6% and 8% from a private supply.

EIG *Residential electrical installation: Circuits* states equal line, neutral and protective areas up to 32 A.

## Verification

- Every returned circuit passes `checkCircuit`. Every rated size below it fails with the same device.
- EIG worked examples already in the tests (G31, G32, G53): the chosen size must not be larger than the example's
  size when the example's device and limits are given.
- Property: with one device, a longer run, a hotter ambient or more grouped circuits never gives a smaller size.
