
/* Standalone D3 city map. Filter state is shared with the story through livability.js. */
const $ = (s) => document.querySelector(s);
const L = window.Livability;
const formatNumber = d3.format(',');
const formatMoney = d3.format('$,.0f');
const metricInfo = {
  weather: { label: 'Good-weather days', colors: ['#70b8d4', '#d5cb8f', '#e18f65'] },
  housing: { label: 'Home value', colors: ['#7ad8bb', '#8f9ae3', '#f3a4bc'] },
  population: { label: 'Population', colors: ['#73b4c7', '#8ddac0', '#e9bf83'] }
};

const selected = { has: k => L.prefs[k].considered };
const wrapper = $('#map-wrapper');
const svg = d3.select('#map');
const tooltip = d3.select('#tooltip');
const mapRoot = svg.append('g');
const statesLayer = mapRoot.append('g');
const citiesLayer = mapRoot.append('g');

let width = 1100;
let height = 600;
let projection, path, zoom;
let cities = [];
let allData = [];
let coordinatesFrom = '';
let currentTransform = d3.zoomIdentity;
let searchedCity = null;
let plottedCities = [];
let hoveredCity = null;

const passesFilters = city => L.passesAll(city);

function boundLabel(k, bound) {
  const p = L.prefs[k];
  return p[bound + 'On'] ? L.VARS[k].format(p[bound]) : 'Off';
}

function updateFilterControls() {
  if (!allData.length) return;

  const prefs = L.prefs;

  document.querySelectorAll('[name=metric]').forEach(el => {
    el.checked = prefs[el.value].considered;
  });

  $('#ideal-temp-map').value = prefs.idealTemp;
  $('#ideal-temp-map-label').textContent =
    `${prefs.idealTemp} °F (±${L.TEMP_WINDOW} °F)`;

  L.ORDER.forEach(k => {
    const p = prefs[k];

    for (const bound of ['min', 'max']) {
      $(`#${k}-${bound}-on`).checked = p[bound + 'On'];
      const fallback = L.stats[k].domain[bound === 'min' ? 0 : 1];

      $(`#${k}-${bound}-map`).value = L.valueToSlider(
        k,
        Number.isFinite(p[bound]) ? p[bound] : fallback
      );

      $(`#${k}-${bound}-label`).textContent = boundLabel(k, bound);
    }

    document.querySelector(`.map-var-filter[data-var=${k}]`)
      .classList.toggle('is-off', !p.considered);

    const n = allData.filter(d => L.passes(d, k)).length;

    $(`#${k}-match-count`).textContent = p.considered
      ? `${formatNumber(n)} cities meet this ${L.VARS[k].label.toLowerCase()} filter`
      : `Not used in the filter. Check “${metricInfo[k].label}” above to include it.`;
  });

  const matching = allData.filter(passesFilters).length;
  const anyFilter = L.ORDER.some(L.hasBound);

  $('#match-count').innerHTML = anyFilter
    ? `<strong>${formatNumber(matching)}</strong> of ${formatNumber(allData.length)} cities match your filters` +
      ` <span>· ${formatNumber(cities.filter(passesFilters).length)} located on the map</span>`
    : `<strong>All ${formatNumber(allData.length)}</strong> cities shown <span>· no filters applied yet</span>`;

  const choices = L.ORDER.map(L.choiceText).filter(Boolean);

  $('#match-choices').textContent = choices.length
    ? `Your choices: ${choices.join(' · ')}`
    : '';

  citiesLayer.selectAll('.city')
    .attr('opacity', d => passesFilters(d) ? 0.88 : 0.10)
    .style('pointer-events', d => passesFilters(d) ? 'auto' : 'none');

  clearCityHover();
  updateSearchResult();
}

$('#ideal-temp-map').addEventListener('input', e => {
  L.setIdealTemp(e.target.value);
});

L.ORDER.forEach(k => {
  for (const bound of ['min', 'max']) {
    $(`#${k}-${bound}-on`).addEventListener('change', e => {
      L.setBoundEnabled(k, bound, e.target.checked);
    });

    $(`#${k}-${bound}-map`).addEventListener('input', e => {
      L.setBound(k, bound, L.sliderToValue(k, +e.target.value));
    });
  }
});

window.addEventListener('livability:filters-changed', () => {
  updateFilterControls();
  updateDots();
});

