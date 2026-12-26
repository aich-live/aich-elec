# Guide

## Start with full load

Use phase-neutral voltage for one phase and line voltage for balanced ABC loads.
At unity power factor, a 2300 W appliance draws 10 A on a 230 V circuit.
Board diversity under IEC 60364-1:2005 §311 affects the board totals only.

## Compare cable sizes

Choose a rating method for the installation. The [calculator](./examples.md) uses
IEC 60364-5-52:2009 Table C.52.1. Changing the method changes how well the cable can shed heat.
Under IEC 60364-4-43:2008 §433.1, compare design current, device rating and corrected capacity
in that order. Check the conventional tripping current too.

For voltage drop (IEC 60364-5-52:2009 Annex G), enter the one-way length in metres.
At unity power factor, the single-phase drop is twice the current times the resistance of one core.
Doubling the length doubles the drop. Doubling the cross-section in mm² halves it.

## Follow the feeders

Assess the cables between boards from the origin outwards with `assessFeeder`, and give each answer's `to` to the next cable.
State the current and power factor of each line, and `phases: 1` for a one-phase cable from a three-phase board. The [garden house example](./examples.md#garden-house-behind-a-feeder) ends
with a circuit that gets the rest of the voltage drop. Read `open` for what a pass leaves out.

## Read the result

Inspect fault protection, thermal withstand and breaking capacity separately in the [API](./api.md).
Check warnings even when all criteria pass. See [validation](./validation.md) for worked checks.

## Limits

<!--@include: ../README.md#limits-->

<!--@include: ../README.md#sources-->
