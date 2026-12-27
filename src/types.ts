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

/** Conductor resistance defaults to the solid or stranded value for each area and material. */
export interface Cable {
  material: "Cu" | "Al";
  insulation: "PVC" | "XLPE";
  method: string;
  mm2: number;
  cpcMm2: number;
  /** Line conductor resistance in Ω/km at 20 °C, from the cable data sheet. */
  ohmKm20?: number;
  /** Protective conductor resistance in Ω/km at 20 °C, independent of the line. */
  cpcOhmKm20?: number;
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

/** The cable fields a rating may depend on. */
export type RatedCable = Pick<Cable, "material" | "insulation" | "method" | "mm2" | "grouping" | "ambientC"
  | "soilResistivity">;

export interface RatingFactors { it: number; ca: number; cg: number; cs?: number }

export interface Ratings {
  source: string;
  /** Methods whose rating needs soilResistivity. */
  soilMethods?: readonly string[];
  /** Numbers of grouped circuits its tables list, for a search. Some methods may refuse one of them. */
  groupings?: readonly number[];
  /** Raises a RangeError for a combination the provider has no value for. */
  factors(cable: RatedCable, balanced: boolean): RatingFactors;
}

export interface Rules {
  ratings: Ratings;
  demand: Readonly<Record<string, number>>;
  maxDropPercent: number;
  incomerA?: number;
  maxSpreadA?: number;
  cmin: number;
}

/** The keys of a circuit row that carry a verdict. */
export type Criterion = "capacity" | "drop" | "fault" | "thermal" | "breaking";

/** The same declaration with any field absent. A rating provider is given whole. */
export type Declared<T> = T extends Ratings | string | number ? T
  : T extends readonly (infer U)[] ? readonly Declared<U>[]
    : { [K in keyof T]?: Declared<T[K]> };
