# Circuit design study

How other projects and public guides solve the parts of low-voltage design that `aich-elec` does not cover.
One page for each gap: who solves it, how, which inputs it needs, where the numbers come from and how a
result can be verified. Selection became `chooseCircuit` in 0.2.0, and
strings and back-feed became `aich-elec/solar`. The other pages describe methods, not functions of the library.

| Page | Gap |
| --- | --- |
| [selection](selection.md) | Smallest passing cable and device |
| [grouping](grouping.md) | Points into circuits, circuits onto phases |
| [demand](demand.md) | Maximum demand and service size |
| [coordination](coordination.md) | Discrimination, sub-boards, cumulative drop |
| [special-circuits](special-circuits.md) | RCD type, EV charging, surge protection |
| [earthing](earthing.md) | Electrode resistance |
| [solar-dc](solar-dc.md) | Strings, inverter ratio, DC cables and fuses |
| [solar-ac](solar-ac.md) | Back-feed, RCD, phase balance, voltage rise |
| [storage](storage.md) | Battery, backup, array size |

## Projects

Licences are those of the licence file at the commit shown. No code was copied.

| Project | Licence | Commit | Used for |
| --- | --- | --- | --- |
| [TomLXXVI/python-electric](https://github.com/TomLXXVI/python-electric) | MIT | a5a5d97b | Sizing order, breaker choice, selectivity |
| [Pdhruv15/LV-Design-Studio](https://github.com/Pdhruv15/LV-Design-Studio) | MIT OR Apache-2.0 | de916de9 | Phase balance, demand, selectivity |
| [e2nIEE/pandapower](https://github.com/e2nIEE/pandapower) | BSD-3-Clause | 9860f086 | Protection modules, cable data references |
| [pvlib/pvlib-python](https://github.com/pvlib/pvlib-python) | BSD-3-Clause | 79f012c7 | Cell temperature and inverter clipping |
| [NatLabRockies/SAM](https://github.com/NatLabRockies/SAM), [ssc](https://github.com/NatLabRockies/ssc) | BSD-3-Clause | 95c31709, 1ce14b07 | File lists only: equipment libraries, battery dispatch |
| [NatLabRockies/REopt.jl](https://github.com/NatLabRockies/REopt.jl) | Apache-2.0 | 9dafc721 | Outage simulation, sizing inputs |
| [Pinnnnnneapple/pvstring](https://github.com/Pinnnnnneapple/pvstring) | MIT | 689021f5 | String method, as a hint |

A repository is a hint about method, not a source of numbers. Every value needs a public document that carries it.

## Equipment databases

SAM and pvlib carry copies of the California Energy Commission module and inverter lists. The code licence
does not settle the terms of that data. The commission's
[conditions of use](https://www.energy.ca.gov/conditions-of-use) make most site material free for public use with
credit, but exclude third-party material and restrict commercial use of some of it. They do not say which part
covers values that manufacturers submit. The terms are therefore not established, and the lists should not be
shipped without written confirmation. Module and inverter values are inputs from the data sheet.

## Public sources

| Short name | Document |
| --- | --- |
| EIG | [Schneider Electric Electrical Installation Guide](https://www.electrical-installation.org/enwiki/Main_Page), by page |
| DTI 2006 | [Photovoltaics in Buildings, guide to the installation of PV systems, 2nd edition](https://mcscertified.com/wp-content/uploads/2025/06/Guide_to_the_installation_of_PV_systems_2nd_Edition.pdf), URN 06/1972 |
| IET 2024 | [Wiring Matters 103, microgeneration and the rated current of a consumer unit](https://electrical.theiet.org/wiring-matters/years/2024/103-november-2024/how-does-the-installation-of-microgeneration-affect-the-rated-current-of-a-consumer-unit) |
| ABB S 200 | [MCB catalogue 2022-01](https://library.e.abb.com/public/c874b174d67c4892b7d28f5b94aa48b9/B_ELSB_Cat_2022_01_MCBs.pdf), tripping characteristics |
| PVWatts | [PVWatts Version 5 manual, NREL/TP-6A20-62641](https://doi.org/10.2172/1158421) |

Clause numbers of IEC standards on these pages are those the public documents quote. The standards were not read.
