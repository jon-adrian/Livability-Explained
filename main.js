// Matches the Scrollama approach in DSC 106 Lab 8.
import scrollama from 'https://cdn.jsdelivr.net/npm/scrollama@3.2.0/+esm';

// Shared preference state lives in livability.js (also used by map.js).
const L = window.Livability;
const { VARS, prefs, stats } = L;
const formatInt = d3.format(',');

const STEP_COUNT = 8;
const METRIC_STEPS = { 4: 'weather', 5: 'housing', 6: 'population' };

/* ---------- Story controls: one cutoff + max/min checkbox per variable ---------- */

function cutoffDescription(k) {
  const p = prefs[k];
  if (!L.hasBound(k)) return 'Not set';
  const value = L.storyValue(k);
  return `${p.dir === 'max' ? 'At most' : 'At least'} ${VARS[k].format(value)}`;
}

function updateStoryControls(k) {
  if (!stats[k]) return;
  const p = prefs[k];
  const rows = L.getRows();
  const value = L.storyValue(k);
  document.querySelector(`#${k}-cutoff-story`).value = L.valueToSlider(k, value);
  document.querySelector(`#${k}-dir-story`).checked = p.dir === 'max';
  document.querySelector(`#${k}-cutoff-label`).textContent = cutoffDescription(k);
  const withValue = rows.filter(r => Number.isFinite(r[k]));
  const countEl = document.querySelector(`#${k}-story-count`);
  if (L.hasBound(k)) {
    const n = withValue.filter(r => L.passes(r, k)).length;
    countEl.innerHTML = `<strong>${formatInt(n)}</strong> of ${formatInt(withValue.length)} cities match. ` +
      `Your choice: <strong>${L.choiceText(k)}</strong>.`;
  } else {
    countEl.textContent = `Drag the line on the chart or move the slider to choose a cutoff. ` +
      `All ${formatInt(withValue.length)} cities are included until you do.`;
  }
  drawHistogram(k);
}

L.ORDER.forEach(k => {
  document.querySelector(`#${k}-cutoff-story`).addEventListener('input', e =>
    L.setCutoff(k, L.sliderToValue(k, +e.target.value)));
  document.querySelector(`#${k}-dir-story`).addEventListener('change', e =>
    L.setDirection(k, e.target.checked ? 'max' : 'min'));
  document.querySelector(`#${k}-clear-story`).addEventListener('click', () => L.clear(k));
});

const idealStory = document.querySelector('#ideal-temp-story');
idealStory.addEventListener('input', e => L.setIdealTemp(e.target.value));
function updateIdealTemp() {
  const t = prefs.idealTemp;
  idealStory.value = t;
  document.querySelector('#ideal-temp-story-label').textContent = `${t} °F`;
  document.querySelector('#ideal-temp-story-help').textContent =
    `A good-weather day has a daily mean between ${t - L.TEMP_WINDOW} °F and ${t + L.TEMP_WINDOW} °F.`;
}

/* ---------- Histograms with a draggable cutoff line ---------- */

const W = 560, H = 340, margin = { top: 30, right: 22, bottom: 64, left: 54 };
const charts = {}; // per variable: current x scale, used by the drag handler

function axisLabel(k) {
  if (k === 'weather') return `Days in 2025 with a daily mean within ±${L.TEMP_WINDOW} °F of ${prefs.idealTemp} °F`;
  if (k === 'housing') return 'Zillow home value index (logarithmic scale)';
  return '2025 city population (logarithmic scale)';
}

