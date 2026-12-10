/* Climate–Displacement Simulator.
 * The browser does no statistics: data/sim.json (made by scripts/export_data.py) holds the fitted
 * slopes, 1,000 bootstrap draws of them, and each country's 2008–2022 record. This file only
 * applies  expected = exp(ybar + bF*f + bS*s) - 1  and draws the result.
 */
'use strict';

const $ = (id) => document.getElementById(id);
let D = null;               // loaded data
let replayChart = null;     // Chart.js instances
let curveChart = null;

/* ---------- formatting helpers ---------- */
const fmtN = (v) => {       // people, compact but exact enough
  if (v < 10) return v.toFixed(v < 1 ? 1 : 0);
  if (v < 1000) return String(Math.round(v));
  if (v < 1e6) return (v / 1e3).toFixed(v < 1e4 ? 1 : 0) + 'k';
  return (v / 1e6).toFixed(v < 1e7 ? 2 : 1) + 'M';
};
const fmtX = (m) => '×' + (m < 10 ? m.toFixed(2) : m.toFixed(1));
const sgn = (v) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1);

/* ---------- model ---------- */
/** Log-multiplier for slider setting (f, s) under one draw of the slopes. */
const logMult = (b, f, s) => b[0] * f + b[1] * s;

/** Point estimate and 95 % interval of the multiplier, from the bootstrap draws. */
function multiplier(f, s) {
  const point = Math.exp(logMult(D.beta, f, s));
  const draws = D.boot.map((b) => Math.exp(logMult(b, f, s))).sort((a, b) => a - b);
  const q = (p) => draws[Math.min(draws.length - 1, Math.floor(p * draws.length))];
  return { point, lo: q(0.025), hi: q(0.975) };
}

/** Expected displaced persons for a country: exp(ybar + shift) - 1, on the log(1+x) scale. */
const persons = (c, logShift) => Math.max(0, Math.exp(c.ybar + logShift) - 1);

const country = () => D.countries.find((c) => c.iso3 === $('country').value);

/* ---------- rendering ---------- */
function updateResult() {
  const c = country();
  const f = +$('f').value, s = +$('s').value;
  $('f-val').textContent = sgn(f);
  $('s-val').textContent = sgn(s);

  const m = multiplier(f, s);
  // interval for persons: apply each bootstrap draw's multiplier to the country's baseline
  const base = persons(c, 0);
  const scen = persons(c, Math.log(m.point));
  const scenLo = persons(c, Math.log(m.lo));
  const scenHi = persons(c, Math.log(m.hi));

  $('base').textContent = fmtN(base);
  $('scen').textContent = fmtN(scen);
  $('scen-range').textContent = `95 % range ${fmtN(scenLo)} – ${fmtN(scenHi)}`;
  $('mult').textContent = fmtX(m.point);
  $('mult-range').textContent = `95 % range ${fmtX(m.lo)} – ${fmtX(m.hi)}`;

  const dir = m.point >= 1 ? 'more' : 'fewer';
  $('reading').textContent =
    `In ${c.name}, a year with flood hazard ${sgn(f)} SD and storm hazard ${sgn(s)} SD ` +
    `goes with about ${fmtX(m.point)} the displacement of a typical year (${dir}). ` +
    (c.zero_years > 5 ? `Note: ${c.zero_years} of 15 years have no recorded displacement here, so the baseline is very small and uncertain.` : '');

  drawCurve(s);
}

/** Observed vs. model line for the selected country (log axis, persons). */
function drawReplay() {
  const c = country();
  const fit = c.F.map((fv, i) => persons(c, D.beta[0] * fv + D.beta[1] * c.S[i]));
  const obs = c.disp;
  $('replay-note').textContent = c.r === null
    ? 'No displacement was recorded in any year, so there is nothing to compare.'
    : `Within-country correlation between model and reported (log scale): r = ${c.r.toFixed(2)}.`;

  const data = {
    labels: D.years,
    datasets: [
      { label: 'Reported (IDMC, weather-related)', data: obs.map((v) => v + 1), borderColor: '#000', backgroundColor: '#000', pointRadius: 3, tension: 0 },
      { label: 'Model from hazard', data: fit.map((v) => v + 1), borderColor: cssVar('--accent'), backgroundColor: cssVar('--accent'), pointRadius: 3, borderDash: [5, 4], tension: 0 },
    ],
  };
  const opts = chartOpts('Year');
  opts.scales.y = {
    // values are plotted as 1 + persons so that zero years still show on a log axis
    type: 'logarithmic', min: 1, grid: { color: cssVar('--line') }, ticks: { color: cssVar('--muted'), callback: (v) => {
      if (![1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e7].includes(v)) return '';
      return v === 1 ? '0' : fmtN(v);
    } }, title: { display: true, text: 'People newly displaced (log scale)', color: cssVar('--muted') },
  };
  if (replayChart) replayChart.destroy();
  replayChart = new Chart($('c-replay'), { type: 'line', data, options: opts });
}

