// A second calculation of the drop: nodal analysis of the four conductors with complex numbers.
// Written for the tests and independent of the library. Every board has four nodes, L1, L2, L3 and N.
// `pf` can refer to three things, and the answer depends on it:
//   "nominal"  the current keeps its amperes and its angle to the nominal voltage of the line. The library uses this.
//   "own"      the current keeps its amperes and its angle to the voltage at its own board.
//   "power"    the load keeps the watts and vars it has at nominal voltage, so its current rises as the voltage falls.
export const axes = [0, -2 * Math.PI / 3, 2 * Math.PI / 3];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const subtract = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const multiply = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
export const size = a => Math.hypot(a[0], a[1]);
export const polar = (length, angle) => [length * Math.cos(angle), length * Math.sin(angle)];
const angleOf = a => Math.atan2(a[1], a[0]);

function divide(a, b) {
  const square = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / square, (a[1] * b[0] - a[0] * b[1]) / square];
}

/** Gauss elimination with row exchange. Changes its arguments. */
function solve(matrix, right) {
  const n = right.length;
  for (let i = 0; i < n; i++) {
    let best = i;
    for (let j = i + 1; j < n; j++) if (size(matrix[j][i]) > size(matrix[best][i])) best = j;
    [matrix[i], matrix[best]] = [matrix[best], matrix[i]];
    [right[i], right[best]] = [right[best], right[i]];
    for (let j = i + 1; j < n; j++) {
      const factor = divide(matrix[j][i], matrix[i][i]);
      for (let k = i; k < n; k++) matrix[j][k] = subtract(matrix[j][k], multiply(factor, matrix[i][k]));
      right[j] = subtract(right[j], multiply(factor, right[i]));
    }
  }
  const result = Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let sum = right[i];
    for (let k = i + 1; k < n; k++) sum = subtract(sum, multiply(matrix[i][k], result[k]));
    result[i] = divide(sum, matrix[i][i]);
  }
  return result;
}

/** Node voltages for given load currents. `cables` are { r, x } in Ω for each conductor, one behind the other. */
function nodes(cables, currents, u0) {
  const n = 4 * cables.length;
  const matrix = Array.from({ length: n }, () => Array.from({ length: n }, () => [0, 0]));
  const right = Array.from({ length: n }, () => [0, 0]);
  const source = [...axes.map(angle => polar(u0, angle)), [0, 0]];
  cables.forEach(({ r, x }, board) => {
    const y = divide([1, 0], [r, x]);
    for (let wire = 0; wire < 4; wire++) {
      const to = 4 * board + wire;
      matrix[to][to] = add(matrix[to][to], y);
      if (!board) {
        right[to] = add(right[to], multiply(y, source[wire]));
        continue;
      }
      const from = to - 4;
      matrix[from][from] = add(matrix[from][from], y);
      matrix[from][to] = subtract(matrix[from][to], y);
      matrix[to][from] = subtract(matrix[to][from], y);
    }
  });
  currents.forEach((row, board) => row.forEach((current, line) => {
    right[4 * board + line] = subtract(right[4 * board + line], current);
    right[4 * board + 3] = add(right[4 * board + 3], current);
  }));
  const volts = solve(matrix, right);
  return cables.map((_, board) => axes.map((_, line) => subtract(volts[4 * board + line], volts[4 * board + 3])));
}

/** Drop from the source to every board on each line, in percent of the nominal voltage. */
export function nodalDrop(cables, loads, u0, meaning = "nominal") {
  let volts = cables.map(() => axes.map(angle => polar(u0, angle)));
  for (let round = 0; round < (meaning === "nominal" ? 1 : 60); round++) {
    const currents = loads.map((row, board) => row.map(({ amps, pf }, line) => {
      const there = volts[board][line];
      const scale = meaning === "power" ? u0 / size(there) : 1;
      return polar(amps * scale, angleOf(there) - Math.acos(pf));
    }));
    volts = nodes(cables, currents, u0);
  }
  return volts.map(row => row.map(line => 100 * (1 - size(line) / u0)));
}
