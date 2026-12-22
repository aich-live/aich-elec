// Measure only the library call. Rank the limits affected by the three controls
// by the fraction of each limit used, retaining all failures.
import { checkBoard, iec } from "../dist/index.js";
import { schedule, supply } from "./dwelling.mjs";

function describe(row) {
  const checks = [
    { name: "cable capacity", used: row.inA / row.iz, pass: row.capacity.pass },
    { name: "voltage drop", used: row.vdPercent / row.drop.limit, pass: row.drop.pass },
    { name: "fault loop", used: row.zs / row.fault.limit, pass: row.fault.pass },
  ];
  const failed = checks.filter(check => !check.pass);
  const closest = checks.sort((a, b) => b.used - a.used)[0];
  return {
    pass: row.pass,
    reason: failed.length ? failed.map(check => check.name).join(", ") : closest.name,
    capacity: row.iz.toFixed(1),
    drop: row.vdPercent.toFixed(2),
  };
}

self.onmessage = ({ data }) => {
  const { circuits, rules } = schedule(iec, data.settings);
  const start = performance.now();
  const board = checkBoard(supply, circuits, rules);
  const elapsed = performance.now() - start;
  self.postMessage({
    revision: data.revision, elapsed, demand: board.phaseA.L1.toFixed(1), rows: board.rows.map(describe),
  });
};