// Divide each variable into low, medium, and high by data terciles.
// The colored background is a guide only; actual filter cutoffs remain precise.
function drawTercileBands(chart, k, x) {
  const s = stats[k];
  if (!s.values.length) return;
  const t = v => L.toUnit(k, v);
  const boundaries = [s.domain[0], s.q1, s.q2, s.domain[1]];
  const names = ['LOW', 'MEDIUM', 'HIGH'];
  const colors = ['#e1f2ed', '#fdf1d8', '#f8e5df'];
  const group = chart.append('g').attr('class', 'tercile-bands');
  for (let i = 0; i < 3; i++) {
    const xa = x(t(boundaries[i])), xb = x(t(boundaries[i + 1]));
    if (xb > xa) {
      group.append('rect')
        .attr('x', xa).attr('y', margin.top)
        .attr('width', xb - xa).attr('height', H - margin.top - margin.bottom)
        .attr('fill', colors[i]).attr('opacity', 0.56);
      group.append('text').attr('x', (xa + xb) / 2)
        .attr('y', margin.top + 13).attr('text-anchor', 'middle')
        .attr('font-size', 10).attr('font-weight', 800)
        .attr('fill', '#43566a').text(names[i]);
    }
  }
  boundaries.slice(1, 3).forEach(value => group.append('line')
    .attr('x1', x(t(value))).attr('x2', x(t(value)))
    .attr('y1', margin.top + 17).attr('y2', H - margin.bottom)
    .attr('stroke', '#73879b').attr('stroke-width', 1)
    .attr('stroke-dasharray', '3,5').attr('opacity', 0.65));
}

function drawHistogram(k) {
  const s = stats[k];
  if (!s || !s.values.length) return;
  const chart = d3.select(`#${k}-hist`);
  chart.attr('viewBox', `0 0 ${W} ${H}`);
  const isLog = VARS[k].scale === 'log';
  const [d0, d1] = s.domain.map(v => L.toUnit(k, v));
  const x = d3.scaleLinear().domain([d0, d1]).range([margin.left, W - margin.right]);
  charts[k] = { x };
  const thresholds = k === 'weather' ? d3.range(0, 366, 15) : 24;
  const bins = d3.bin().domain([d0, d1]).thresholds(thresholds)(s.values.map(v => L.toUnit(k, v)));
  const y = d3.scaleLinear().domain([0, (d3.max(bins, d => d.length) || 1) * 1.12])
    .range([H - margin.bottom, margin.top]);

  chart.selectAll('*').remove();
  drawTercileBands(chart, k, x);
  chart.append('g').selectAll('rect').data(bins).join('rect')
    .attr('x', d => x(d.x0) + 1).attr('width', d => Math.max(0, x(d.x1) - x(d.x0) - 2))
    .attr('y', d => y(d.length)).attr('height', d => y(0) - y(d.length))
    .attr('rx', 2)
    .attr('fill', d => L.passesValue(k, L.fromUnit(k, (d.x0 + d.x1) / 2)) ? VARS[k].color : '#b7c9d4');

  const axis = d3.axisBottom(x);
  if (k === 'weather') axis.ticks(8).tickFormat(d3.format('d'));
  else if (k === 'housing') axis.tickValues([100000, 200000, 400000, 800000, 1600000, 3200000]
    .filter(v => v >= s.domain[0] && v <= s.domain[1]).map(Math.log10)).tickFormat(v => '$' + d3.format('.2s')(10 ** v));
  else axis.tickValues([40000, 100000, 250000, 500000, 1000000, 3000000, 8000000]
    .filter(v => v >= s.domain[0] && v <= s.domain[1]).map(Math.log10)).tickFormat(v => d3.format('.2s')(10 ** v));
  chart.append('g').attr('transform', `translate(0,${H - margin.bottom})`).call(axis)
    .selectAll('text').attr('font-size', isLog ? 12 : null);
  chart.append('g').attr('transform', `translate(${margin.left},0)`)
    .call(d3.axisLeft(y).ticks(5).tickFormat(d3.format('d')));
  chart.append('text').attr('x', W / 2).attr('y', H - 15).attr('text-anchor', 'middle')
    .attr('fill', '#506477').text(axisLabel(k));
  chart.append('text').attr('x', 8).attr('y', margin.top - 8).attr('transform', `rotate(-90 8 ${margin.top - 8})`)
    .attr('text-anchor', 'end').attr('dy', '0.7em')
    .attr('fill', '#506477').attr('font-size', 13).text('Number of cities');

  // A second bound set on the final map (min and max both on) is shown as a thin line.
  const p = prefs[k];
  const other = p.dir === 'min' ? 'max' : 'min';
  if (p.considered && p[other + 'On']) {
    const cx = x(Math.max(d0, Math.min(d1, L.toUnit(k, p[other]))));
    chart.append('line').attr('x1', cx).attr('x2', cx).attr('y1', margin.top).attr('y2', H - margin.bottom)
      .attr('stroke', '#c35425').attr('stroke-width', 1.5).attr('stroke-dasharray', '5,4');
  }

  // The draggable cutoff line. Grey and labelled "Drag me" until the user picks a value.
  const active = L.hasBound(k) && p[p.dir + 'On'];
  const cx = x(Math.max(d0, Math.min(d1, L.toUnit(k, L.storyValue(k)))));
  const handle = chart.append('g').attr('class', 'cutoff-handle')
    .attr('transform', `translate(${cx},0)`);
  handle.append('line').attr('y1', 25).attr('y2', H - margin.bottom)
    .attr('stroke', active ? '#c35425' : '#7d8fa1').attr('stroke-width', 3).attr('stroke-dasharray', '6,4');
  const text = active
    ? `${p.dir === 'max' ? '≤' : '≥'} ${k === 'weather' ? Math.round(L.storyValue(k)) + ' days' : d3.format(k === 'housing' ? '$.3s' : '.3s')(L.storyValue(k))}`
    : '⇔ Drag me';
  const labelW = 8 * text.length + 14;
  const lx = Math.max(margin.left - cx, Math.min(W - margin.right - cx - labelW, -labelW / 2));
  handle.append('rect').attr('x', lx).attr('y', 3).attr('width', labelW).attr('height', 22)
    .attr('rx', 11).attr('fill', active ? '#c35425' : '#7d8fa1');
  handle.append('text').attr('x', lx + labelW / 2).attr('y', 18).attr('text-anchor', 'middle')
    .attr('fill', 'white').attr('font-size', 12).attr('font-weight', 700).text(text);
}

