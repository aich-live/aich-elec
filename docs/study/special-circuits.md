# RCD type, EV charging and surge protection

**Gap.** `rcd.type` is recorded. It is not compared with the load.

## Rules a public document states

| Circuit | Rule | Source |
| --- | --- | --- |
| Sockets, bathrooms, lighting | 30 mA | EIG *Residential: Protection of people* |
| EV, each AC connecting point | Own circuit; own device of at most 30 mA, at least type A | EIG *EV charging: electrical installation design*, quoting IEC 60364-7-722 |
| EV with an IEC 62196 connector | Type B, or type A or F with a 6 mA DC detector, unless the station provides it | same |
| EV demand | Factor 1 unless load control is installed | same |
| EV sizing | 16 A for 3.7 kW and 32 A for 7 kW single phase; 16 A for 11 kW and 32 A for 22 kW three phase | same, Fig. EV22 |
| Photovoltaic inverter | Type B unless the inverter separates AC and DC or its maker says type B is not required | EIG *Power quality - impact of solar self-consumption*, quoting IEC 60364-7-712 |
| TT origin | 300 mA, selective type as an option | EIG *Residential: Protection of people* |

## Surge protection

EIG *SPD for photovoltaic applications* gives a critical DC length for a dwelling of 115/Ng metres, where Ng is
the ground flash density. Devices are required on the DC side at or above it. A second device is
necessary when the run exceeds 10 m. Connections are kept below 0.5 m. Ng must be an input: no value is
given for a site.

## Method and inputs

A table from circuit use to required type and sensitivity. A wrong or missing type fails. An unknown use is
refused. Inputs: circuit use, station or inverter declaration, and Ng with its source.

## Verification

One test for each row above. These are rules rather than calculations, so there is no numeric example.
