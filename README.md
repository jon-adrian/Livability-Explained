# Livability story + city map

Open `index.html` through VS Code Live Server (do not use file://). Requires an internet connection for the CDN scripts, state outlines, and city coordinate lookup.

## Structure
- `index.html`: introduction, eight-step Scrollama story (four narrative steps, three variable steps, one tradeoff step), the final interactive map, and the closing takeaway.
- `livability.js`: shared preference state used by both the story and the map: which variables are considered, their min/max cutoffs, the ideal temperature, low/medium/high terciles, and the filter logic.
- `main.js`: Scrollama, the narrative panel, and the three histograms with draggable cutoff lines.
- `map.js`: the city explorer (zoom, pan, hover) and its min/max filter controls.
- `style.css` / `map.css`: story styling and styles scoped to the final map.
- `city_metrics.csv`: the 1,307 merged city/state records (housing, population).
- `good_weather_days.json`: for each city, the number of days in 2025 whose daily mean temperature was within ±5 °F of each ideal temperature from 40 °F to 100 °F.
- `scripts/build_good_weather.py`: rebuilds `good_weather_days.json` from the Open-Meteo Historical Weather API (ERA5). Run `python scripts/build_good_weather.py` from this folder; downloads are cached in `scripts/.weather_cache.json` (git-ignored).

## How filtering works
- In the story, each variable has one cutoff, set by dragging the line on the histogram or with the slider, and a checkbox that makes it a maximum or a minimum. The cutoff is described as low/medium/high using data terciles.
- Those choices carry into the map. There, a checked metric means "use this variable in the filter", and each variable can have a minimum and/or a maximum. The green box reports how many cities match.

## Test
1. Scroll through the story; on each variable step, drag the line on the chart and toggle the max/min checkbox.
2. Change the ideal temperature; the good-weather histogram and counts should update.
3. On the map, check that your story choices appear, toggle metrics and min/max bounds, and watch the match count.
4. Check hover tooltips, zoom, pan, and reset.
