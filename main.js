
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

d3.csv('city_metrics.csv', d=> ({housing: +d.housing, population: +d.population})).then(rows=>{
  housingData = rows.map(d=>d.housing).filter(Number.isFinite).filter(v=>v>0);
  populationData = rows.map(d=>d.population).filter(Number.isFinite).filter(v=>v>0);
  updateHousingControls();
  updatePopulationControls();
}).catch(error=>{
  console.error('Histogram data failed to load',error);
  storyCount.textContent='Could not load housing data. Use a local server.';
});

function updateStep(index) {
  currentStep = index;
  histPanel.style('display', index === 1 ? 'block':'none');
  populationPanel.style('display', index === 2 ? 'block':'none');
  vizPanel.style('display', index === 0 ? 'block':'none');
  const selected = metrics[index];

  d3.selectAll('#story .step').classed('is-active', (d, i) => i === index);
  d3.select('#step-counter').text(`${String(index + 1).padStart(2, '0')} / 03`);
  d3.select('#graphic-title').text(selected.title);
  d3.select('#graphic-description').text(index === 1 ? 'Zillow home value distribution. Adjust the budget slider on the left.' : index === 2 ? 'City population distribution. Adjust the population range on the left.' : selected.description);

  // This is the part that will update the real map later.
  markers.interrupt().transition().duration(450)
    .attr('r', (d, i) => i === index ? 31 : 18)
    .attr('fill', (d, i) => i === index ? selected.color : '#b7c9d4')
    .attr('opacity', (d, i) => i === index ? 1 : .65);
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
