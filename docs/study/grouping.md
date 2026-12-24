# Points into circuits, circuits onto phases

**Gap.** `checkBoard` reports the phase currents of a schedule. It does not arrange one.

## Who solves it

- LV-Design-Studio sorts circuits by current and puts each on the least loaded phase. Circuits behind one
  residual current device stay together.
- No permissively licensed project found assigns the points of a floor plan to circuits.

## Method

**Points.** EIG *Residential electrical installation: Circuits* gives rules, not an optimum: at least one lighting circuit
for each 50 m², at least one 16 A socket circuit, and a dedicated circuit for each high-load appliance. The
number of sockets on one circuit is a national rule. It must be an input.

**Phases.** Largest current first, onto the phase with the smallest sum. Three-phase circuits add to all
three phases first. This greedy order is not always optimal. A dwelling has few circuits, so an exhaustive
search on small boards can measure how far it is from the optimum.

## Inputs

Circuit currents after demand factors, groups that must share a phase, and circuits that are already fixed.
For points: use, room, load and the national limits.

## Verification

- Spread is never larger than that of the order in which the circuits were given.
- Exhaustive comparison on generated boards of up to nine circuits.
- Fixed circuits do not move, and the result does not depend on input order when currents are distinct.
