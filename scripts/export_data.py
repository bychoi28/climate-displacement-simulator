"""Export the country-year panel and the fitted response to one small JSON file for the web page.

Inputs (from the analysis folder climate_migration_leak/results):
  improve_table.parquet  - new displacement (persons) per country and year, 2008-2022
  findings_panel.parquet - standardized flood (F) and storm (S) hazard-exposure indices, income/governance groups

Model (same two-way fixed-effects idea as the manuscript, but fitted jointly on F and S):
  log(1 + displaced)[c, t] = country effect + year effect + b_F * F[c, t] + b_S * S[c, t] + error
F and S are z-scored within each country, so "+1" means one standard deviation above that
country's own 2008-2022 average. Uncertainty comes from a country-level bootstrap; the page
re-uses the bootstrap draws so any slider setting gets an exact percentile interval.

Output: docs/data/sim.json
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('/home/coastallab/mj/climate_migration_leak')
OUT = Path(__file__).resolve().parents[1] / 'docs' / 'data' / 'sim.json'
N_BOOT = 1000          # bootstrap draws shipped to the browser
YEARS = list(range(2008, 2023))
NY = len(YEARS)

# ---- load -------------------------------------------------------------------------------------
tab = pd.read_parquet(SRC / 'results/improve_table.parquet')[['iso3', 'year', 'new_displacement', 'y']]
pan = pd.read_parquet(SRC / 'results/findings_panel.parquet')[['iso3', 'year', 'F', 'S', 'inc', 'gov']]
df = tab.merge(pan, on=['iso3', 'year']).sort_values(['iso3', 'year']).reset_index(drop=True)
countries = sorted(df.iso3.unique())
assert len(df) == len(countries) * NY, 'panel must be balanced'

# country names come from the IDMC event file
nm = pd.read_csv(SRC / 'raw/idmc/idmc_disasters_newdisp.csv', usecols=['iso3', 'country_name'], keep_default_na=False)
names = nm[nm.country_name != ''].drop_duplicates('iso3').set_index('iso3').country_name.to_dict()
names.setdefault('XKX', 'Kosovo')      # blank in the IDMC file

mat = {k: df[k].values.reshape(len(countries), NY) for k in ['y', 'F', 'S', 'new_displacement']}


def demean(a):
    """Two-way within transform: remove country means and year means."""
    return a - a.mean(1, keepdims=True) - a.mean(0, keepdims=True) + a.mean()


def fit(idx):
    """Joint least-squares slopes (b_F, b_S) for a set of countries (rows)."""
    x = np.c_[demean(mat['F'][idx]).ravel(), demean(mat['S'][idx]).ravel()]
    y = demean(mat['y'][idx]).ravel()
    return np.linalg.lstsq(x, y, rcond=None)[0]


# ---- point estimate and bootstrap ----------------------------------------------------------------
beta = fit(np.arange(len(countries)))
rng = np.random.default_rng(7)
boot = np.array([fit(rng.choice(len(countries), len(countries), replace=True)) for _ in range(N_BOOT)])
print('joint beta (F, S):', beta.round(3), '-> x per SD:', np.exp(beta).round(2))
print('95 % CI x per SD  :', np.exp(np.percentile(boot, [2.5, 97.5], axis=0)).round(2).T.tolist())

# single-index numbers reported in the manuscript (read from the analysis output)
single = json.load(open(SRC / 'results/linear_response.json'))

def label(v):
    """JSON has no NaN: turn missing group labels into null."""
    return None if pd.isna(v) else str(v)


# ---- per-country records ---------------------------------------------------------------------------
recs = []
for i, c in enumerate(countries):
    y, F, S, D = mat['y'][i], mat['F'][i], mat['S'][i], mat['new_displacement'][i]
    pred = y.mean() + beta[0] * F + beta[1] * S           # model line (no year effect)
    r = np.corrcoef(pred, y)[0, 1] if np.ptp(y) > 1e-9 else np.nan   # undefined when nothing was recorded
    recs.append({
        'iso3': c,
        'name': names.get(c, c),
        'income': label(df.inc.iloc[i * NY]),               # tertile; None where the group is missing
        'gov': label(df.gov.iloc[i * NY]),
        'ybar': round(float(y.mean()), 4),                  # mean of log(1 + displaced)
        'disp': [int(v) for v in D],                        # observed displaced persons per year
        'F': [round(float(v), 3) for v in F],
        'S': [round(float(v), 3) for v in S],
        'r': None if np.isnan(r) else round(float(r), 3),
        'zero_years': int((D == 0).sum()),
    })

out = {
    'years': YEARS,
    'beta': [round(float(b), 5) for b in beta],
    'boot': [[round(float(a), 4), round(float(b), 4)] for a, b in boot],
    'single': {k: {'mult_1sd': round(v['mult_1sd'], 3),
                   'ci': [round(v['mult_1sd_ci975'][0], 3), round(v['mult_1sd_ci975'][1], 3)]}
               for k, v in single.items()},
    'countries': recs,
}
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(out, separators=(',', ':'), allow_nan=False))
print(f'wrote {OUT} ({OUT.stat().st_size / 1e3:.0f} kB, {len(recs)} countries)')
