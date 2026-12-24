// Real modules and inverters. Every value is copied from the maker's document linked beside it. Inverter sheets are
// on the makers' sites. For the module sheets only copies on resellers' sites could be read, as each link says.
// Only the first pair has string limits that its maker publishes for the module's values. For the other four no
// public document states them: the makers point to interactive tools. Those limits are hand calculations.
// No module sheet prints a coefficient for Vmpp, so every real pair leaves the tracker window unassessed.
import test from "node:test";
import assert from "node:assert/strict";
import { checkArray, stringRange } from "../../dist/solar/index.js";

const face = { currentFactor: 1 };
// https://www.enerklima.it/wp-content/uploads/2023/05/ja-solar-jam72s30-525-530-540-545-550-scheda-tecnica-pannelli-solari.monocristallini.pdf
// Reseller's copy.
const ja550 = {
  vocV: 49.9, vmpV: 41.96, iscA: 14, impA: 13.11, betaVocPerC: -0.00275, maxSystemV: 1500, seriesFuseA: 25, ...face,
};
// https://cdn.shopify.com/s/files/1/0551/5385/2581/files/longi_Datasheet_-_LR5-54HTH-440M.pdf
// Reseller's copy.
const longi440 = {
  vocV: 39.53, vmpV: 33.24, iscA: 14.3, impA: 13.24, betaVocPerC: -0.0023, maxSystemV: 1500, seriesFuseA: 25, ...face,
};
// https://www.go-solar.fr/wp-content/uploads/2025/04/fiche-technique-Q.TRON-BLK-M-G2-SERIES.pdf
// Reseller's copy. The sheet prints a maximum reverse current, not a fuse rating.
const qcells440 = {
  vocV: 39.88, vmpV: 33.33, iscA: 13.9, impA: 13.2, betaVocPerC: -0.0024, maxSystemV: 1000, seriesFuseA: 25, ...face,
};
// https://www.instalenergy.com/products/files/tsm-400.pdf
// Reseller's copy of a preliminary sheet, marked so by Trina. Its values may differ from the final sheet.
const trina400 = {
  vocV: 41.2, vmpV: 34.2, iscA: 12.28, impA: 11.7, betaVocPerC: -0.0025, maxSystemV: 1500, seriesFuseA: 20, ...face,
};
// https://vn.goodwe.com/Api/downloadFile?id=3357&mid=60&type=1
// The window is the full-load range of https://community.goodwe.com/static/images/2023-10-0790362.pdf
const gw50 = {
  phases: 3, acMaxA: 80, dcMaxV: 1100, trackers: [{ minV: 510, maxV: 860, maxInputA: 30, maxShortCircuitA: 37.5 }],
};
// https://files.sma.de/downloads/SB30-60-DS-en-61.pdf
const sb5 = {
  phases: 1, acMaxA: 22.8, dcMaxV: 600, trackers: [{ minV: 175, maxV: 500, maxInputA: 15, maxShortCircuitA: 20 }],
};
// https://files.sma.de/downloads/STP8-10-3AV-40-DS-en-41.pdf, input B
const stp8 = {
  phases: 3, acMaxA: 12.1, dcMaxV: 1000, trackers: [{ minV: 260, maxV: 800, maxInputA: 12, maxShortCircuitA: 18 }],
};
// https://www.fronius.com/~/downloads/Solar%20Energy/Datasheets/SE_DS_Fronius_Primo_GEN24_GEN24Plus_3_to_10_kW_EN_AUS.pdf
const primo4 = {
  phases: 1, acMaxA: 18.2, dcMaxV: 600, trackers: [{ minV: 65, maxV: 530, maxInputA: 22, maxShortCircuitA: 41.25 }],
};
// https://solar.huawei.com/-/media/Solar/attachment/pdf/eu/datasheet/SUN2000-2_3_3_68_4_4_6_5_6KTL-L1.pdf
const sun5 = {
  phases: 1, acMaxA: 25, dcMaxV: 600, trackers: [{ minV: 90, maxV: 560, maxInputA: 12.5, maxShortCircuitA: 18 }],
};
const cold = { minC: -10, maxC: 70 };
const on = (module, inverter, count, strings = 1) => checkArray(inverter, Array.from({ length: strings }, (_, i) => ({
  id: `s${i}`, module, tracker: 0, parts: [{ count, plane: "roof", shading: "open" }],
})), cold);

test("GoodWe SMT and a 550 W module: the maker publishes 14 to 18 modules", () => {
  // GoodWe SA-B-20230920-002, Table 2: air -25 to 40 °C, cell -18.75 to 71.25 °C, one coefficient of -0.265 %/°C
  // for Voc and Vmpp, Voc cold 55.69 V, Vmpp hot 36.82 V, Vmpp cold 46.82 V, result 14 ≤ N ≤ 18.
  const published = { ...ja550, betaVocPerC: -0.00265, betaVmpPerC: -0.00265 };
  const range = stringRange(published, gw50, 0, { minC: -18.75, maxC: 71.25 });
  assert.deepEqual([range.min, range.max], [14, 18]);
  assert.equal(range.vocColdV.toFixed(2), "55.69");
  assert.equal(range.vmpHotV.toFixed(2), "36.82");
  assert.equal(range.vmpColdV.toFixed(2), "46.82");
});

