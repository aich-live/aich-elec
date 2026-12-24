"""Compare the cell temperature on the solar page with pvlib's Ross model.

Needs Node.js and pvlib. Neither the library nor its tests import pvlib.
Run from the repository root: python bench/cell-temperature.py
"""

import itertools
import json
import pathlib
import re
import subprocess

import pvlib

page = pathlib.Path("site/solar.md").read_text(encoding="utf8")
line = re.search(r"^const cellC = .*;$", page, re.M).group(0)
grid = list(itertools.product(range(-30, 51, 5), (41, 43, 45, 48), range(0, 1201, 100)))
script = f"{line} console.log(JSON.stringify({json.dumps(grid)}.map(args => cellC(...args))));"
ours = json.loads(subprocess.run(["node", "-e", script], check=True, capture_output=True, text=True).stdout)
theirs = [float(pvlib.temperature.ross(watts, air, noct=noct)) for air, noct, watts in grid]
worst = max(abs(a - b) for a, b in zip(ours, theirs, strict=True))
print(f"pvlib {pvlib.__version__}: {len(grid)} points, largest difference {worst:.3g} K")
if worst > 0.1:
    raise SystemExit("The page and pvlib differ by more than 0.1 K")