/** Multiplier vs. flood SD with the 95 % band, storm fixed at s. */
function drawCurve(s) {
  const xs = [];
  for (let x = -2; x <= 3.0001; x += 0.25) xs.push(+x.toFixed(2));
  const pts = xs.map((x) => multiplier(x, s));
  const f = +$('f').value;
  const here = multiplier(f, s);
  const data = {
    labels: xs,
    datasets: [
      { label: 'upper', data: pts.map((p) => p.hi), borderWidth: 0, pointRadius: 0, backgroundColor: 'rgba(213,94,0,.18)', fill: '+1' },
      { label: 'lower', data: pts.map((p) => p.lo), borderWidth: 0, pointRadius: 0, fill: false },
      { label: 'Estimate', data: pts.map((p) => p.point), borderColor: cssVar('--accent'), pointRadius: 0, borderWidth: 2.5, fill: false },
      { label: 'Your setting', data: xs.map((x) => (Math.abs(x - f) < 0.13 ? here.point : null)), borderColor: '#000', backgroundColor: '#000', pointRadius: 6, showLine: false },
    ],
  };
  const opts = chartOpts('Flood hazard (SD from country normal)');
  opts.scales.x.ticks.autoSkip = false;
  opts.scales.x.ticks.callback = function (_, i) { const l = +this.getLabelForValue(i); return Number.isInteger(l) ? l : ''; };   // integer SD labels only
  opts.scales.y = { type: 'logarithmic', grid: { color: cssVar('--line') }, ticks: { color: cssVar('--muted'), callback: (v) => [0.25, 0.5, 1, 2, 4, 8, 16].includes(v) ? '×' + v : '' }, title: { display: true, text: 'Displacement vs. typical year', color: cssVar('--muted') } };
  opts.plugins.legend = { display: false };
  if (curveChart) curveChart.destroy();
  curveChart = new Chart($('c-curve'), { type: 'line', data, options: opts });
}

function chartOpts(xTitle) {
  return {
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { labels: { color: cssVar('--ink'), boxWidth: 14 } } },
    scales: {
      x: { grid: { display: false }, ticks: { color: cssVar('--muted'), maxTicksLimit: 8 }, title: { display: true, text: xTitle, color: cssVar('--muted') } },
    },
  };
}
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/* ---------- controls ---------- */
function fillReplay() {
  const c = country();
  const sel = $('replay');
  sel.innerHTML = '<option value="">–</option>' +
    D.years.map((y, i) => `<option value="${i}">${y} (${fmtN(c.disp[i])} displaced)</option>`).join('');
}

function onCountry() {
  fillReplay();
  drawReplay();
  updateResult();
}

function init() {
  const sel = $('country');
  [...D.countries].sort((a, b) => a.name.localeCompare(b.name)).forEach((c) => {
    const o = document.createElement('option');
    o.value = c.iso3; o.textContent = c.name;
    sel.appendChild(o);
  });
  sel.value = 'PAK';        // Pakistan: the 2010 floods are the clearest case

  // headline numbers in the "how to read" box
  const e = (b) => Math.exp(b).toFixed(2);
  const ci = (k) => {
    const v = D.boot.map((b) => Math.exp(b[k])).sort((a, b) => a - b);
    return `${v[Math.floor(0.025 * v.length)].toFixed(2)}–${v[Math.floor(0.975 * v.length)].toFixed(2)}`;
  };
  $('about-nums').textContent =
    `One SD more flood hazard goes with ×${e(D.beta[0])} displacement (95 % ${ci(0)}); one SD more storm hazard with ×${e(D.beta[1])} (${ci(1)}).`;
  $('s-f').textContent = D.single.F.mult_1sd.toFixed(2);
  $('s-s').textContent = D.single.S.mult_1sd.toFixed(2);

  sel.addEventListener('change', onCountry);
  ['f', 's'].forEach((id) => $(id).addEventListener('input', updateResult));
  document.querySelectorAll('.presets button').forEach((b) => b.addEventListener('click', () => {
    $('f').value = b.dataset.f; $('s').value = b.dataset.s; updateResult();
  }));
  $('replay').addEventListener('change', (ev) => {   // set sliders to a real year's hazard values
    if (ev.target.value === '') return;
    const c = country(), i = +ev.target.value;
    $('f').value = Math.max(-2, Math.min(3, c.F[i]));
    $('s').value = Math.max(-2, Math.min(3, c.S[i]));
    updateResult();
  });
  onCountry();
}

fetch('data/sim.json')
  .then((r) => r.json())
  .then((d) => { D = d; init(); })
  .catch((e) => { document.querySelector('main').insertAdjacentHTML('afterbegin', `<p class="card">Could not load data: ${e}. If you opened this file directly, serve it with <code>python -m http.server</code>.</p>`); });
