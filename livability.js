/* Shared preference state for the scrollytelling story (main.js) and the final map (map.js).
 *
 * Every variable keeps the same shape:
 *   considered  – is this variable part of the filter? (the checkboxes on the final map)
 *   dir         – which bound the story's single cutoff controls ('min' or 'max')
 *   minOn/min   – lower bound, if any
 *   maxOn/max   – upper bound, if any
 * Values are stored in real units (days, dollars, people), never slider positions.
 */
(function () {
  const formatUSD = d3.format('$,.0f');
  const formatInt = d3.format(',');

  const VARS = {
    weather: {
      label: 'Good-weather days', noun: 'days of good weather', color: '#e68a50',
      scale: 'linear', defaultDir: 'min',
      format: v => `${formatInt(Math.round(v))} days`,
      round: v => Math.round(v)
    },
    housing: {
      label: 'Home value', noun: 'price', color: '#328aa7',
      scale: 'log', defaultDir: 'max',
      format: v => formatUSD(v),
      round: v => roundSig(v, 3)
    },
    population: {
      label: 'Population', noun: 'population', color: '#8265b0',
      scale: 'log', defaultDir: 'max',
      format: v => formatInt(Math.round(v)),
      round: v => roundSig(v, 3)
    }
  };
  const ORDER = ['weather', 'housing', 'population'];
  const SLIDER_MAX = 1000; // all cutoff sliders run 0..1000 and map onto each variable's scale
  const TEMP_WINDOW = 5;   // ± °F around the ideal temperature

  function roundSig(v, digits) {
    if (!(v > 0)) return v;
    const p = 10 ** (Math.floor(Math.log10(v)) - digits + 1);
    return Math.round(v / p) * p;
  }

  const prefs = { idealTemp: 75 };
  ORDER.forEach(k => {
    prefs[k] = { considered: false, dir: VARS[k].defaultDir, minOn: false, maxOn: false, min: null, max: null };
  });

  const key = s => String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]/g, '');

  let rows = [];
  let weatherTable = { temps: [], cities: {} };
  const stats = {};

  function recomputeStats() {
    ORDER.forEach(k => {
      const values = rows.map(r => r[k]).filter(Number.isFinite).sort(d3.ascending);
      const extent = values.length ? [values[0], values[values.length - 1]] : [0, 1];
      stats[k] = {
        values,
        domain: k === 'weather' ? [0, 365] : extent,
        q1: values.length ? d3.quantileSorted(values, 1 / 3) : NaN,
        q2: values.length ? d3.quantileSorted(values, 2 / 3) : NaN,
        median: values.length ? d3.quantileSorted(values, 0.5) : NaN
      };
    });
  }

  // Good-weather days depend on the chosen ideal temperature, so recompute them whenever it changes.
  function recomputeWeather() {
    const t0 = weatherTable.temps[0];
    rows.forEach(r => {
      const counts = weatherTable.cities[r.key];
      r.weather = counts ? counts[prefs.idealTemp - t0] : NaN;
    });
    recomputeStats();
  }

  const ready = Promise.all([
    d3.csv('city_metrics.csv'),
    d3.json('good_weather_days.json')
  ]).then(([csvRows, table]) => {
    weatherTable = table;
    rows = csvRows.map(d => ({
      city: d.city,
      state: d.state,
      key: `${key(d.city)}|${key(d.state)}`,
      housing: d.housing === '' ? NaN : +d.housing,
      population: d.population === '' ? NaN : +d.population,
      weather: NaN
    }));
    recomputeWeather();
    return rows;
  });

  // Scales between real values and 0..SLIDER_MAX slider positions (log for skewed variables).
  function toUnit(k, v) { return VARS[k].scale === 'log' ? Math.log10(v) : v; }
  function fromUnit(k, u) { return VARS[k].scale === 'log' ? 10 ** u : u; }
  function sliderToValue(k, pos) {
    const [a, b] = stats[k].domain.map(v => toUnit(k, v));
    return VARS[k].round(fromUnit(k, a + (pos / SLIDER_MAX) * (b - a)));
  }
  function valueToSlider(k, v) {
    const [a, b] = stats[k].domain.map(v => toUnit(k, v));
    if (!Number.isFinite(v) || b === a) return 0;
    return Math.max(0, Math.min(SLIDER_MAX, Math.round((toUnit(k, v) - a) / (b - a) * SLIDER_MAX)));
  }

  function tier(k, v) {
    const s = stats[k];
    if (!s || !Number.isFinite(v)) return '';
    return v < s.q1 ? 'low' : v < s.q2 ? 'medium' : 'high';
  }

  // Does value v satisfy the active bounds for variable k?
  function passesValue(k, v) {
    const p = prefs[k];
    if (!p.considered) return true;
    if (!p.minOn && !p.maxOn) return true;
    if (!Number.isFinite(v)) return false;
    if (p.minOn && v < p.min) return false;
    if (p.maxOn && v > p.max) return false;
    return true;
  }
  const passes = (row, k) => passesValue(k, row[k]);
  const passesAll = row => ORDER.every(k => passes(row, k));
  const hasBound = k => prefs[k].considered && (prefs[k].minOn || prefs[k].maxOn);

  // The story's single cutoff for k (falls back to the median before the user picks one).
  function storyValue(k) {
    const p = prefs[k];
    return Number.isFinite(p[p.dir]) ? p[p.dir] : VARS[k].round(stats[k].median);
  }
  function setCutoff(k, value) {
    const p = prefs[k];
    const other = p.dir === 'min' ? 'max' : 'min';
    p.considered = true;
    p[p.dir] = VARS[k].round(value);
    p[p.dir + 'On'] = true;
    p[other + 'On'] = false;
    publish();
  }
  function setDirection(k, dir) {
    const p = prefs[k];
    if (p.dir === dir) return;
    const value = storyValue(k);
    p.dir = dir;
    p[dir] = value;
    if (p.considered && (p.minOn || p.maxOn)) {
      p[dir + 'On'] = true;
      p[(dir === 'min' ? 'max' : 'min') + 'On'] = false;
    }
    publish();
  }
  // Used by the final map, where min and max can both be active.
  function setBound(k, bound, value) {
    const p = prefs[k];
    p.considered = true;
    p[bound] = VARS[k].round(value);
    p[bound + 'On'] = true;
    if (p.minOn && p.maxOn && p.min > p.max) {
      if (bound === 'min') p.max = p.min; else p.min = p.max;
    }
    publish();
  }
  function setBoundEnabled(k, bound, on) {
    const p = prefs[k];
    if (on) {
      // A newly enabled bound starts at the edge of the data, so it excludes nothing until moved.
      if (!Number.isFinite(p[bound]) || (bound === 'min' && p.maxOn && p.min > p.max) ||
          (bound === 'max' && p.minOn && p.max < p.min)) {
        p[bound] = stats[k].domain[bound === 'min' ? 0 : 1];
      }
      p.considered = true;
    }
    p[bound + 'On'] = on;
    if (p.minOn && p.maxOn && p.min > p.max) {
      if (bound === 'min') p.max = p.min; else p.min = p.max;
    }
    publish();
  }
  function setConsidered(k, on) { prefs[k].considered = on; publish(); }
  function clear(k) { Object.assign(prefs[k], { considered: false, minOn: false, maxOn: false }); publish(); }
  function clearAll() {
    ORDER.forEach(k => Object.assign(prefs[k], {
      considered: false, minOn: false, maxOn: false, min: null, max: null, dir: VARS[k].defaultDir
    }));
  }
  function setIdealTemp(t) {
    prefs.idealTemp = Math.max(weatherTable.temps[0] ?? 40, Math.min(weatherTable.temps.at(-1) ?? 100, Math.round(+t)));
    recomputeWeather();
    publish();
  }

  // e.g. "medium price (at most $412,000)"
  function choiceText(k) {
    const p = prefs[k], v = VARS[k];
    if (!hasBound(k)) return null;
    if (p.minOn && p.maxOn) {
      const a = tier(k, p.min), b = tier(k, p.max);
      return `${a === b ? a : `${a}–${b}`} ${v.noun} (${v.format(p.min)} – ${v.format(p.max)})`;
    }
    const bound = p.minOn ? 'min' : 'max';
    return `${tier(k, p[bound])} ${v.noun} (${bound === 'min' ? 'at least' : 'at most'} ${v.format(p[bound])})`;
  }

  function publish() {
    window.dispatchEvent(new CustomEvent('livability:filters-changed', { detail: prefs }));
  }

  window.Livability = {
    VARS, ORDER, SLIDER_MAX, TEMP_WINDOW, prefs, stats, ready, key,
    getRows: () => rows,
    weatherSource: () => weatherTable.source,
    sliderToValue, valueToSlider, toUnit, fromUnit, tier,
    passesValue, passes, passesAll, hasBound,
    storyValue, setCutoff, setDirection, setBound, setBoundEnabled, setConsidered,
    clear, clearAll, setIdealTemp, choiceText, publish
  };
})();
