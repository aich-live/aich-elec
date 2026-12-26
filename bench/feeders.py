"""Compare the drop of feeders with pandapower's three-phase power flow (pandapower, BSD-3-Clause).

Run: node bench/feeders.mjs --cases 20 > cases.json && python bench/feeders.py cases.json, with pandapower installed.
The library does not use pandapower. It has no neutral conductor: with a neutral of the same impedance z as a line,
the zero-sequence impedance of the cable is z + 3 z. Its loads have constant power, so each load is adjusted until its
current is the declared one. The second comparison leaves the loads at constant power.
"""
import cmath
import json
import sys

import pandapower as pp
from pandapower.pf.runpp_3ph import runpp_3ph

AXES = [0.0, -120.0, 120.0]


def build(case, u0):
    """One bus for each board, behind a source without impedance worth naming."""
    net = pp.create_empty_network(sn_mva=0.1)
    kv = u0 * 3 ** 0.5 / 1000
    buses = [pp.create_bus(net, vn_kv=kv) for _ in range(len(case["ohms"]) + 1)]
    pp.create_ext_grid(net, buses[0], s_sc_max_mva=1e6, rx_max=0.1, r0x0_max=0.1, x0x_max=1.0)
    for k, z in enumerate(case["ohms"]):
        pp.create_line_from_parameters(net, buses[k], buses[k + 1], length_km=1, r_ohm_per_km=z["r"],
            x_ohm_per_km=z["x"], c_nf_per_km=0, max_i_ka=1, r0_ohm_per_km=4 * z["r"], x0_ohm_per_km=4 * z["x"],
            c0_nf_per_km=0)
        pp.create_asymmetric_load(net, buses[k + 1], type="wye")
    return net


def currents(case):
    """The declared currents at their angle to the nominal voltage."""
    return [[cmath.rect(load["amps"], cmath.pi * AXES[p] / 180 - cmath.acos(load["pf"]).real)
             for p, load in enumerate(row)] for row in case["loads"]]


def voltages(net, u0):
    rows = net.res_bus_3ph.iloc[1:]
    return [[cmath.rect(u0 * row[f"vm_{p}_pu"], cmath.pi * row[f"va_{p}_degree"] / 180) for p in "abc"]
            for _, row in rows.iterrows()]


def solve(net, wanted, volts):
    for k, row in enumerate(wanted):
        for p, name in enumerate("abc"):
            power = volts[k][p] * row[p].conjugate() / 1e6
            net.asymmetric_load.loc[k, f"p_{name}_mw"] = power.real
            net.asymmetric_load.loc[k, f"q_{name}_mvar"] = power.imag
    runpp_3ph(net, tolerance_mva=1e-12, max_iteration=100)


def worst(volts, case, u0):
    return [max(100 * (1 - abs(volts[k][p]) / u0) for p in lines) for k, lines in enumerate(case["lines"])]


def run(case, u0):
    net = build(case, u0)
    wanted = currents(case)
    volts = [[cmath.rect(u0, cmath.pi * angle / 180) for angle in AXES] for _ in wanted]
    solve(net, wanted, volts)
    power = worst(voltages(net, u0), case, u0)
    for _ in range(25):
        volts = voltages(net, u0)
        solve(net, wanted, volts)
    return worst(voltages(net, u0), case, u0), power


def main():
    with open(sys.argv[1], encoding="utf-8") as file:
        data = json.load(file)
    u0 = data["u0"]
    alone = {"ohms": [{"r": 0.05, "x": 1e-9}], "loads": [[{"amps": 40, "pf": 1}] + [{"amps": 0, "pf": 1}] * 2],
             "lines": [[0]]}
    print(f"one line alone, 2 I R = {100 * 2 * 40 * 0.05 / u0:.4f} %: {run(alone, u0)[0][0]:.4f} %")
    differences = {"library - pandapower, declared currents": [], "own nodal solution - pandapower, declared currents": [],
                   "library - pandapower, constant power": [], "own nodal solution - pandapower, constant power": []}
    for case in data["cases"]:
        fixed, power = run(case, u0)
        nodal = [[max(row[p] for p in lines) for row, lines in zip(case[key], case["lines"])] for key in ("nominal", "power")]
        for list_, pairs in zip(differences.values(), ((case["library"], fixed), (nodal[0], fixed),
                                                       (case["library"], power), (nodal[1], power))):
            list_.extend(a - b for a, b in zip(*pairs))
    for name, values in differences.items():
        print(f"{name}: {min(values):+.5f} to {max(values):+.5f} points at {len(values)} boards of {len(data['cases'])} feeders")


main()