function applyPreset(preset) {
  if (!allData.length) {
    $('#preset-status').textContent = 'The city data is still loading.';
    return;
  }

  L.clearAll();
  const { prefs, stats, VARS } = L;

  let message = 'All filters cleared. You can choose your own preferences.';

  if (preset === 'low-housing') {
    Object.assign(prefs.housing, {
      considered: true,
      dir: 'max',
      maxOn: true,
      max: VARS.housing.round(stats.housing.q1)
    });

    message = `Example: maximum Zillow home value ${formatMoney(prefs.housing.max)} (the lowest third of cities).`;

  } else if (preset === 'large-population') {
    Object.assign(prefs.population, {
      considered: true,
      dir: 'min',
      minOn: true,
      min: VARS.population.round(stats.population.q2)
    });

    message = `Example: population at least ${formatNumber(prefs.population.min)} (the largest third of cities).`;

  } else if (preset === 'more-weather') {
    Object.assign(prefs.weather, {
      considered: true,
      dir: 'min',
      minOn: true,
      min: Math.round(stats.weather.q2)
    });

    message = `Example: at least ${prefs.weather.min} good-weather days near ${prefs.idealTemp} °F (the top third of cities).`;
  }

  $('#preset-status').textContent =
    message + ' Adjust any slider below to personalize it.';

  L.publish();
}

document.querySelectorAll('[data-preset]').forEach(button => {
  button.addEventListener('click', () => {
    applyPreset(button.dataset.preset);
  });
});

/* ---------- City coordinates ---------- */

const seedCoords = d3.csvParse(`City,State,Latitude,Longitude
New York,New York,40.7128,-74.0060
Los Angeles,California,34.0522,-118.2437
Chicago,Illinois,41.8781,-87.6298
Houston,Texas,29.7604,-95.3698
Phoenix,Arizona,33.4484,-112.0740
Philadelphia,Pennsylvania,39.9526,-75.1652
San Antonio,Texas,29.4241,-98.4936
San Diego,California,32.7157,-117.1611
Dallas,Texas,32.7767,-96.7970
San Jose,California,37.3382,-121.8863
Austin,Texas,30.2672,-97.7431
Jacksonville,Florida,30.3322,-81.6557
Fort Worth,Texas,32.7555,-97.3308
Columbus,Ohio,39.9612,-82.9988
San Francisco,California,37.7749,-122.4194
Charlotte,North Carolina,35.2271,-80.8431
Indianapolis,Indiana,39.7684,-86.1581
Seattle,Washington,47.6062,-122.3321
Denver,Colorado,39.7392,-104.9903
Washington,District of Columbia,38.9072,-77.0369
Boston,Massachusetts,42.3601,-71.0589
El Paso,Texas,31.7619,-106.4850
Nashville,Tennessee,36.1627,-86.7816
Detroit,Michigan,42.3314,-83.0458
Oklahoma City,Oklahoma,35.4676,-97.5164
Portland,Oregon,45.5152,-122.6784
Las Vegas,Nevada,36.1699,-115.1398
Memphis,Tennessee,35.1495,-90.0490
Louisville,Kentucky,38.2527,-85.7585
Baltimore,Maryland,39.2904,-76.6122`);

const key = s => String(s ?? '')
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]/g, '');

const cityKey = (city, state) => `${key(city)}|${key(state)}`;

const valid = v =>
  v !== null &&
  v !== '' &&
  v !== undefined &&
  Number.isFinite(+v);

async function getCoordinates() {
  const sources = [
    'https://gist.githubusercontent.com/cfanpnk/cb7118ad3a7a6ca66f128fc254d2887d/raw/uscities.csv',
    'https://raw.githubusercontent.com/kelvins/US-Cities-Database/main/csv/us_cities.csv'
  ];

  for (const url of sources) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9000);
      let rows;

      try {
        const response = await fetch(url, {
          signal: controller.signal
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        rows = d3.csvParse(await response.text());
      } finally {
        clearTimeout(timeout);
      }

      if (!rows.length) {
        throw new Error('Empty location reference');
      }

      const mapped = rows.map(r => ({
        city: r.city || r.CITY || r.City,
        state: r.state_name || r.STATE_NAME || r.State,
        lat: +(r.lat || r.LATITUDE || r.Latitude),
        lon: +(r.lng || r.LONGITUDE || r.Longitude)
      })).filter(d =>
        d.city &&
        d.state &&
        Number.isFinite(d.lat) &&
        Number.isFinite(d.lon)
      );

      if (mapped.length < 1000) {
        throw new Error('Not enough usable coordinate records');
      }

      coordinatesFrom = 'Online city-coordinate reference';
      return mapped;

    } catch (error) {
      console.warn('Coordinate source unavailable:', url, error);
    }
  }

  coordinatesFrom = 'Offline fallback coordinates (30 major cities)';

  return seedCoords.map(r => ({
    city: r.City,
    state: r.State,
    lat: +r.Latitude,
    lon: +r.Longitude
  }));
}

