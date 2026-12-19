// Radial circuit calculations for declared loads and protection.
// R/X drop and fault loop use at least the insulation operating temperature.
import { materials } from "./data/materials.js";
import sqrt from "@stdlib/math-base-special-sqrt";
import { conventional, magnetic, magneticSeconds, thermal, touchLimit } from "./data/protection.js";
import type { Cable, Circuit, Load, Phase, Rules, Supply } from "./types.js";

function positive(value: number, name: string, max = Infinity): number {
  if (!Number.isFinite(value) || value <= 0 || value > max) throw new RangeError(name);
  return value;
}

function nonnegative(value: number, name: string): number {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(name);
  return value;
}

function validate(s: Supply, c: Circuit, rules: Rules): Phase {
  if (typeof c.id !== "string" || !c.id.trim()) throw new RangeError("Missing circuit id");
  if (!c.loads?.length) throw new RangeError("Expected non-empty loads");
  if (!c.cable?.drop || typeof c.cable.drop !== "object") throw new RangeError("Missing cable.drop");
  const phase = c.loads[0]?.phase;
  if (![1, 3].includes(s.phases) || !phase || !["L1", "L2", "L3", "ABC"].includes(phase)
    || (s.phases === 1 && phase !== "L1") || c.loads.some(l => l.phase !== phase)) {
    throw new RangeError("Invalid or mixed circuit phases");
  }
  if (!["TN-S", "TN-C-S", "TT"].includes(s.system)) throw new RangeError("system");
  positive(s.u0, "u0");
  positive(s.lineVoltage, "lineVoltage");
  if (s.system !== "TT") positive(s.ze, "ze");
  positive(s.prospectiveA, "prospectiveA");
  positive(rules.maxDropPercent, "maxDropPercent", 100);
  positive(rules.cmin, "cmin", 1);
  if (!Object.hasOwn(rules.demand, c.id)) throw new RangeError("Missing demand factor");
  if (c.rcd !== undefined) {
    positive(c.rcd.deltaA, "deltaA");
    if (!c.rcd.type.trim()) throw new RangeError("RCD type");
  }
  positive(c.device.inA, "inA");
  positive(c.device.breakingA, "breakingA");
  positive(c.device.letThroughA2s, "letThroughA2s");
  if (!Object.hasOwn(magnetic, c.device.curve)) throw new RangeError("curve");
  return phase;
}

function resistance(c: Cable) {
  if (!["Cu", "Al"].includes(c.material) || !["PVC", "XLPE"].includes(c.insulation)) {
    throw new RangeError("Unsupported conductor");
  }
  positive(c.mm2, "mm2", 300);
  positive(c.cpcMm2, "cpcMm2", 300);
  positive(c.lengthM, "lengthM");
  if (!Number.isSafeInteger(c.grouping) || c.grouping < 1) throw new RangeError("grouping");
  if (!Number.isFinite(c.ambientC) || c.operatingC < c.ambientC) throw new RangeError("ambientC");
  const { rho20, alpha } = materials[c.material];
  const operating = positive(c.operatingC, "operatingC");
  const hot = Math.max(operating, c.insulation === "PVC" ? 70 : 90);
  const r = positive(rho20 * (1 + alpha * (hot - 20)) * c.lengthM, "resistance");
  return {
    dropR: positive(r / c.mm2, "dropR"),
    r1: positive(r / c.mm2, "r1"),
    r2: positive(r / c.cpcMm2, "r2"),
  };
}

function current(load: Load, voltage: number, needsPf: boolean) {
  if ((load.amps === undefined) === (load.watts === undefined)) throw new RangeError("Load units");
  if (load.pf === undefined && (needsPf || load.watts !== undefined)) throw new RangeError("Missing pf");
  const pf = load.pf === undefined ? 1 : positive(load.pf, "pf", 1);
  const amps = load.amps === undefined ? positive(load.watts!, "watts") / (voltage * pf)
    : positive(load.amps, "amps");
  return { amps, pf };
}

function demand(s: Supply, c: Circuit, phase: Phase, rules: Rules, r1: number) {
  const balanced = phase === "ABC";
  const nominal = balanced ? s.lineVoltage : s.u0;
  const voltage = balanced ? sqrt(3) * nominal : nominal;
  const factor = positive(rules.demand[c.id]!, "demand", 1);
  const { drop, lengthM } = c.cable;
  if (("xOhmKm" in drop) === ("mvPerAmpM" in drop)) throw new RangeError("Drop method");
  let ib = 0;
  let volts = 0;
  for (const load of c.loads) {
    const { amps, pf } = current(load, voltage, "xOhmKm" in drop);
    ib += amps;
    if ("mvPerAmpM" in drop) {
      volts += positive(drop.mvPerAmpM, "mvPerAmpM") * lengthM * amps / 1000;
    } else {
      const x = nonnegative(drop.xOhmKm, "xOhmKm") * lengthM / 1000;
      volts += (balanced ? sqrt(3) : 2) * amps * (r1 * pf + x * sqrt(1 - pf * pf));
    }
  }
  const vdPercent = positive(100 * volts / nominal, "vdPercent");
  const va = positive(ib * voltage, "va");
  const limit = rules.maxDropPercent;
  return {
    design: { clause: "IEC 60364-1 311", phase, factor, ib: positive(ib, "ib"), va },
    drop: { clause: "IEC 60364-5-52 Annex G", volts, vdPercent, limit, pass: vdPercent <= limit },
  };
}

