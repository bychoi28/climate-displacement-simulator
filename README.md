# Climate–Displacement Simulator

An interactive page for exploring how flood and storm hazard exposure relate to weather-related
disaster displacement in 199 countries (2008–2022).

Pick a country, move the flood and storm sliders (in standard deviations from that country's
own normal), and see the expected change in newly displaced people, with a 95 % interval. A replay
chart compares the model with what IDMC actually recorded, and a response curve shows the
relationship across all countries.

Live page (after GitHub Pages is enabled): `https://<account>.github.io/<repo>/`

## What the model is

Two-way fixed-effects regression, fitted jointly on a flood index and a storm index:

    log(1 + displaced)[country, year] = country effect + year effect + bF * F + bS * S + error

* F and S are hazard-exposure indices built from ERA5 (extreme rain, 5-day rain, moisture transport,
  wind, low pressure), weighted by population and z-scored within each country.
* Result (joint fit): +1 SD flood hazard ≈ ×1.96 displacement (95 % 1.73–2.22);
  +1 SD storm hazard ≈ ×1.19 (1.05–1.35). Fitted one index at a time, as in the manuscript, the
  numbers are ×2.02 and ×1.34.
* Intervals come from a 1,000-draw country-level bootstrap; the page applies the draws directly,
  so any slider setting gets an exact percentile range.

This is an association within countries, not a forecast and not a causal estimate. Reported
displacement also depends on how well each country's events were recorded.

## Layout

    docs/                 the static site (GitHub Pages serves this folder)
      index.html, style.css, app.js
      data/sim.json       fitted slopes, bootstrap draws, per-country records (generated)
      vendor/             Chart.js 4.4.1 (MIT), kept local so the page works offline
    scripts/export_data.py  builds docs/data/sim.json from the analysis outputs
    tests/check_page.py     headless-browser check of the page and of the on-screen numbers

## Run locally

    cd docs && python -m http.server 8765      # then open http://localhost:8765

The page fetches `data/sim.json`, so opening `index.html` by double-click does not work.

## Rebuild the data

    python scripts/export_data.py /path/to/analysis   # needs pandas, numpy, pyarrow

The analysis folder must contain `results/improve_table.parquet`, `results/findings_panel.parquet`,
`results/linear_response.json` and `raw/idmc/idmc_disasters_newdisp.csv`.

## Data sources

* IDMC, new displacements associated with disasters (via HDX), weather-related events, 2008–2022.
* ERA5 reanalysis, Copernicus Climate Change Service / ECMWF. Contains modified Copernicus
  Climate Change Service information.

## Citation

B. Choi. *Nonlinear Climate–Migration Dynamics Revealed by Interpretable Machine Learning* (manuscript).

## License

Code: MIT (see `LICENSE`). Data remain under their providers' terms.
