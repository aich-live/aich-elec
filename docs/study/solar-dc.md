# Solar: strings, inverter ratio, DC cables

**Gap.** Nothing in the library describes a direct-current source.

## 1. Strings

EIG *Photovoltaic system sizing* gives three limits for N modules in series and P strings on one tracker:

- N × Voc at the lowest cell temperature < the inverter's maximum input voltage. Exceeding it can destroy the inverter.
- N × Vmpp at the highest cell temperature > the lower end of the tracking window. N × Vmpp at the lowest
  temperature should stay below the upper end.
- P × Isc < the maximum input current of the tracker. Data sheets now print two limits: P × Impp against the operating
  current, where an excess loses energy, and 1.25 × P × Isc against the short-circuit limit, which protects the inverter. The factor 1.25 is
  from AS/NZS 5033:2021 as quoted by SMA Australia. Some makers accept a string at 1.0 × Isc.

Voltage at a cell temperature T is V(25 °C) × (1 + β × (T − 25)), with β per °C from the data sheet. Voc and
Vmpp have different coefficients. If a data sheet gives none for Vmpp, that check stays without a verdict. The caller may
pass γ(Pmax) − α(Isc) for crystalline silicon, which follows from Pmp = Vmp × Imp. The Voc coefficient is no substitute: it makes
hot Vmpp too high.

- **Cold cell**: before sunrise the cell is near air temperature, so the lowest air temperature is used.
- **Hot cell**: air temperature plus a rise with irradiance. pvlib implements several published models. The
  nominal-temperature form is Tair + (NOCT − 20) × G/800, with G in W/m² (Ross, 15th IEEE Photovoltaic Specialist
  Conference, 1981, as cited by pvlib; the paper itself was not read).
- **One string, one plane**: modules in series carry one current. Different tilt, azimuth or shading in a string
  limits all of it to the weakest module. Arrays that differ need their own tracker or their own string.

Inputs: module Voc, Vmpp, Isc, Impp, coefficients, maximum system voltage and series fuse rating; inverter
voltage limits and currents of each tracker; two cell temperatures; plane and shading of each module.

DTI 2006 section 2.1.2 uses fixed factors for crystalline modules, Voc × 1.15 and Isc × 1.25. They suit the
United Kingdom. They can serve as a comparison, not as a substitute for a colder site.

## 2. Inverter ratio

EIG: inverter power between 0.8 and 1 times array power in Europe. Low latitudes and shallow planes differ.
A better answer comes from an hourly year: clip each hour at the AC rating and add up the loss. PVWatts does
this with a part-load efficiency curve, and pvlib implements the same equations. An hourly mean hides short peaks,
so the clipped energy is a lower bound. Single phase is usual below 10 kW (EIG), but the network
operator decides.

Inputs: hourly DC power, AC rating, nominal efficiency.

## 3. DC cables and string fuses

- **Current**: at least 1.25 × Isc (DTI 2006 section 2.1.2). A string cable without fuses among P parallel strings
  needs (P − 1) × 1.25 × Isc when that is larger (section 2.1.10).
- **Reverse current**: with P parallel strings a faulted one receives up to (P − 1) × 1.25 × Isc. It must not exceed
  the rating on the module's data sheet, or each string needs a fuse. EIG *PV system: how to ensure safety during
  normal operation* asks for string protection only when 1.35 × that rating is less than (P − 1) × Isc,max. The factor 1.35
  is not used here: most sheets print a series fuse rating, not a tested reverse current. LONGi and Qcells require
  protection for more than two parallel strings.
- **Fuse**: between 1.5 and 2.4 × Isc (same page), and not above the series fuse rating on the module's data sheet.
- **Where the two guides differ**: DTI 2006 omits fuses for up to three strings if the module withstands
  2 × 1.15 × Isc, and limits the fuse to below 2 × Isc. EIG quotes the 2017 edition of IEC 60364-7-712, which is
  newer, so its fuse range is used. The reverse current is tested for every number of strings, against the printed rating
  without EIG's 1.35. The module's series fuse rating caps the fuse in both.
- **Drop**: two conductors, resistance at operating temperature and no reactance.
- **Ampacity** of PV cable in free air on a roof: no public table was found. The maker's rating and derating
  must be inputs. Without them the check is refused.
- **Isolator**: rated for DC at the cold string voltage and 1.25 × Isc.
- **Insulation**: above 120 V DC double or reinforced insulation is required (same page).

`checkCircuit` does not apply here. Its device curves, fault loop and breaking checks describe AC circuits, and a
photovoltaic source gives little more than its operating current into a fault. Only resistance and drop are shared.

## Verification

No complete published numeric string example with a stated data sheet was found in the guides. The tests would
use hand calculations from data sheet values, both sides of each limit, and independent agreement with pvlib for
cell temperature and clipping.
