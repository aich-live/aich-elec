// Exercise the public package entry as a browser consumer.
// Keep unused calculators out of the bundle and compare results with native imports.
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import * as native from "aich-elec";

const root = fileURLToPath(new URL("../", import.meta.url));

async function bundled(names, unused) {
  const { outputFiles, metafile } = await build({
    absWorkingDir: root,
    stdin: { contents: `export { ${names} } from "aich-elec"`, resolveDir: root },
    platform: "browser",
    format: "esm",
    bundle: true,
    minify: true,
    metafile: true,
    write: false,
  });
  assert.equal(outputFiles.length, 1);
  const [{ inputs }] = Object.values(metafile.outputs);
  const included = Object.keys(inputs).filter(name => inputs[name].bytesInOutput > 0);
  assert.deepEqual(included.filter(name => unused.test(name.replaceAll("\\", "/"))), []);
  const source = Buffer.from(outputFiles[0].contents).toString("base64");
  return import("data:text/javascript;base64," + source);
}

const wire = { material: "Cu", insulation: "PVC", method: "C", grouping: 1, ambientC: 30, operatingC: 70 };

test("a browser can import IEC ratings without the circuit and feeder calculators", async () => {
  const browser = await bundled("iec", /\/feeder\/|\/limits\.js$|@stdlib\//);
  const cable = { ...wire, mm2: 2.5 };
  assert.deepEqual(browser.iec.factors(cable, false), native.iec.factors(cable, false));
});

test("a browser can calculate circuit limits without feeder code or a math package", async () => {
  const browser = await bundled("iec, circuitLimits", /\/feeder\/|@stdlib\//);
  const limits = ({ circuitLimits, iec }) => circuitLimits(
    { system: "TN-S", phases: 3, u0: 230, lineVoltage: 400 },
    { id: "a", loads: [{ phase: "L1", amps: 10, pf: 1 }], cable: wire },
    { mm2: 2.5, cpcMm2: 2.5, drop: { xOhmKm: 0.08 } },
    { inA: 16, curve: "B" },
    { ratings: iec, maxDropPercent: 5, cmin: 0.95 },
  );
  assert.deepEqual(limits(browser), limits(native));
});
