
/* D3 city map with synchronized temperature, housing,
   and population filters. Temperature values are stored in Celsius. */

   const $ = s => document.querySelector(s);
   const formatNumber = d3.format(',');
   const formatMoney = d3.format('$,.0f');
   const selected = new Set(['temperature', 'housing', 'population']);
   
   const metricInfo = {
     temperature: {
       label: 'Temperature',
       unit: '°C',
       colors: ['#70b8d4', '#d5cb8f', '#e18f65']
     },
     housing: {
       label: 'Home value',
       unit: 'USD',
       colors: ['#7ad8bb', '#8f9ae3', '#f3a4bc']
     },
     population: {
       label: 'Population',
       unit: 'people',
       colors: ['#73b4c7', '#8ddac0', '#e9bf83']
     }
   };
   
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
   let currentTransform = d3.zoomIdentity;
   let allData = [];
   let coordinatesFrom = '';
   
   const housingPrefs = window.livabilityPreferences ||
     (window.livabilityPreferences = {
       housingMax: 3800000,
       housingEnabled: false
     });
   
   Object.assign(housingPrefs, {
     populationMin: housingPrefs.populationMin ?? 0,
     populationMax: housingPrefs.populationMax ?? 100,
     populationEnabled: housingPrefs.populationEnabled ?? false,
     temperatureMin: housingPrefs.temperatureMin ?? -2,
     temperatureMax: housingPrefs.temperatureMax ?? 24,
     temperatureEnabled: housingPrefs.temperatureEnabled ?? false,
     temperatureUnit: housingPrefs.temperatureUnit ?? 'C'
   });
   
   const valid = v =>
     v !== null &&
     v !== '' &&
     v !== undefined &&
     Number.isFinite(+v);
   
   // Temperature conversion for DISPLAY only.
   // The actual data and filtering thresholds remain in Celsius.
   const tempToDisplayMap = c =>
     housingPrefs.temperatureUnit === 'F'
       ? c * 9 / 5 + 32
       : c;
   
   const tempFromDisplayMap = v =>
     housingPrefs.temperatureUnit === 'F'
       ? (v - 32) * 5 / 9
       : v;
   
   const tempLabelMap = c =>
     `${tempToDisplayMap(c).toFixed(1)} °${housingPrefs.temperatureUnit}`;
   
   function configureMapTemperatureSlider(slider, celsiusValue) {
     slider.min = tempToDisplayMap(-2).toFixed(1);
     slider.max = tempToDisplayMap(24).toFixed(1);
     slider.step = housingPrefs.temperatureUnit === 'F'
       ? '0.9'
       : '0.5';
     slider.value = tempToDisplayMap(celsiusValue).toFixed(1);
   }
   
   function passesTemperature(city) {
     return !housingPrefs.temperatureEnabled ||
       (
         valid(city.temperature) &&
         +city.temperature >= housingPrefs.temperatureMin &&
         +city.temperature <= housingPrefs.temperatureMax
       );
   }
   
   function passesHousing(city) {
     return !housingPrefs.housingEnabled ||
       (
         valid(city.housing) &&
         +city.housing <= housingPrefs.housingMax
       );
   }
   
   const popBounds = [35012, 8584629];
   
   const popFromSlider = v => Math.round(
     Math.exp(
       Math.log(popBounds[0]) +
       (+v / 100) * Math.log(popBounds[1] / popBounds[0])
     )
   );
   
   function passesPopulation(city) {
     return !housingPrefs.populationEnabled ||
       (
         valid(city.population) &&
         +city.population >= popFromSlider(housingPrefs.populationMin) &&
         +city.population <= popFromSlider(housingPrefs.populationMax)
       );
   }
   
   const passesFilters = city =>
     passesHousing(city) &&
     passesPopulation(city) &&
     passesTemperature(city);
   
   const tempMinMap = $('#temperature-min-map');
   const tempMaxMap = $('#temperature-max-map');
   const tempEnabledMap = $('#temperature-filter-enabled');
   
   const popMinMap = $('#population-min-map');
   const popMaxMap = $('#population-max-map');
   const popEnabledMap = $('#population-filter-enabled');
   
   const housingEnabledInput = $('#housing-filter-enabled');
   const housingMaxInput = $('#housing-max-map');
   const housingMapLabel = $('#housing-map-label');
   const housingMatchCount = $('#housing-match-count');
   
   function publishFilters() {
     window.dispatchEvent(
       new CustomEvent('livability:filters-changed', {
         detail: { ...housingPrefs }
       })
     );
   }
   
   // Celsius/Fahrenheit selector for the final map.
   $('#temperature-unit-map').addEventListener('change', e => {
     housingPrefs.temperatureUnit = e.target.value;
     publishFilters();
   });
   
   function updateTemperatureMapFilter() {
     tempEnabledMap.checked = housingPrefs.temperatureEnabled;
   
     $('#temperature-unit-map').value =
       housingPrefs.temperatureUnit;
   
     configureMapTemperatureSlider(
       tempMinMap,
       housingPrefs.temperatureMin
     );
   
     configureMapTemperatureSlider(
       tempMaxMap,
       housingPrefs.temperatureMax
     );
   
     $('#temperature-map-min-label').textContent =
       housingPrefs.temperatureEnabled &&
       housingPrefs.temperatureMin > -2
         ? tempLabelMap(housingPrefs.temperatureMin)
         : 'No minimum';
   
     $('#temperature-map-max-label').textContent =
       housingPrefs.temperatureEnabled &&
       housingPrefs.temperatureMax < 24
         ? tempLabelMap(housingPrefs.temperatureMax)
         : 'No maximum';
   
     $('#temperature-match-count').textContent =
       `${formatNumber(allData.filter(passesTemperature).length)} city rows meet the annual-temperature preference`;
   }
   
   function changeTemperatureRange(field, value) {
     housingPrefs[field] =
       Math.round(tempFromDisplayMap(Number(value)) * 2) / 2;
   
     if (housingPrefs.temperatureMin > housingPrefs.temperatureMax) {
       if (field === 'temperatureMin') {
         housingPrefs.temperatureMax = housingPrefs.temperatureMin;
       } else {
         housingPrefs.temperatureMin = housingPrefs.temperatureMax;
       }
     }
   
     housingPrefs.temperatureEnabled = true;
     publishFilters();
   }
   
   tempEnabledMap.addEventListener('change', e => {
     housingPrefs.temperatureEnabled = e.target.checked;
     publishFilters();
   });
   
   tempMinMap.addEventListener('input', e =>
     changeTemperatureRange('temperatureMin', e.target.value)
   );
   
   tempMaxMap.addEventListener('input', e =>
     changeTemperatureRange('temperatureMax', e.target.value)
   );
   
   window.addEventListener(
     'livability:filters-changed',
     updateTemperatureMapFilter
   );
   
   function updateHousingMapFilter() {
     housingEnabledInput.checked = housingPrefs.housingEnabled;
     housingMaxInput.value = housingPrefs.housingMax;
   
     housingMapLabel.textContent = housingPrefs.housingEnabled
       ? formatMoney(housingPrefs.housingMax)
       : 'All prices';
   
     const matching = allData.filter(passesFilters).length;
   
     housingMatchCount.textContent =
       `${formatNumber(matching)} of ${formatNumber(allData.length)} cities pass all enabled filters · ${formatNumber(cities.filter(passesFilters).length)} located on map`;
   
     citiesLayer.selectAll('.city')
       .attr('opacity', d => passesFilters(d) ? 0.88 : 0.10)
       .style('pointer-events', d =>
         passesFilters(d) ? 'auto' : 'none'
       );
   
     clearCityHover();
   }
   
   function updatePopulationMapFilter() {
     popEnabledMap.checked = housingPrefs.populationEnabled;
     popMinMap.value = housingPrefs.populationMin;
     popMaxMap.value = housingPrefs.populationMax;
   
     $('#population-map-min-label').textContent =
       housingPrefs.populationEnabled &&
       housingPrefs.populationMin > 0
         ? formatNumber(popFromSlider(housingPrefs.populationMin))
         : 'No minimum';
   
     $('#population-map-max-label').textContent =
       housingPrefs.populationEnabled &&
       housingPrefs.populationMax < 100
         ? formatNumber(popFromSlider(housingPrefs.populationMax))
         : 'No maximum';
   
     $('#population-match-count').textContent =
       `${formatNumber(allData.filter(passesPopulation).length)} cities meet the population preference`;
   }
   
   function changePopulationRange(field, value) {
     housingPrefs[field] = +value;
   
     if (housingPrefs.populationMin > housingPrefs.populationMax) {
       if (field === 'populationMin') {
         housingPrefs.populationMax = housingPrefs.populationMin;
       } else {
         housingPrefs.populationMin = housingPrefs.populationMax;
       }
     }
   
     housingPrefs.populationEnabled = true;
     publishFilters();
   }
   
   popEnabledMap.addEventListener('change', e => {
     housingPrefs.populationEnabled = e.target.checked;
     publishFilters();
   });
   
   popMinMap.addEventListener('input', e =>
     changePopulationRange('populationMin', e.target.value)
   );
   
   popMaxMap.addEventListener('input', e =>
     changePopulationRange('populationMax', e.target.value)
   );
   
   window.addEventListener(
     'livability:filters-changed',
     updatePopulationMapFilter
   );
   
   housingEnabledInput.addEventListener('change', e => {
     housingPrefs.housingEnabled = e.target.checked;
     publishFilters();
   });
   
   housingMaxInput.addEventListener('input', e => {
     housingPrefs.housingMax = +e.target.value;
     housingPrefs.housingEnabled = true;
     publishFilters();
   });
   
   window.addEventListener(
     'livability:filters-changed',
     updateHousingMapFilter
   );
   
   // Known-city fallback coordinates when online references are unavailable.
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
   
   const key = s =>
     String(s ?? '')
       .normalize('NFKD')
       .replace(/[\u0300-\u036f]/g, '')
       .toLowerCase()
       .replace(/[^a-z0-9]/g, '');
   
   const cityKey = (city, state) =>
     `${key(city)}|${key(state)}`;
   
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
       coords
         .filter(d => Number.isFinite(d.lat) && Number.isFinite(d.lon))
         .map(d => [cityKey(d.city, d.state), d])
     );
   
     cities = allData.flatMap(d => {
       const match = lookup.get(cityKey(d.city, d.state));
   
       if (!match) return [];
   
       return [{
         ...d,
         lat: match.lat,
         lon: match.lon
       }];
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
   
     if (metric === 'temperature') {
       return tempLabelMap(+value);
     }
   
     if (metric === 'housing') {
       return formatMoney(+value);
     }
   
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
     const primary = ['temperature', 'housing', 'population']
       .find(m => selected.has(m));
   
     if (!primary) return '#96a8ba';
     if (!valid(d[primary])) return '#66798b';
   
     let [lo, hi] = extentFor(primary);
   
     if (primary === 'housing' || primary === 'population') {
       lo = Math.log1p(Math.max(0, lo));
       hi = Math.log1p(Math.max(0, hi));
   
       return d3.scaleLinear()
         .domain([lo, (lo + hi) / 2, hi])
         .range(metricInfo[primary].colors)
         .clamp(true)(
           Math.log1p(Math.max(0, +d[primary]))
         );
     }
   
     return d3.scaleLinear()
       .domain([lo, (lo + hi) / 2, hi])
       .range(metricInfo[primary].colors)
       .clamp(true)(+d[primary]);
   }
   
   // Put the tooltip above the map and outside the SVG.
   const tooltipNode = tooltip.node();
   document.body.appendChild(tooltipNode);
   
   function hideTooltip() {
     tooltipNode.hidden = true;
   }
   
   function setTooltip(d, event) {
     const escapeHtml = value =>
       String(value ?? '')
         .replaceAll('&', '&amp;')
         .replaceAll('<', '&lt;')
         .replaceAll('>', '&gt;');
   
     const rows = [...selected].map(metric =>
       `<div class="tt-row"><span>${metricInfo[metric].label}</span>` +
       `<b>${display(metric, d[metric])}</b></div>`
     ).join('');
   
     tooltip.html(
       `<div class="tt-head">${escapeHtml(d.city)}</div>` +
       `<div class="tt-state">${escapeHtml(d.state)}</div>` +
       (
         rows ||
         '<div class="tt-empty">Select a metric to view statistics.</div>'
       )
     );
   
     tooltipNode.hidden = false;
   
     const w = tooltipNode.offsetWidth;
     const h = tooltipNode.offsetHeight;
   
     const x = event.clientX + 18;
     const y = event.clientY + 16;
   
     tooltip
       .style(
         'left',
         `${Math.max(6, Math.min(x, innerWidth - w - 8))}px`
       )
       .style(
         'top',
         `${Math.max(6, Math.min(y, innerHeight - h - 8))}px`
       );
   }
   
   let plottedCities = [];
   let hoveredCity = null;
   
   function clearCityHover() {
     hoveredCity = null;
     citiesLayer.selectAll('.city').classed('hovered', false);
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
       if (!passesFilters(city)) continue;
   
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
       .attr('fill', colorFor);
   
     updateHousingMapFilter();
     updatePopulationMapFilter();
     updateTemperatureMapFilter();
   
     const primary = ['temperature', 'housing', 'population']
       .find(m => selected.has(m));
   
     $('#legend').textContent = primary
       ? `Color: ${metricInfo[primary].label.toLowerCase()} · size: ${
           selected.has('population') ? 'population' : 'constant'
         }`
       : 'Select a metric to display tooltips';
   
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
   
     const plot = cities
       .map((d, index) => ({
         ...d,
         rowId: index,
         projected: projection([d.lon, d.lat])
       }))
       .filter(d => d.projected);
   
     plottedCities = plot;
   
     citiesLayer.selectAll('circle')
       .data(plot, d => d.rowId)
       .join('circle')
       .attr('class', 'city')
       .attr('cx', d => d.projected[0])
       .attr('cy', d => d.projected[1]);
   
     svg.on('pointermove.cityhover', handleCityPointer)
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
       '[Livability map] Zoom-correct hover v4 active; plotted points:',
       plot.length
     );
   
     updateDots();
   }
   
   function setupControls() {
     document.querySelectorAll('[name=metric]').forEach(el =>
       el.addEventListener('change', () => {
         if (el.checked) {
           selected.add(el.value);
         } else {
           selected.delete(el.value);
         }
         updateDots();
       })
     );
   
     $('#zoom-in').addEventListener('click', () =>
       svg.transition()
         .duration(220)
         .call(zoom.scaleBy, 1.6)
     );
   
     $('#zoom-out').addEventListener('click', () =>
       svg.transition()
         .duration(220)
         .call(zoom.scaleBy, 1 / 1.6)
     );
   
     $('#reset').addEventListener('click', () =>
       svg.transition()
         .duration(400)
         .call(zoom.transform, d3.zoomIdentity)
     );
   }
   
   async function init() {
     setupControls();
   
     try {
       const [rows, us, coords] = await Promise.all([
         d3.csv('city_metrics.csv'),
         d3.json(
           'https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json'
         ),
         getCoordinates()
       ]);
   
       allData = rows;
   
       combineData(coords);
       drawMap(us);
   
       updateHousingMapFilter();
       updatePopulationMapFilter();
       updateTemperatureMapFilter();
     } catch (err) {
       console.error(err);
   
       $('#status').textContent = 'Unable to load map';
       $('#map-error').hidden = false;
       $('#map-error').textContent =
         'Could not load map data. Use VS Code Live Server (not file://) and check your internet connection for the map outline.';
     }
   }
   
   init();
   