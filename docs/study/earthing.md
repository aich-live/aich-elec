# Earth electrode resistance

**Gap.** A TT supply needs `ra`. The caller has to know it.

## Source

EIG *Installation and measurements of earth electrodes*, with ρ in Ω·m and L in m:

| Electrode | Resistance | Condition |
| --- | --- | --- |
| Buried ring | 2ρ/L | L is the buried length |
| n rods | ρ/(n·L) | L is one rod's length; spacing above 4L |
| Vertical plate | 0.8ρ/L | L is the perimeter; each side at least 0.5 m |

Fig. E23 gives resistivity ranges by soil. Two examples are clayey sand from 50 to 500 Ω·m and granite from 1,500
to 10,000 Ω·m. The same page says a value at 1 m depth can change threefold between seasons.

## What it can and cannot answer

The range of one soil name covers a factor of ten, so the formula is a feasibility estimate before
measurement. It must not feed a passing TT check. The measured resistance does that. The useful direction is the
reverse: the resistance limit is 50 V / IΔn, which is 167 Ω for 300 mA. The formula then gives the ring or rods
needed at the unfavourable end of the range.

## Verification

Hand values from the three formulas. A 2 m rod in 100 Ω·m gives 50 Ω. Two rods 8 m apart are refused, because the
condition is more than 4L. EIG Fig. F11 already covers the TT check that uses `ra`.
