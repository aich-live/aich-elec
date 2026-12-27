// Largest DC resistance of a conductor at 20 °C in Ω/km by nominal area in mm²: IEC 60228 class 1 (solid) and class 2
// (stranded), plain copper and aluminium. Copied from cable makers' tables that agree with each other. Links in README.
// Temperature coefficients per °C from EDL Table 6.14.1b (IACS Cu and AAC).
// A Map finds a fractional area without turning it into a string.
const copper = new Map([
  [0.5, 36.0], [0.75, 24.5], [1, 18.1], [1.5, 12.1], [2.5, 7.41], // LAPP T11, Bayka
  [4, 4.61], [6, 3.08], [10, 1.83], [16, 1.15], [25, 0.727], [35, 0.524], // LAPP T11, Bayka
  [50, 0.387], [70, 0.268], [95, 0.193], [120, 0.153], [150, 0.124], // LAPP T11, Bayka
  [185, 0.0991], [240, 0.0754], [300, 0.0601], // LAPP T11, Bayka
]);
const aluminium = new Map([
  [10, 3.08], [16, 1.91], // Bayka, Faber NAYY
  [25, 1.2], [35, 0.868], [50, 0.641], [70, 0.443], [95, 0.32], // Bayka, Faber NAYY, HES NA2XCY
  [120, 0.253], [150, 0.206], [185, 0.164], [240, 0.125], // Bayka, Faber NAYY, HES NA2XCY
  [300, 0.1], // Bayka, Faber NAYY
]);
/** `product` is the greatest resistance times area of the table, in Ω·mm²/km. Both are that of 50 mm². */
const materials = {
  Cu: { table: copper, product: 19.35, alpha: 0.00393 },
  Al: { table: aluminium, product: 32.05, alpha: 0.00403 },
};

/** Largest resistance in Ω/km at a temperature. An area that the makers do not list takes the greatest product. */
export function ohmKm(material: keyof typeof materials, mm2: number, celsius: number,
  stated?: number): number {
  const { table, product, alpha } = materials[material];
  return (stated ?? table.get(mm2) ?? product / mm2) * (1 + alpha * (celsius - 20));
}
