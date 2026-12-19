// IEC 60364-4-43:2008 Table 43A, Schneider Electrical Installation Guide G52.
// IEC 60898-1:2015 Table 7, ABB MCB technical details (links in README).
export const thermal = {
  Cu: { PVC: 115, XLPE: 143 },
  Al: { PVC: 76, XLPE: 94 },
};
export const magnetic = { B: 5, C: 10, D: 20 };
export const conventional = 1.45;
export const magneticSeconds = 0.1;

// IEC 60364-4-41:2005+A1:2017 411.5.3, Schneider Guide F12.
export const touchLimit = 50;