function combineData(coords) {
  const lookup = new Map(
    coords.filter(d =>
      Number.isFinite(d.lat) &&
      Number.isFinite(d.lon)
    ).map(d => [
      cityKey(d.city, d.state),
      d
    ])
  );

  cities = allData.flatMap(d => {
    const match = lookup.get(cityKey(d.city, d.state));

    if (!match) return [];

    d.lat = match.lat;
    d.lon = match.lon;
    return [d];
  });

  $('#status').textContent =
    `${formatNumber(cities.length)} of ${formatNumber(allData.length)} cities mapped`;

  $('#map-count').textContent =
    `${formatNumber(cities.length)} mapped / ${formatNumber(allData.length)} merged CSV cities · ${coordinatesFrom}`;
}

function extentFor(metric) {
  const values = cities
    .filter(d => valid(d[metric]))
    .map(d => +d[metric]);

  return d3.extent(values.length ? values : [0, 1]);
}

function display(metric, value) {
  if (!valid(value)) return 'Not available';
  if (metric === 'weather') return `${formatNumber(+value)} days`;
  if (metric === 'housing') return formatMoney(+value);
  return formatNumber(+value);
}

function pointSize(d) {
  if (selected.has('population') && valid(d.population)) {
    return d3.scaleSqrt()
      .domain([0, 9000000])
      .range([2.6, 9.2])
      .clamp(true)(+d.population);
  }

  return 3.4;
}

function colorFor(d) {
  const primary = L.ORDER.find(m => selected.has(m));

  if (!primary) return '#96a8ba';
  if (!valid(d[primary])) return '#66798b';

  let [lo, hi] = extentFor(primary);

  if (primary === 'housing' || primary === 'population') {
    lo = Math.log1p(Math.max(0, lo));
    hi = Math.log1p(Math.max(0, hi));

    return d3.scaleLinear()
      .domain([lo, (lo + hi) / 2, hi])
      .range(metricInfo[primary].colors)
      .clamp(true)(Math.log1p(Math.max(0, +d[primary])));
  }

  return d3.scaleLinear()
    .domain([lo, (lo + hi) / 2, hi])
    .range(metricInfo[primary].colors)
    .clamp(true)(+d[primary]);
}

/* ---------- Tooltips and map hover ---------- */

const tooltipNode = tooltip.node();
document.body.appendChild(tooltipNode);

function hideTooltip() {
  tooltipNode.hidden = true;
}

function setTooltip(d, event) {
  const escapeHtml = value => String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

  const rows = L.ORDER.map(metric =>
    `<div class="tt-row"><span>${metricInfo[metric].label}${metric === 'weather' ? ` <small>(${L.prefs.idealTemp} °F ±${L.TEMP_WINDOW})</small>` : ''}</span>` +
    `<b>${display(metric, d[metric])}</b></div>`
  ).join('');

  tooltip.html(
    `<div class="tt-head">${escapeHtml(d.city)}</div>` +
    `<div class="tt-state">${escapeHtml(d.state)}</div>` +
    (rows || '<div class="tt-empty">Select a metric to view statistics.</div>')
  );

  tooltipNode.hidden = false;

  const w = tooltipNode.offsetWidth;
  const h = tooltipNode.offsetHeight;
  const x = event.clientX + 18;
  const y = event.clientY + 16;

  tooltip
    .style('left', `${Math.max(6, Math.min(x, innerWidth - w - 8))}px`)
    .style('top', `${Math.max(6, Math.min(y, innerHeight - h - 8))}px`);
}

function clearCityHover() {
  hoveredCity = null;

  citiesLayer.selectAll('.city')
    .classed('hovered', false);

  hideTooltip();
}

function findNearbyCity(event) {
  const root = mapRoot.node();
  const ctm = root.getScreenCTM();

  if (!ctm) return null;

  const [mouseX, mouseY] = d3.pointer(event, root);
  const pixelsPerUnit = Math.hypot(ctm.a, ctm.b);

  if (!pixelsPerUnit) return null;

  const threshold = 11 / pixelsPerUnit;
  let minDistanceSquared = threshold * threshold;
  let nearest = null;

  for (const city of plottedCities) {
    if (!passesFilters(city) && city !== searchedCity) continue;

    const dx = mouseX - city.projected[0];
    const dy = mouseY - city.projected[1];
    const distanceSquared = dx * dx + dy * dy;

    if (distanceSquared < minDistanceSquared) {
      minDistanceSquared = distanceSquared;
      nearest = city;
    }
  }

  return nearest;
}