test("GoodWe SMT and JA JAM72S30-550/MR with the coefficients of JA's own sheet", () => {
  // 49.9 × (1 + 0.00275 × 43.75) = 55.9036 V. 19 × 55.9036 = 1062.2 V, 20 × 55.9036 = 1118.1 V.
  // JA prints no coefficient for Vmpp, so the window is not assessed.
  const range = stringRange(ja550, gw50, 0, { minC: -18.75, maxC: 71.25 });
  assert.deepEqual([range.min, range.max, range.maxByVoltage], [null, null, 19]);
  // Two strings: 26.22 A of 30 A and 2 × 17.5 = 35 A of 37.5 A.
  assert.equal(on(ja550, gw50, 16, 2).trackers[0].pass, true);
  assert.equal(on(ja550, gw50, 16, 3).trackers[0].pass, false);
});

test("hand limits at -10 °C where no maker publishes one", () => {
  const max = (module, inverter) => stringRange(module, inverter, 0, cold).maxByVoltage;
  // 39.53 × 1.0805 = 42.7122 V: 14 give 597.97 V, 15 give 640.7 V, limit 600 V.
  assert.equal(max(longi440, sb5), 14);
  // 39.88 × 1.084 = 43.2299 V: 23 give 994.3 V, 24 give 1037.5 V, limit 1000 V of the inverter and the module.
  assert.equal(max(qcells440, stp8), 23);
  // 41.2 × 1.0875 = 44.805 V: 13 give 582.5 V, 14 give 627.3 V, limit 600 V.
  assert.equal(max(trina400, primo4), 13);
  assert.equal(max(trina400, sun5), 13);
});

test("currents of the same pairs", () => {
  // LONGi on SMA: 13.24 A of 15 A, 1.25 × 14.3 = 17.875 A of 20 A.
  assert.deepEqual([on(longi440, sb5, 10).warnings, on(longi440, sb5, 10).trackers[0].pass], [[], true]);
  // Qcells on input B of the Tripower: 13.2 A of 12 A is clipped, 17.375 A of 18 A is withstood.
  const tripower = on(qcells440, stp8, 15);
  assert.deepEqual([tripower.warnings.length, tripower.trackers[0].pass], [1, true]);
  // Trina, two strings on input 1 of the Primo: 23.4 A of 22 A, 30.7 A of 41.25 A.
  const primo = on(trina400, primo4, 8, 2);
  assert.deepEqual([primo.warnings.length, primo.trackers[0].pass], [1, true]);
  // Trina on Huawei: 11.7 A of 12.5 A, 15.35 A of 18 A.
  assert.deepEqual([on(trina400, sun5, 8).warnings, on(trina400, sun5, 8).trackers[0].pass], [[], true]);
});

test("SMA America's own calculation for a module it does not name", () => {
  // Vmpp, Isc and Impp do not enter this limit. The values here only satisfy the input checks.
  const unnamed = { vmpV: 30, iscA: 10, impA: 9, maxSystemV: 1500, seriesFuseA: 20, ...face };
  // SMA America: 39.4 V, -0.30 %/°C, -10 °C, 600 V. 43.537 V each, 13 modules.
  // https://www.sma-sunny.com/us/calculating-max-pv-voltage-is-not-scary
  const sma = stringRange({ ...unnamed, vocV: 39.4, betaVocPerC: -0.003 }, sb5, 0, cold);
  assert.equal(sma.vocColdV.toFixed(3), "43.537");
  assert.equal(sma.maxByVoltage, 13);
});

test("published short-circuit examples of SMA Australia and Fronius", () => {
  const amps = (iscA, limit, strings) => {
    const module = { ...longi440, iscA, impA: iscA - 0.5 };
    const inverter = { ...sb5, trackers: [{ ...sb5.trackers[0], maxInputA: 100, maxShortCircuitA: limit }] };
    return on(module, inverter, 8, strings).trackers[0].shortCircuit;
  };
  // SMA: 1.25 × 11.32 A = 14.15 A against the 20 A of a Sunny Boy 5.0.
  // https://www.sma-australia.com.au/for-solar-professionals/as-nzs-5033-2021-array-current-calculations-for-sma-inverters
  assert.equal(amps(11.32, 20, 1).value.toFixed(2), "14.15");
  assert.equal(amps(11.32, 20, 1).pass, true);
  // Fronius Primo, 2016: 27 A admits two strings of 10.8 A, 49.5 A three of 13.2 A or four of 9.9 A.
  // https://media.distributordatasolutions.com/fronius/2017q3/3ef8c558232b30adebfe24b9fb01ec828a0d07be.PDF
  for (const [isc, limit, strings] of [[10.8, 27, 2], [13.2, 49.5, 3], [9.9, 49.5, 4]]) {
    assert.ok(Math.abs(amps(isc, limit, strings).value - limit) < 1e-9);
    assert.equal(amps(isc - 0.01, limit, strings).pass, true);
    assert.equal(amps(isc + 0.01, limit, strings).pass, false);
  }
});
