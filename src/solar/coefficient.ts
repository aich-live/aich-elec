// A substitute for the Vmpp coefficient that most data sheets leave out. Crystalline silicon only.
import { coefficient } from "./limits.js";

/**
 * For modules with crystalline silicon cells only. For thin film the result is often on the unsafe side.
 *
 * Pmp = Vmp × Imp gives β(Vmp) = γ(Pmax) − α(Imp). Sheets print α(Isc), not α(Imp), so this returns γ − α(Isc).
 * The magnitude is too large, and the window check strict, as long as Imp rises no faster than Isc.
 * Both arguments are fractions per °C. Pass the result as `betaVmpPerC`: nothing else in the library calls this.
 */
export function vmpCoefficient(gammaPmaxPerC: number, alphaIscPerC: number): number {
  coefficient(gammaPmaxPerC, "gammaPmaxPerC");
  // Silicon sheets print about 0.02 to 0.07 %/°C. A percentage or a value in mA/°C is far above 0.002.
  if (!Number.isFinite(alphaIscPerC) || alphaIscPerC < 0 || alphaIscPerC > 0.002) {
    throw new RangeError("alphaIscPerC: expected a fraction per °C from 0 to 0.002, such as 0.00045");
  }
  return gammaPmaxPerC - alphaIscPerC;
}
