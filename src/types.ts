// Public declarations. Units are listed in README.
// Each circuit has one phase-to-neutral path or one balanced three-phase path.
export type Phase = "L1" | "L2" | "L3" | "ABC";

export type Supply = {
  phases: 1 | 3;
  u0: number;
  lineVoltage: number;
  prospectiveA: number;
} & (
  | { system: "TN-S" | "TN-C-S"; ze: number }
  | { system: "TT"; ra: number; ze?: number }
);

export type Load = { phase: Phase } & (
  | { watts: number; pf: number; amps?: never }
  | { amps: number; pf?: number; watts?: never }
);

export interface Cable {
  material: "Cu" | "Al";
  insulation: "PVC" | "XLPE";
  method: string;
  mm2: number;
  cpcMm2: number;
  lengthM: number;
  grouping: number;
  ambientC: number;
  soilResistivity?: number;
  operatingC: number;
  ci?: number;
  drop: { mvPerAmpM: number } | { xOhmKm: number };
}

export interface Circuit {
  id: string;
  loads: readonly Load[];
  cable: Cable;
  device: {
    curve: "B" | "C" | "D";
    inA: number;
    breakingA: number;
    letThroughA2s: number;
  };
  rcd?: { deltaA: number; type: string };
}

export interface Ratings {
  source: string;
  factors(cable: Cable, balanced: boolean): { it: number; ca: number; cg: number; cs?: number };
}

export interface Rules {
  ratings: Ratings;
  demand: Readonly<Record<string, number>>;
  maxDropPercent: number;
  incomerA?: number;
  maxSpreadA?: number;
  cmin: number;
}
