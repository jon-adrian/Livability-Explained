
// Matches the Scrollama approach in DSC 106 Lab 8.
import scrollama from 'https://cdn.jsdelivr.net/npm/scrollama@3.2.0/+esm';

// No datasets or sliders yet. These labels are placeholders for our 3 metrics.
const metrics = [
  { title: 'Climate comfort', color: '#e68a50', description: 'Preview: climate metric selected.' },
  { title: 'Housing affordability', color: '#328aa7', description: 'Preview: housing metric selected.' },
  { title: 'City population', color: '#8265b0', description: '2025 Census population estimate.' },
];

// Simple D3 placeholder: markers are NOT real cities or a geographic map.
// Shared in-memory preference state; map.js listens for the same custom event.
window.livabilityPreferences = window.livabilityPreferences || {housingMax: 3800000, housingEnabled: false};
Object.assign(window.livabilityPreferences, {
  temperatureMin: window.livabilityPreferences.temperatureMin ?? -2,
  temperatureMax: window.livabilityPreferences.temperatureMax ?? 24,
  temperatureEnabled: window.livabilityPreferences.temperatureEnabled ?? false,
  temperatureUnit: window.livabilityPreferences.temperatureUnit ?? 'C'
});
Object.assign(window.livabilityPreferences, {populationMin: window.livabilityPreferences.populationMin ?? 0, populationMax: window.livabilityPreferences.populationMax ?? 100, populationEnabled: window.livabilityPreferences.populationEnabled ?? false});
const preferences = window.livabilityPreferences;
const formatUSD = d3.format('$,.0f');
const svg = d3.select('#demo-viz');
const points = [
  { x: 148, y: 135, label: 'Climate' },
  { x: 340, y: 108, label: 'Housing' },
  { x: 438, y: 250, label: 'Density' },
];

// A light abstract grid visually reserves the space where the map will go.
svg.selectAll('.grid-v')
  .data(d3.range(40, 600, 40))
  .join('line')
  .attr('x1', d => d).attr('x2', d => d)
  .attr('y1', 0).attr('y2', 370)
  .attr('stroke', '#d8e5ed');

svg.selectAll('.grid-h')
  .data(d3.range(40, 370, 40))
  .join('line')
  .attr('x1', 0).attr('x2', 600)
  .attr('y1', d => d).attr('y2', d => d)
  .attr('stroke', '#d8e5ed');

const markers = svg.selectAll('.demo-point')
  .data(points)
  .join('circle')
  .attr('class', 'demo-point')
  .attr('cx', d => d.x)
  .attr('cy', d => d.y)
  .attr('stroke', 'white')
  .attr('stroke-width', 4);

svg.selectAll('.marker-label')
  .data(points)
  .join('text')
  .attr('class', 'marker-label')
  .attr('x', d => d.x)
  .attr('y', d => d.y + 63)
  .attr('text-anchor', 'middle')
  .attr('font-size', 19)
  .attr('font-weight', 650)
  .attr('fill', '#577083')
  .text(d => d.label);

let currentStep = 0;
let housingData = [];
const storySlider = document.querySelector('#housing-max-story');
const storyLabel = document.querySelector('#housing-max-label');
const storyCount = document.querySelector('#housing-story-count');
const histPanel = d3.select('#housing-hist-panel');
const populationPanel = d3.select('#population-hist-panel');
const temperaturePanel = d3.select('#temperature-hist-panel');
let temperatureData = [];
let populationData = [];
const populationDomain = [35012, 8584629]; // Actual range in city_metrics.csv.
const popFromSlider = v => Math.round(Math.exp(Math.log(populationDomain[0]) + (+v / 100) * Math.log(populationDomain[1] / populationDomain[0])));
const popLabel = d3.format(',');
const vizPanel = d3.select('.viz-container');

function updateHousingControls() {
  storySlider.value = preferences.housingMax;
  storyLabel.textContent = preferences.housingEnabled ? formatUSD(preferences.housingMax) : 'All prices';
  if (housingData.length) {
    const count = housingData.filter(v => !preferences.housingEnabled || v <= preferences.housingMax).length;
    storyCount.textContent = `${count.toLocaleString()} of ${housingData.length.toLocaleString()} cities match your budget`;
  }
  drawHousingHistogram();
}

