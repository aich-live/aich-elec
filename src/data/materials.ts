// Effective cable resistivity at 20 °C in Ω·mm²/m from Schneider's LV short-circuit table.
// Temperature coefficients per °C from EDL Table 6.14.1b (IACS Cu and AAC). Links in README.
export const materials = {
  Cu: { rho20: 0.01851, alpha: 0.00393 },
  Al: { rho20: 0.02941, alpha: 0.00403 },
};
