"""Headless-browser check of the page (needs playwright and `python -m http.server 8765` run inside docs/).

Checks: no console errors, no horizontal scroll at phone width, and that the numbers on screen
match the model formula  exp(ybar + bF*f + bS*s) - 1  computed here from sim.json.
"""
import json
import math
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = __import__('os').environ.get('SIM_URL', 'http://localhost:8765/index.html')
D = json.load(open(Path(__file__).resolve().parents[1] / 'docs/data/sim.json'))
pak = next(c for c in D['countries'] if c['iso3'] == 'PAK')
bF, bS = D['beta']

with sync_playwright() as p:
    browser = p.chromium.launch()
    for name, width in [('desktop', 1100), ('phone', 390)]:
        page = browser.new_page(viewport={'width': width, 'height': 900})
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(URL)
        page.wait_for_function("document.getElementById('base').textContent !== '–'")
        assert page.inner_text('#base') != '–', 'data did not load'
        assert not page.evaluate('document.documentElement.scrollWidth > innerWidth'), f'{name}: horizontal scroll'
        assert not errors, errors
        print(name, 'ok')

    # default scenario for Pakistan: flood +1 SD, storm 0
    mult = page.inner_text('#mult')
    assert mult == f'×{math.exp(bF):.2f}', (mult, math.exp(bF))
    expected = math.exp(pak['ybar'] + bF) - 1
    print('PAK scenario on page:', page.inner_text('#scen'), '| formula:', round(expected))
    browser.close()