// Pointer handlers live on the persistent <svg>, so redrawing its children mid-drag is safe.
L.ORDER.forEach(k => {
  const svg = document.querySelector(`#${k}-hist`);
  let dragging = false;
  const move = event => {
    if (!charts[k]) return;
    const [px] = d3.pointer(event, svg);
    const [r0, r1] = charts[k].x.range();
    const u = charts[k].x.invert(Math.max(r0, Math.min(r1, px)));
    L.setCutoff(k, L.fromUnit(k, u));
  };
  svg.addEventListener('pointerdown', e => { dragging = true; svg.setPointerCapture(e.pointerId); move(e); });
  svg.addEventListener('pointermove', e => { if (dragging) move(e); });
  svg.addEventListener('pointerup', () => { dragging = false; });
  svg.addEventListener('pointercancel', () => { dragging = false; });
});

/* ---------- Scrollytelling ---------- */

const storyPanels = [
  { title: 'What is livability?', description: 'It starts with what everyday life means to you.', kicker: 'YOUR CITY, YOUR PRIORITIES', bottom: 'There is no single definition of a livable city.' },
  { title: 'Defining livability', description: 'How planners and researchers describe a livable place.', kicker: 'HOUSING · TRANSPORTATION · HEALTH · COMMUNITY', bottom: 'Every index chooses its own ingredients.' },
  { title: 'It depends on who you ask', description: 'The same city can feel very different to different people.', kicker: 'DIFFERENT PEOPLE, DIFFERENT NEEDS', bottom: 'What feels ideal to one person can be a dealbreaker for another.' },
  { title: 'Three lenses', description: 'We will explore each factor separately.', kicker: 'THREE QUESTIONS TO EXPLORE', bottom: 'Weather · Home values · Population' },
  { title: 'Good-weather days', description: 'How many days a year match your ideal temperature? Drag the line to set your cutoff.' },
  { title: 'Home values', description: 'Zillow home value distribution. Drag the line to set your cutoff.' },
  { title: 'City population', description: 'City population distribution. Drag the line to set your cutoff.' },
  { title: 'A matter of tradeoffs', description: 'Your choices will be combined in the city explorer below.', kicker: 'YOUR CHOICES SO FAR', bottom: '' }
];