function setHousingPreference(value, enabled = true) {
  preferences.housingMax = Number(value);
  preferences.housingEnabled = Boolean(enabled);
  updateHousingControls();
  window.dispatchEvent(new CustomEvent('livability:filters-changed', {detail: {...preferences}}));
}
window.addEventListener('livability:filters-changed', updateHousingControls);
storySlider.addEventListener('input', event => setHousingPreference(event.target.value));
document.querySelector('#housing-clear-story').addEventListener('click', () => setHousingPreference(3800000, false));

function updatePopulationControls() {
  document.querySelector('#population-min-story').value = preferences.populationMin;
  document.querySelector('#population-max-story').value = preferences.populationMax;
  document.querySelector('#population-min-label').textContent = preferences.populationEnabled && preferences.populationMin > 0 ? popLabel(popFromSlider(preferences.populationMin)) : 'No minimum';
  document.querySelector('#population-max-label').textContent = preferences.populationEnabled && preferences.populationMax < 100 ? popLabel(popFromSlider(preferences.populationMax)) : 'No maximum';
  if (populationData.length) {
    const count = populationData.filter(v => !preferences.populationEnabled || (v >= popFromSlider(preferences.populationMin) && v <= popFromSlider(preferences.populationMax))).length;
    document.querySelector('#population-story-count').textContent = `${count.toLocaleString()} of ${populationData.length.toLocaleString()} cities in this population range`;
  }
  drawPopulationHistogram();
}
function setPopulationRange(field, value) {
  preferences[field] = +value;
  if (preferences.populationMin > preferences.populationMax) {
    if (field === 'populationMin') preferences.populationMax = preferences.populationMin;
    else preferences.populationMin = preferences.populationMax;
  }
  preferences.populationEnabled = true;
  window.dispatchEvent(new CustomEvent('livability:filters-changed', {detail: {...preferences}}));
}
document.querySelector('#population-min-story').addEventListener('input', e => setPopulationRange('populationMin', e.target.value));
document.querySelector('#population-max-story').addEventListener('input', e => setPopulationRange('populationMax', e.target.value));
document.querySelector('#population-clear-story').addEventListener('click', () => {
  Object.assign(preferences, {populationMin:0, populationMax:100, populationEnabled:false});
  window.dispatchEvent(new CustomEvent('livability:filters-changed', {detail:{...preferences}}));
});
window.addEventListener('livability:filters-changed', updatePopulationControls);


// The temperature dataset is projected state-level ANNUAL temperature, not daily weather.
// These controls filter the proxy without presenting it as "comfortable days".
const temperatureStoryMin = document.querySelector('#temperature-min-story');
const temperatureStoryMax = document.querySelector('#temperature-max-story');
const tempToDisplay = c => preferences.temperatureUnit === 'F' ? c * 9 / 5 + 32 : c;
const tempFromDisplay = v => preferences.temperatureUnit === 'F' ? (v - 32) * 5 / 9 : v;
const tempLabel = c => `${tempToDisplay(c).toFixed(1)} °${preferences.temperatureUnit}`;
function configureTemperatureSlider(slider, celsiusValue) {
  slider.min = tempToDisplay(-2).toFixed(1);
  slider.max = tempToDisplay(24).toFixed(1);
  slider.step = preferences.temperatureUnit === 'F' ? '0.9' : '0.5';
  slider.value = tempToDisplay(celsiusValue).toFixed(1);
}
document.querySelector('#temperature-unit-story').addEventListener('change', e => {
  preferences.temperatureUnit = e.target.value;
  window.dispatchEvent(new CustomEvent('livability:filters-changed', {detail: {...preferences}}));
});
function updateTemperatureControls() {
  document.querySelector('#temperature-unit-story').value = preferences.temperatureUnit;
  configureTemperatureSlider(temperatureStoryMin, preferences.temperatureMin);
  configureTemperatureSlider(temperatureStoryMax, preferences.temperatureMax);
  document.querySelector('#temperature-min-label').textContent =
    preferences.temperatureEnabled && preferences.temperatureMin > -2 ? tempLabel(preferences.temperatureMin) : 'No minimum';
  document.querySelector('#temperature-max-label').textContent =
    preferences.temperatureEnabled && preferences.temperatureMax < 24 ? tempLabel(preferences.temperatureMax) : 'No maximum';
  if (temperatureData.length) {
    const matches = temperatureData.filter(v => !preferences.temperatureEnabled ||
      (v >= preferences.temperatureMin && v <= preferences.temperatureMax)).length;
    document.querySelector('#temperature-story-count').textContent =
      `${matches.toLocaleString()} of ${temperatureData.length.toLocaleString()} city rows in this annual-temperature range`;
  }
  drawTemperatureHistogram();
}
function setTemperatureRange(field, value) {
  preferences[field] = Math.round(tempFromDisplay(Number(value)) * 2) / 2;
  if (preferences.temperatureMin > preferences.temperatureMax) {
    if (field === 'temperatureMin') preferences.temperatureMax = preferences.temperatureMin;
    else preferences.temperatureMin = preferences.temperatureMax;
  }
  preferences.temperatureEnabled = true;
  window.dispatchEvent(new CustomEvent('livability:filters-changed', {detail: {...preferences}}));
}
temperatureStoryMin.addEventListener('input', e => setTemperatureRange('temperatureMin', e.target.value));
temperatureStoryMax.addEventListener('input', e => setTemperatureRange('temperatureMax', e.target.value));
document.querySelector('#temperature-clear-story').addEventListener('click', () => {
  Object.assign(preferences, {temperatureMin: -2, temperatureMax: 24, temperatureEnabled: false});
  window.dispatchEvent(new CustomEvent('livability:filters-changed', {detail: {...preferences}}));
});
window.addEventListener('livability:filters-changed', updateTemperatureControls);

