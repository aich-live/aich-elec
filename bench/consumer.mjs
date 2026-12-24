// Pack the library, install it in a new project and import both entries.
// TypeScript resolves them with "bundler" and "nodenext". Node.js then runs the result.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const project = mkdtempSync(join(tmpdir(), "aich-elec-consumer-"));
const run = (command, args, cwd = project) => execFileSync(command, args, { cwd, encoding: "utf8" });
const [{ filename }] = JSON.parse(run("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", project], root));

writeFileSync(join(project, "package.json"), JSON.stringify({ name: "consumer", private: true, type: "module" }));
writeFileSync(join(project, "main.ts"), `
import { checkCircuit, iec, type Supply } from "aich-elec";
import { checkArray, checkConnection, stringLayouts, stringRange, type PvModule } from "aich-elec/solar";
const module: PvModule = { vocV: 40, vmpV: 33, iscA: 12, impA: 11, betaVocPerC: -0.0025,
  maxSystemV: 1000, seriesFuseA: 20, currentFactor: 1 };
const inverter = { phases: 1 as const, acMaxA: 16, dcMaxV: 600,
  trackers: [{ minV: 90, maxV: 560, maxInputA: 15, maxShortCircuitA: 20 }] };
const min: number | null = stringRange(module, inverter, 0, { minC: 0, maxC: 70 }).min;
const supply: Supply = { system: "TN-S", phases: 1, u0: 230, lineVoltage: 400, ze: 0.2, prospectiveA: 6000 };
// @ts-expect-error A module without its coefficient is refused by the types.
const wrong: PvModule = { vocV: 40 };
console.log(min, supply.u0, iec.source.length > 0, wrong.vocV,
  [checkCircuit, checkArray, checkConnection, stringLayouts].map(f => typeof f).join());
`);
run("npm", ["install", "--no-audit", "--no-fund", "--ignore-scripts", join(project, filename)]);
const tsc = join(root, "node_modules/typescript/bin/tsc");
for (const [module, moduleResolution] of [["esnext", "bundler"], ["nodenext", "nodenext"]]) {
  const compilerOptions = {
    module, moduleResolution, strict: true, target: "es2022", lib: ["es2022", "dom"], types: [], outDir: moduleResolution,
  };
  writeFileSync(join(project, "tsconfig.json"), JSON.stringify({ compilerOptions, files: ["main.ts"] }));
  run(process.execPath, [tsc, "-p", "."]);
  console.log(moduleResolution, run(process.execPath, [join(moduleResolution, "main.js")]).trim());
}