function coordination(c: Circuit, rules: Rules, balanced: boolean, ib: number) {
  const { it, ca, cg, cs = 1 } = rules.ratings.factors(c.cable, balanced);
  const ci = positive(c.cable.ci === undefined ? 1 : c.cable.ci, "ci", 1);
  const adjusted = positive(it, "it") * positive(ca, "ca") * positive(cg, "cg");
  const iz = positive(adjusted * positive(cs, "cs") * ci, "iz");
  const { inA } = c.device;
  const i2 = positive(conventional * inA, "i2");
  const limit = positive(1.45 * iz, "overload limit");
  const coordinated = ib <= inA && inA <= iz;
  return {
    clause: "IEC 60364-4-43 433.1", source: rules.ratings.source, it, ca, cg, cs, ci, iz, i2, limit,
    coordinated, overload: i2 <= limit, pass: coordinated && i2 <= limit,
  };
}

function groupingWarnings(cable: Cable, ib: number, iz: number): string[] {
  const { method, grouping, soilResistivity } = cable;
  if (!["D", "D1", "D2"].includes(method) || grouping <= 1) return [];
  if (soilResistivity === undefined || soilResistivity === 2.5) return [];
  if (ib < 0.9 * iz || ib > 1.1 * iz) return [];
  return [
    "Design current is within 10% of the corrected rating and soil resistivity differs from "
    + "the buried grouping tables' 2.5 K·m/W. Use a project-specific thermal calculation.",
  ];
}

function protection(s: Supply, c: Circuit, rules: Rules, r1: number, r2: number) {
  if (s.system === "TT") {
    const ra = positive(s.ra, "ra");
    const volts = c.rcd ? positive(ra * c.rcd.deltaA, "touch voltage") : null;
    return {
      clause: "IEC 60364-4-41 411.5.3", zs: null, volts, limit: touchLimit,
      maxDeltaA: touchLimit / ra, pass: volts !== null && volts <= touchLimit,
    };
  }
  const ia = positive(magnetic[c.device.curve] * c.device.inA, "ia");
  const limit = positive(rules.cmin * s.u0 / ia, "loop limit");
  const zs = positive(s.ze + (r1 + r2), "zs");
  return {
    clause: "IEC 60364-4-41 411.4", magneticSeconds, ia, zs, limit,
    pass: zs <= limit,
  };
}

function withstand(c: Circuit) {
  const { material, insulation, mm2, cpcMm2 } = c.cable;
  const k = thermal[material][insulation];
  const minimumMm2 = sqrt(c.device.letThroughA2s) / k;
  const line = mm2 >= minimumMm2;
  const cpc = cpcMm2 >= minimumMm2;
  return {
    clause: "IEC 60364-5-54 543.1.2 / IEC 60364-4-43 434.5.2", k, minimumMm2, line, cpc,
    pass: line && cpc,
  };
}

export function checkCircuit(s: Supply, c: Circuit, rules: Rules) {
  const phase = validate(s, c, rules);
  const { dropR, r1, r2 } = resistance(c.cable);
  const { design, drop } = demand(s, c, phase, rules, dropR);
  const capacity = coordination(c, rules, phase === "ABC", design.ib);
  const fault = protection(s, c, rules, r1, r2);
  const thermalCheck = withstand(c);
  const breaking = {
    clause: "IEC 60364-4-43 434.5.1", requiredA: s.prospectiveA,
    pass: c.device.breakingA >= s.prospectiveA,
  };
  return {
    circuit: c.id, device: c.device, cable: c.cable, rcd: c.rcd,
    ib: design.ib, inA: c.device.inA, iz: capacity.iz, vdPercent: drop.vdPercent, zs: fault.zs,
    design, capacity, drop, fault, thermal: thermalCheck, breaking, dropR, r1, r2,
    warnings: groupingWarnings(c.cable, design.ib, capacity.iz),
    pass: capacity.pass && drop.pass && fault.pass && thermalCheck.pass && breaking.pass,
  };
}