// Divide each variable into low, medium, and high by data terciles.
// The colored background is a guide only; actual filter cutoffs remain precise.
function drawTercileBands(chart, values, x, transform, margin, W, H) {
  if (!values.length) return;
  const sorted = values.slice().sort(d3.ascending);
  const q1 = d3.quantileSorted(sorted, 1/3);
  const q2 = d3.quantileSorted(sorted, 2/3);
  const boundaries = [sorted[0], q1, q2, sorted[sorted.length-1]];
  const names = ['LOW', 'MEDIUM', 'HIGH'];
  const colors = ['#e1f2ed', '#fdf1d8', '#f8e5df'];
  const group = chart.append('g').attr('class', 'tercile-bands');
  for (let i = 0; i < 3; i++) {
    const xa = x(transform(boundaries[i])), xb = x(transform(boundaries[i + 1]));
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
    .attr('x1', x(transform(value))).attr('x2', x(transform(value)))
    .attr('y1', margin.top + 17).attr('y2', H - margin.bottom)
    .attr('stroke', '#73879b').attr('stroke-width', 1)
    .attr('stroke-dasharray', '3,5').attr('opacity', 0.65));
}

function drawTemperatureHistogram() {
  if (!temperatureData.length) return;
  const chart = d3.select('#temperature-hist');
  const W = 560, H = 340, margin = {top:30,right:22,bottom:64,left:54};
  chart.attr('viewBox', `0 0 ${W} ${H}`);
  const min = Math.floor(d3.min(temperatureData)), max = Math.ceil(d3.max(temperatureData));
  const x = d3.scaleLinear().domain([min,max]).range([margin.left,W-margin.right]);
  const bins = d3.bin().domain([min,max]).thresholds(d3.range(min,max+1,1))(temperatureData);
  const y = d3.scaleLinear().domain([0, (d3.max(bins,d => d.length)||1)*1.12])
    .range([H-margin.bottom,margin.top]);
  chart.selectAll('*').remove();
  drawTercileBands(chart, temperatureData, x, v => v, margin, W, H);
  chart.append('g').selectAll('rect').data(bins).join('rect')
    .attr('x',d=>x(d.x0)+1).attr('width',d=>Math.max(0,x(d.x1)-x(d.x0)-2))
    .attr('y',d=>y(d.length)).attr('height',d=>y(0)-y(d.length))
    .attr('rx',2)
    .attr('fill',d => !preferences.temperatureEnabled ||
      (d.x0 >= preferences.temperatureMin && d.x1 <= preferences.temperatureMax) ? '#e68a50':'#b7c9d4');
  chart.append('g').attr('transform',`translate(0,${H-margin.bottom})`)
    .call(d3.axisBottom(x).ticks(7).tickFormat(v => `${Math.round(tempToDisplay(v))}°${preferences.temperatureUnit}`));
  chart.append('g').attr('transform',`translate(${margin.left},0)`)
    .call(d3.axisLeft(y).ticks(5).tickFormat(d3.format('d')));
  chart.append('text').attr('x',W/2).attr('y',H-15).attr('text-anchor','middle')
    .attr('fill','#506477').text(`2026 projected annual average temperature (°${preferences.temperatureUnit})`);
  chart.append('text').attr('x',margin.left).attr('y',17)
    .attr('fill','#506477').attr('font-size',13).text('Number of city rows');
  if (preferences.temperatureEnabled) {
    for (const value of [preferences.temperatureMin, preferences.temperatureMax]) {
      const cx=x(Math.max(min,Math.min(max,value)));
      chart.append('line').attr('x1',cx).attr('x2',cx)
        .attr('y1',margin.top).attr('y2',H-margin.bottom)
        .attr('stroke','#c35425').attr('stroke-width',2.5).attr('stroke-dasharray','5,4');
    }
  }
}

