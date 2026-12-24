# Maximum demand and service size

**Gap.** `checkBoard` applies demand factors that the caller supplies. It does not suggest one or size a service.

## Who solves it

- LV-Design-Studio multiplies the connected load by a demand factor per load class.
- python-electric puts a simultaneity factor on each cable.

## Sources

EIG *Estimation of actual maximum kVA demand*:

| Figure | Content |
| --- | --- |
| A11 | Factor for a block of dwellings by number of consumers: 2 to 4 give 1, 5 to 9 give 0.78, 10 to 14 give 0.63 |
| A13 | Factor for a distribution board: 2 to 3 circuits 0.9, 4 to 5 give 0.8, 6 to 9 give 0.7, 10 or more 0.6 |
| A14 | Factor by use: lighting 1, heating and air conditioning 1, sockets 0.1 to 0.2 |

The guide leaves the factor to the designer. A13 quotes IEC 61439-2 and A14 quotes French practice (UTE C 15-105).
There is no international table for one dwelling. EV charging has a factor of 1 unless load control limits it
(EIG *EV charging: electrical installation design*, quoting IEC 60364-7-722.311).

## Method and inputs

Sum apparent power by use after the factor, take the largest phase current, and choose the next service rating.
Inputs: loads by use, factor by use with its source, and the ratings the network operator offers. The factor
table is an argument with a source string, like `Ratings`. No table is a default.

## Verification

EIG example: 25 dwellings of 6 kVA give 150 × 0.46 = 69 kVA and 100 A at 400 V. From the third
floor up the load is 36 + 24 = 60 kVA: 60 × 0.63 = 37.8 kVA and 55 A.
