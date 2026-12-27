// One function for each criterion of a radial circuit. Inputs are validated by the caller.
// R/X drop and fault loop use at least the insulation operating temperature.
import { buriedMethods } from "./data/buried.js";
import { ohmKm } from "./data/materials.js";
import { conventional, magnetic, magneticSeconds, thermal, touchLimit } from "./data/protection.js";
import type { Cable, Circuit, Load, Phase, RatingFactors, Rules, Supply } from "./types.js";
import { positive } from "./validate.js";

/** Resistance of one conductor of the run in Ω, at the operating temperature or that of the insulation if higher. */
function resistance({ material, insulation, operatingC, lengthM }: Cable, mm2: number,
  stated?: number): number {
  return ohmKm(material, mm2, Math.max(operatingC, insulation === "PVC" ? 70 : 90), stated) * lengthM / 1000;
}
export const lineResistance = (c: Cable): number => positive(resistance(c, c.mm2, c.ohmKm20), "r1");
export const protectiveResistance = (c: Cable): number =>
  positive(resistance(c, c.cpcMm2, c.cpcOhmKm20), "r2");

/** Voltage a load current is computed from: phase to neutral, or √3 times line voltage. */
export function voltages(s: Supply, phase: Phase) {
  const balanced = phase === "ABC";
  const nominal = balanced ? s.lineVoltage : s.u0;
  return { balanced, nominal, voltage: balanced ? Math.sqrt(3) * nominal : nominal };
}

function amperes(load: Load, voltage: number): number {
  return load.amps === undefined ? load.watts / (voltage * load.pf) : load.amps;
}

export function designCurrent(s: Supply, loads: readonly Load[], phase: Phase): number {
  const { voltage } = voltages(s, phase);
  let ib = 0;
  for (const load of loads) ib += amperes(load, voltage);
  return positive(ib, "ib");
}

export function dropRow(s: Supply, c: Circuit, rules: Rules, phase: Phase) {
  const { balanced, nominal, voltage } = voltages(s, phase);
  const { drop, lengthM } = c.cable;
  const r1 = "xOhmKm" in drop ? lineResistance(c.cable) : 0;
  let volts = 0;
  for (const load of c.loads) {
    const amps = amperes(load, voltage);
    if ("mvPerAmpM" in drop) {
      volts += drop.mvPerAmpM * lengthM * amps / 1000;
    } else {
      const pf = load.pf!;
      const x = drop.xOhmKm * lengthM / 1000;
      volts += (balanced ? Math.sqrt(3) : 2) * amps * (r1 * pf + x * Math.sqrt(1 - pf * pf));
    }
  }
  const vdPercent = positive(100 * volts / nominal, "vdPercent");
  const limit = rules.maxDropPercent;
  return { clause: "IEC 60364-5-52 Annex G", volts, vdPercent, limit, pass: vdPercent <= limit };
}

/** `factors` is what the rating provider returned for this cable. */
export function capacityRow(c: Circuit, source: string, factors: RatingFactors, ib: number) {
  const { it, ca, cg, cs = 1 } = factors;
  const ci = c.cable.ci === undefined ? 1 : c.cable.ci;
  const adjusted = positive(it, "it") * positive(ca, "ca") * positive(cg, "cg");
  const iz = positive(adjusted * positive(cs, "cs") * ci, "iz");
  const { inA } = c.device;
  const i2 = positive(conventional * inA, "i2");
  const limit = positive(1.45 * iz, "overload limit");
  const coordinated = ib <= inA && inA <= iz;
  return {
    clause: "IEC 60364-4-43 433.1", source, it, ca, cg, cs, ci, iz, i2, limit,
    coordinated, overload: i2 <= limit, pass: coordinated && i2 <= limit,
  };
}

/** Every input is declared, but the rating provider has no value for this combination. */
export interface Refused { refused: string }

/** The capacity row, or the provider's refusal of the combination. */
export function rate(c: Circuit, { ratings }: Pick<Rules, "ratings">, phase: Phase, ib: number) {
  let factors;
  try {
    factors = ratings.factors(c.cable, phase === "ABC");
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return { refused: error.message } satisfies Refused;
  }
  return capacityRow(c, ratings.source, factors, ib);
}

export function groupingWarnings(cable: Cable, ib: number, iz: number): string[] {
  const { method, grouping, soilResistivity } = cable;
  if (!buriedMethods.includes(method) || grouping <= 1) return [];
  if (soilResistivity === undefined || soilResistivity === 2.5) return [];
  if (ib < 0.9 * iz || ib > 1.1 * iz) return [];
  return [
    "Design current is within 10% of the corrected rating and soil resistivity differs from "
    + "the buried grouping tables' 2.5 K·m/W. Use a project-specific thermal calculation.",
  ];
}

/** `impedance` of the line and protective conductors. Their resistances are added if it is left out. */
export function faultRow(s: Supply, c: Circuit, rules: Pick<Rules, "cmin">, impedance?: number) {
  if (s.system === "TT") {
    const { ra } = s;
    const volts = c.rcd ? positive(ra * c.rcd.deltaA, "touch voltage") : null;
    return {
      clause: "IEC 60364-4-41 411.5.3", zs: null, volts, limit: touchLimit,
      maxDeltaA: touchLimit / ra, pass: volts !== null && volts <= touchLimit,
    };
  }
  const ia = positive(magnetic[c.device.curve] * c.device.inA, "ia");
  const limit = positive(rules.cmin * s.u0 / ia, "loop limit");
  const loop = impedance ?? lineResistance(c.cable) + protectiveResistance(c.cable);
  const zs = positive(s.ze + loop, "zs");
  return {
    clause: "IEC 60364-4-41 411.4", magneticSeconds, ia, zs, limit,
    pass: zs <= limit,
  };
}

export function thermalRow(c: Circuit) {
  const { material, insulation, mm2, cpcMm2 } = c.cable;
  const k = thermal[material][insulation];
  const minimumMm2 = Math.sqrt(c.device.letThroughA2s) / k;
  const line = mm2 >= minimumMm2;
  const cpc = cpcMm2 >= minimumMm2;
  return {
    clause: "IEC 60364-5-54 543.1.2 / IEC 60364-4-43 434.5.2", k, minimumMm2, line, cpc,
    pass: line && cpc,
  };
}

export function breakingRow(s: Supply, c: Circuit) {
  return {
    clause: "IEC 60364-4-43 434.5.1", requiredA: s.prospectiveA,
    pass: c.device.breakingA >= s.prospectiveA,
  };
}