function handleCityPointer(event) {
  if (event.buttons) {
    clearCityHover();
    return;
  }

  const nearest = findNearbyCity(event);

  if (nearest !== hoveredCity) {
    hoveredCity = nearest;

    citiesLayer.selectAll('.city')
      .classed('hovered', d => d === hoveredCity);
  }

  if (nearest) {
    setTooltip(nearest, event);
  } else {
    hideTooltip();
  }
}

function zoomRadius(d) {
  const k = currentTransform.k;
  const desiredScreenRadius = Math.max(
    5.5,
    Math.min(8, pointSize(d))
  );

  return desiredScreenRadius / k;
}

function updateDots() {
  citiesLayer.selectAll('.city')
    .attr('r', zoomRadius)
    .attr('fill', colorFor)
    .classed('search-selected', d => d === searchedCity);

  const primary = L.ORDER.find(m => selected.has(m));

  $('#legend').textContent =
    `Color: ${primary ? metricInfo[primary].label.toLowerCase() : 'none (check a metric)'} · size: ${selected.has('population') ? 'population' : 'constant'}`;

  hideTooltip();
}

function resize() {
  width = wrapper.clientWidth;
  height = wrapper.clientHeight;

  svg.attr('viewBox', `0 0 ${width} ${height}`);

  projection = d3.geoAlbersUsa().fitExtent(
    [[25, 23], [width - 25, height - 23]],
    { type: 'Sphere' }
  );
}

function drawMap(us) {
  width = wrapper.clientWidth;
  height = wrapper.clientHeight;

  svg.attr('viewBox', `0 0 ${width} ${height}`);

  const features = topojson.feature(us, us.objects.states);

  projection = d3.geoAlbersUsa().fitExtent(
    [[26, 20], [width - 26, height - 20]],
    features
  );

  path = d3.geoPath(projection);

  statesLayer.selectAll('path')
    .data(features.features)
    .join('path')
    .attr('class', 'state')
    .attr('d', path);

  cities.forEach((d, index) => {
    d.rowId = index;
    d.projected = projection([d.lon, d.lat]);
  });

  const plot = cities.filter(d => d.projected);
  plottedCities = plot;

  citiesLayer.selectAll('circle')
    .data(plot, d => d.rowId)
    .join('circle')
    .attr('class', 'city')
    .attr('cx', d => d.projected[0])
    .attr('cy', d => d.projected[1]);

  svg
    .on('pointermove.cityhover', handleCityPointer)
    .on('pointerleave.cityhover', clearCityHover);

  zoom = d3.zoom()
    .scaleExtent([1, 16])
    .on('zoom', event => {
      currentTransform = event.transform;

      mapRoot.attr('transform', currentTransform);

      citiesLayer.selectAll('.city')
        .attr('r', zoomRadius);

      clearCityHover();
    });

  svg.call(zoom).on('dblclick.zoom', null);

  console.info(
    '[Livability map] City search active; plotted points:',
    plot.length
  );

  updateDots();
}

/* ---------- City search ---------- */

const searchInput = $('#city-search-input');
const searchStatus = $('#city-search-status');
const searchResult = $('#city-search-result');
const searchMetrics = $('#city-search-metrics');

const fullName = d => `${d.city}, ${d.state}`;

function updateSearchStatus(located, matches) {
  if (!searchedCity) return;

  searchStatus.textContent = located
    ? `${fullName(searchedCity)} selected${matches ? '' : ' (outside current filters)'}.`
    : `${fullName(searchedCity)} found in the dataset, but no map coordinates are available.`;
}

function updateSearchResult() {
  if (!searchedCity) return;

  $('#city-search-name').textContent = fullName(searchedCity);

  const names = {
    weather: `Good-weather days (±${L.TEMP_WINDOW}°F of ${L.prefs.idealTemp}°F)`,
    housing: 'Zillow home value',
    population: 'Population'
  };

  searchMetrics.replaceChildren();

  L.ORDER.forEach(k => {
    const item = document.createElement('div');
    item.className = 'city-search-metric';

    const label = document.createElement('span');
    label.textContent = names[k];

    const value = document.createElement('strong');
    value.textContent = display(k, searchedCity[k]);

    item.append(label, value);
    searchMetrics.append(item);
  });

  const located = !!searchedCity.projected;
  const matches = passesFilters(searchedCity);

  $('#city-search-note').textContent = !located
    ? 'This city is in our data, but its coordinates could not be located, so it cannot be highlighted on the map.'
    : matches
      ? 'Highlighted on the map. Hover over its dot to see the same metrics. All your existing filters remain unchanged.'
      : 'Highlighted on the map, but it does not meet your current filters. Search does not change your filter settings.';

  searchResult.hidden = false;
  $('#city-search-clear').hidden = false;

  updateSearchStatus(located, matches);

  citiesLayer.selectAll('.city')
    .classed('search-selected', d => d === searchedCity)
    .style('pointer-events', d =>
      d === searchedCity ? 'auto' :
      passesFilters(d) ? 'auto' : 'none'
    )
    .attr('opacity', d =>
      d === searchedCity ? 1 :
      passesFilters(d) ? 0.88 : 0.10
    );
}