function drawPopulationHistogram() {
  if (!populationData.length) return;
  const chart = d3.select('#population-hist');
  const W = 560, H = 340, margin = {top:30,right:22,bottom:64,left:54};
  chart.attr('viewBox', `0 0 ${W} ${H}`);
  const logMin = Math.log10(populationDomain[0]), logMax = Math.log10(populationDomain[1]);
  const x = d3.scaleLinear().domain([logMin,logMax]).range([margin.left,W-margin.right]);
  const bins = d3.bin().domain([logMin,logMax]).thresholds(24)(populationData.map(Math.log10));
  const y = d3.scaleLinear().domain([0,d3.max(bins,d=>d.length)*1.12]).range([H-margin.bottom,margin.top]);
  const lo = popFromSlider(preferences.populationMin), hi = popFromSlider(preferences.populationMax);
  chart.selectAll('*').remove();
  drawTercileBands(chart, populationData, x, Math.log10, margin, W, H);
  chart.append('g').selectAll('rect').data(bins).join('rect')
    .attr('x', d=>x(d.x0)+1).attr('width',d=>Math.max(0,x(d.x1)-x(d.x0)-2))
    .attr('y',d=>y(d.length)).attr('height',d=>y(0)-y(d.length))
    .attr('rx',2)
    .attr('fill',d => (!preferences.populationEnabled || (Math.pow(10,d.x0) >= lo && Math.pow(10,d.x1) <= hi)) ? '#8265b0' : '#b7c9d4');
  chart.append('g').attr('transform',`translate(0,${H-margin.bottom})`)
    .call(d3.axisBottom(x).tickValues([40000,100000,250000,500000,1000000,3000000,8000000].map(Math.log10)).tickFormat(v => d3.format('.2s')(10**v)))
    .selectAll('text').attr('font-size',12);
  chart.append('g').attr('transform',`translate(${margin.left},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(d3.format('d')));
  chart.append('text').attr('x',W/2).attr('y',H-15).attr('text-anchor','middle').attr('fill','#506477').text('2025 city population (logarithmic scale)');
  chart.append('text').attr('x',margin.left).attr('y',17).attr('fill','#506477').attr('font-size',13).text('Number of cities');
  if (preferences.populationEnabled) {
    for (const value of [lo,hi]) {
      const cx=x(Math.log10(value));
      chart.append('line').attr('x1',cx).attr('x2',cx).attr('y1',margin.top).attr('y2',H-margin.bottom).attr('stroke','#d97706').attr('stroke-width',2.5).attr('stroke-dasharray','5,4');
    }
  }
}

function drawHousingHistogram() {
  if (!housingData.length) return;
  const chart = d3.select('#housing-hist');
  const W = 560, H = 340, margin = {top:30,right:22,bottom:64,left:54};
  chart.attr('viewBox', `0 0 ${W} ${H}`);
  const min = d3.min(housingData), max = d3.max(housingData);
  const logMin = Math.log10(min), logMax = Math.log10(max);
  const x = d3.scaleLinear().domain([logMin,logMax]).range([margin.left,W-margin.right]);
  const bins = d3.bin().domain([logMin,logMax]).thresholds(24)(housingData.map(Math.log10));
  const y = d3.scaleLinear().domain([0,d3.max(bins,d=>d.length)*1.12]).range([H-margin.bottom,margin.top]);
  chart.selectAll('*').remove();
  drawTercileBands(chart, housingData, x, Math.log10, margin, W, H);
  chart.append('g').selectAll('rect').data(bins).join('rect')
    .attr('x', d=>x(d.x0)+1).attr('width',d=>Math.max(0,x(d.x1)-x(d.x0)-2))
    .attr('y',d=>y(d.length)).attr('height',d=>y(0)-y(d.length))
    .attr('rx',2).attr('fill',d=> (!preferences.housingEnabled || Math.pow(10,d.x1) <= preferences.housingMax) ? '#328aa7':'#b7c9d4');
  chart.append('g').attr('transform', `translate(0,${H-margin.bottom})`)
    .call(d3.axisBottom(x).tickValues([100000,200000,400000,800000,1600000,3200000].filter(v=>v>=min&&v<=max).map(Math.log10)).tickFormat(v=>'$'+d3.format('.2s')(Math.pow(10,v))))
    .selectAll('text').attr('font-size',12);
  chart.append('g').attr('transform',`translate(${margin.left},0)`).call(d3.axisLeft(y).ticks(5).tickFormat(d3.format('d')));
  chart.append('text').attr('x',W/2).attr('y',H-15).attr('text-anchor','middle').attr('fill','#506477').text('Zillow home value index (logarithmic scale)');
  chart.append('text').attr('x',margin.left).attr('y',17).attr('fill','#506477').attr('font-size',13).text('Number of cities');
  if (preferences.housingEnabled) {
    const cx = x(Math.log10(Math.max(min,Math.min(max,preferences.housingMax))));
    chart.append('line').attr('x1',cx).attr('x2',cx).attr('y1',margin.top).attr('y2',H-margin.bottom).attr('stroke','#d97706').attr('stroke-width',3).attr('stroke-dasharray','5,4');
  }
}

d3.csv('city_metrics.csv', d=> ({housing: +d.housing, population: +d.population, temperature: d.temperature === '' ? NaN : +d.temperature})).then(rows=>{
  housingData = rows.map(d=>d.housing).filter(Number.isFinite).filter(v=>v>0);
  populationData = rows.map(d=>d.population).filter(Number.isFinite).filter(v=>v>0);
  temperatureData = rows.map(d=>d.temperature).filter(Number.isFinite);
  updateHousingControls();
  updatePopulationControls();
  updateTemperatureControls();
}).catch(error=>{
  console.error('Histogram data failed to load',error);
  storyCount.textContent='Could not load housing data. Use a local server.';
});

// There are now two introductory story steps and one tradeoff step.
// The original interactive metrics remain at steps 2 (climate), 3 (housing),
// and 4 (population). This mapping keeps the same dataset and filter logic.
const storyPanels = [
  {title: 'What is livability?', description: 'It starts with what everyday life means to you.', kicker: 'YOUR CITY, YOUR PRIORITIES', bottom: 'There is no single definition of a livable city.'},
  {title: 'Three lenses, one decision', description: 'Explore each factor separately before combining them.', kicker: 'THREE QUESTIONS TO EXPLORE', bottom: 'Climate · Housing values · Population'},
  {title: metrics[0].title, description: 'Projected 2026 state-level annual temperatures. Choose the range you prefer on the left.'},
  {title: metrics[1].title, description: 'Zillow home value distribution. Adjust the budget slider on the left.'},
  {title: metrics[2].title, description: 'City population distribution. Adjust the population range on the left.'},
  {title: 'A matter of tradeoffs', description: 'Your preferences will be combined in the city explorer below.', kicker: 'WHAT WILL YOU PRIORITIZE?', bottom: 'Keep what matters most. Explore what changes when you compromise.'}
];

function updateStep(index) {
  currentStep = index;
  const story = storyPanels[index];
  const showNarrative = index === 0 || index === 1 || index === 5;

  temperaturePanel.style('display', index === 2 ? 'block' : 'none');
  histPanel.style('display', index === 3 ? 'block' : 'none');
  populationPanel.style('display', index === 4 ? 'block' : 'none');
  vizPanel.style('display', 'none');
  d3.select('#narrative-panel').style('display', showNarrative ? 'flex' : 'none');

  d3.selectAll('#story .step').classed('is-active', (d, i) => i === index);
  d3.select('#step-counter').text(`${String(index + 1).padStart(2, '0')} / 06`);
  d3.select('#graphic-title').text(story.title);
  d3.select('#graphic-description').text(story.description);

  if (showNarrative) {
    d3.select('#narrative-kicker').text(story.kicker);
    d3.select('#narrative-bottom').text(story.bottom);
    d3.selectAll('.narrative-pill').classed('is-featured', (d, i) =>
      index === 1 || index === 5 || (index === 0 && i === 0)
    );
  }
}

updateStep(0);

const scroller = scrollama();
scroller
  .setup({
    container: '#scrolly',
    step: '#story .step',
    offset: 0.55,
  })
  .onStepEnter(({ index }) => updateStep(index));

window.addEventListener('resize', () => scroller.resize());
