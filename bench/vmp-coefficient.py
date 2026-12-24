"""Compare gamma(Pmax) - alpha(Isc) with the Vmpp coefficient of pvlib's module lists (pvlib, BSD-3-Clause).

Run: python bench/vmp-coefficient.py, with pvlib installed. The library does not use pvlib or its lists.
The CEC parameters were fitted to each sheet's own coefficients, so that part tests the shape of the
curve and the step from Imp to Isc. The Sandia list holds measured coefficients.
"""
import numpy as np
import pvlib
from pvlib import pvsystem

COLD, HOT = -18.75, 71.25
cec = pvsystem.retrieve_sam("CECMod").T
sandia = pvsystem.retrieve_sam("SandiaMod").T


def column(table, name):
    return table[name].astype(float).to_numpy()


def operating_point(table, cell_c):
    names = ("alpha_sc", "a_ref", "I_L_ref", "I_o_ref", "R_sh_ref", "R_s", "Adjust")
    values = pvsystem.calcparams_cec(1000.0, cell_c, *(column(table, n) for n in names))
    point = pvsystem.singlediode(*values)
    return np.asarray(point["v_mp"], float), np.asarray(point["i_mp"], float), np.asarray(point["i_sc"], float)


def line(name, values):
    print(f"  {name}: " + " ".join(f"{label} {v:+.3f}" for label, v in (
        ("median", np.median(values)), ("smallest", values.min()), ("largest", values.max()))))


def compare_cec(name, table):
    alpha = column(table, "alpha_sc") / column(table, "I_sc_ref")
    substitute = column(table, "gamma_r") / 100 - alpha
    v25, i25, s25 = operating_point(table, 25.0)
    low, high = operating_point(table, 20.0), operating_point(table, 30.0)
    slope = [(high[k] - low[k]) / 10 / ref for k, ref in enumerate((v25, i25, s25))]
    hot = 1 + substitute * (HOT - 25) - operating_point(table, HOT)[0] / v25
    cold = 1 + substitute * (COLD - 25) - operating_point(table, COLD)[0] / v25
    voc = column(table, "beta_oc") / column(table, "V_oc_ref")
    print(f"CEC, {name}: {len(table)} modules")
    print(f"  Imp rises no faster than Isc: {np.mean(slope[1] <= slope[2]):.4f}")
    print(f"  not above the modelled coefficient at 25 C: {np.mean(substitute <= slope[0]):.4f}")
    line("substitute - modelled coefficient, %/C", 100 * (substitute - slope[0]))
    print(f"  safe at {HOT} C: {np.mean(hot <= 0):.4f}, safe at {COLD} C: {np.mean(cold >= 0):.4f}")
    line(f"substitute - model at {HOT} C, % of Vmpp at 25 C", 100 * hot)
    line(f"substitute - model at {COLD} C, % of Vmpp at 25 C", 100 * cold)
    line(f"Voc coefficient - model at {HOT} C, % of Vmpp at 25 C",
         100 * (1 + voc * (HOT - 25) - operating_point(table, HOT)[0] / v25))


def compare_sandia(name, table):
    # Pmp = Vmp x Imp gives gamma = beta(Vmp) + alpha(Imp), so the difference is alpha(Imp) - alpha(Isc).
    difference = 100 * (column(table, "Aimp") - column(table, "Aisc"))
    print(f"Sandia, {name}: {len(table)} modules, safe {np.mean(difference <= 0):.4f}")
    line("substitute - measured coefficient, %/C", difference)


print("pvlib", pvlib.__version__)
silicon = cec["Technology"].isin(["Mono-c-Si", "Multi-c-Si"])
compare_cec("crystalline silicon", cec[silicon])
compare_cec("other", cec[~silicon])
measured = sandia[np.isfinite(column(sandia, "Aimp")) & np.isfinite(column(sandia, "Aisc"))]
crystalline = measured["Material"].isin(["c-Si", "mc-Si"])
compare_sandia("crystalline silicon", measured[crystalline])
compare_sandia("other", measured[~crystalline])
