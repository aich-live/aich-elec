// Run node bench/site.mjs after npm run build.
// Keep input construction and agreement checks outside the timed board calls.
import { arch, cpus, platform } from "node:os";
import { performance } from "node:perf_hooks";
import { checkBoard, checkCircuit, iec } from "../dist/index.js";
import { schedule, supply } from "../site/dwelling.mjs";

const { circuits, rules } = schedule(iec);

function workedExamples() {
  // Mirror the Schneider Electrical Installation Guide cases in test/check.test.js.
  const source = { ...supply, phases: 3 };
  const cable = {
    ...circuits[0].cable, cpcMm2: 1.5, lengthM: 20,
  };
  const device = { ...circuits[0].device, inA: 16, breakingA: 6000 };
  const circuit = { id: "a", cable, device, loads: [{ phase: "L1", watts: 2300, pf: 1 }] };
  const options = { ...rules, demand: { a: 1 } };

  function volts(load, mm2, mvPerAmpM) {
    const wire = { ...cable, mm2, lengthM: 50, drop: { mvPerAmpM } };
    return checkCircuit(source, { ...circuit, loads: [load], cable: wire }, options).drop.volts;
  }

  const motor = volts({ phase: "ABC", amps: 100, pf: 0.8 }, 35, 1);
  const feeder = volts({ phase: "ABC", amps: 150 }, 70, 0.59);
  const tt = checkCircuit({ ...source, system: "TT", ra: 20 }, {
    ...circuit, rcd: { deltaA: 0.3, type: "A" },
  }, options);
  const withstand = checkCircuit(source, {
    ...circuit, cable: { ...cable, insulation: "XLPE", mm2: 4, cpcMm2: 4 },
    device: { ...device, letThroughA2s: 100000 },
  }, options);
  return {
    "G31 motor including upstream drop": motor + 10 === 15,
    "G32 feeder rounded to tenths": feeder.toFixed(1) === "4.4",
    "F11 touch voltage": tt.fault.volts === 6,
    "G53 thermal withstand": withstand.thermal.pass,
  };
}

function throughput(duration) {
  const start = performance.now();
  let count = 0;
  let end;
  do {
    const board = checkBoard(supply, circuits, rules);
    if (board.rows.length !== 12) throw new Error("Expected the full dwelling schedule");
    count += 1;
    end = performance.now();
  } while (end - start < duration);
  return count * 1000 / (end - start);
}

const checks = workedExamples();
const matches = Object.values(checks).filter(Boolean).length;
throughput(2000);
const rates = Array.from({ length: 11 }, () => throughput(5000)).sort((a, b) => a - b);
console.log("| Measurement | Value |");
console.log("| --- | --- |");
console.log(`| MACHINE | ${cpus()[0].model.trim()} · ${platform()} ${arch()} |`);
console.log(`| RUNTIME | Node.js ${process.version} |`);
console.log(`| BOARDS_PER_S | ${Math.round(rates[5])} |`);
console.log(`| MATCHES | ${matches} |`);
console.log("\nMedian of 11 five-second samples after a two-second warm-up.\n");
for (const [name, match] of Object.entries(checks)) {
  console.log(`- ${name} — ${match ? "agree" : "disagree"}`);
  if (!match) process.exitCode = 1;
}