let currentStep = 0;

function choicesSummary() {
  const parts = L.ORDER.map(k => L.choiceText(k)).filter(Boolean);
  return parts.length
    ? `${parts.join(' · ')}. Scroll down to see how many cities match.`
    : 'You haven\'t set any cutoffs yet. Scroll back up to choose some, or set them on the map below.';
}

function updateStep(index) {
  currentStep = index;
  const story = storyPanels[index];
  const metric = METRIC_STEPS[index];
  const showNarrative = !metric;

  L.ORDER.forEach(k => d3.select(`#${k}-hist-panel`).style('display', metric === k ? 'block' : 'none'));
  d3.select('.viz-container').style('display', 'none');
  d3.select('#narrative-panel').style('display', showNarrative ? 'flex' : 'none');

  d3.selectAll('#story .step').classed('is-active', (d, i) => i === index);
  d3.select('#step-counter').text(`${String(index + 1).padStart(2, '0')} / ${String(STEP_COUNT).padStart(2, '0')}`);
  d3.select('#graphic-title').text(story.title);
  d3.select('#graphic-description').text(story.description);

  if (showNarrative) {
    d3.select('#narrative-kicker').text(story.kicker);
    d3.select('#narrative-bottom').text(index === STEP_COUNT - 1 ? choicesSummary() : story.bottom);
    d3.selectAll('.narrative-pill').classed('is-featured', (d, i) =>
      index === 3 || index === STEP_COUNT - 1 || (index === 0 && i === 0));
  }
}

// Closing takeaway: how rare is a city that is both cheap and has lots of good weather?
function updateConclusion() {
  const rows = L.getRows().filter(r => Number.isFinite(r.weather) && Number.isFinite(r.housing));
  if (!rows.length) return;
  const both = rows.filter(r => r.housing < stats.housing.q1 && r.weather >= stats.weather.q2).length;
  const matching = L.getRows().filter(L.passesAll).length;
  const anyFilter = L.ORDER.some(L.hasBound);
  document.querySelector('#conclusion-stat').innerHTML =
    `At your ideal temperature of ${prefs.idealTemp} °F, only <strong>${formatInt(both)}</strong> of ${formatInt(rows.length)} cities ` +
    `(${Math.round(100 * both / rows.length)}%) are in both the most affordable third for home values and the top third for good-weather days, ` +
    `and that's before you've said anything about city size. ` +
    (anyFilter
      ? `Your own choices matched <strong>${formatInt(matching)}</strong> cities.`
      : 'Set a few cutoffs above to see how many cities match yours.');
}

function updateAll() {
  updateIdealTemp();
  L.ORDER.forEach(updateStoryControls);
  updateConclusion();
  if (currentStep === STEP_COUNT - 1) d3.select('#narrative-bottom').text(choicesSummary());
}
window.addEventListener('livability:filters-changed', updateAll);

updateStep(0);
L.ready.then(updateAll).catch(error => {
  console.error('Histogram data failed to load', error);
  L.ORDER.forEach(k => {
    document.querySelector(`#${k}-story-count`).textContent = 'Could not load the data. Use a local server.';
  });
});

const scroller = scrollama();
scroller
  .setup({
    container: '#scrolly',
    step: '#story .step',
    offset: 0.55,
  })
  .onStepEnter(({ index }) => updateStep(index));

window.addEventListener('resize', () => scroller.resize());