function clearSearch() {
  searchedCity = null;
  searchInput.value = '';

  searchResult.hidden = true;
  $('#city-search-clear').hidden = true;

  searchStatus.textContent =
    'Search the cities in our dataset to view their metrics and locate them on the map.';

  citiesLayer.selectAll('.city')
    .classed('search-selected', false)
    .attr('opacity', d => passesFilters(d) ? 0.88 : 0.10)
    .style('pointer-events', d =>
      passesFilters(d) ? 'auto' : 'none'
    );
}

function searchCity() {
  if (!allData.length) {
    searchStatus.textContent = 'City data is still loading.';
    return;
  }

  const term = key(searchInput.value);

  if (!term) {
    searchStatus.textContent = 'Enter a city name to search.';
    return;
  }

  const exact = allData.find(
    d => key(fullName(d)) === term
  );

  const nameMatches = allData.filter(
    d => key(d.city) === term
  );

  const partial = allData.filter(
    d => key(fullName(d)).includes(term)
  );

  const match =
    exact ||
    (nameMatches.length === 1 ? nameMatches[0] : null) ||
    (partial.length === 1 ? partial[0] : null);

  if (!match) {
    const options =
      nameMatches.length > 1 ? nameMatches : partial;

    searchStatus.textContent = options.length
      ? `${options.length} matching cities. Select a full "City, State" from the suggestions to choose the right one.`
      : 'No matching city in our dataset. Try another city or check its spelling.';

    return;
  }

  searchedCity = match;
  searchInput.value = fullName(match);

  updateSearchResult();

  if (match.projected && zoom) {
    const [x, y] = match.projected;
    const k = Math.max(4, currentTransform.k);

    const target = d3.zoomIdentity
      .translate(
        width / 2 - k * x,
        height / 2 - k * y
      )
      .scale(k);

    svg.transition()
      .duration(600)
      .call(zoom.transform, target);
  }
}

function setupCitySearch() {
  searchInput.disabled = true;

  $('#city-search-form').addEventListener('submit', event => {
    event.preventDefault();
    searchCity();
  });

  $('#city-search-clear').addEventListener('click', clearSearch);
  $('#city-search-close').addEventListener('click', clearSearch);
}

function populateCitySearch() {
  const datalist = $('#city-search-options');
  const fragment = document.createDocumentFragment();

  [...allData]
    .sort((a, b) =>
      fullName(a).localeCompare(fullName(b))
    )
    .forEach(d => {
      const option = document.createElement('option');
      option.value = fullName(d);
      fragment.appendChild(option);
    });

  datalist.replaceChildren(fragment);
  searchInput.disabled = false;
}

/* ---------- Initialization ---------- */

function setupControls() {
  document.querySelectorAll('[name=metric]').forEach(el => {
    el.addEventListener('change', () => {
      L.setConsidered(el.value, el.checked);
    });
  });

  $('#zoom-in').addEventListener('click', () => {
    svg.transition().duration(220).call(zoom.scaleBy, 1.6);
  });

  $('#zoom-out').addEventListener('click', () => {
    svg.transition().duration(220).call(zoom.scaleBy, 1 / 1.6);
  });

  $('#reset').addEventListener('click', () => {
    svg.transition().duration(400).call(
      zoom.transform,
      d3.zoomIdentity
    );
  });
}

async function init() {
  setupControls();
  setupCitySearch();

  try {
    const [rows, us, coords] = await Promise.all([
      L.ready,
      d3.json('https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json'),
      getCoordinates()
    ]);

    allData = rows;

    populateCitySearch();
    combineData(coords);
    drawMap(us);
    updateFilterControls();

  } catch (err) {
    console.error(err);

    $('#status').textContent = 'Unable to load map';
    $('#map-error').hidden = false;
    $('#map-error').textContent =
      'Could not load map data. Use VS Code Live Server (not file://) and check your internet connection for the map outline.';
  }
}

init();
