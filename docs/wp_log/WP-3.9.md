# WP-3.9 — Map markers coloured by the last valid temperature

## Summary

Web-only change requested by the owner on 2026-12-07 (not yet in MIGRATION_PLAN §4; the
orchestrator records it). With the real data of 2026-12-07 every map marker was grey: the newest
valid samples in `latest.json` were about two days old (newer ones are flagged STUCK while the
sensors sit indoors), older than `stale_after_s` (36 h), and the web greyed a stale marker out.

Now a marker is always filled with the temperature-scale colour of the sensor's **last valid
temperature** from `latest.json`, stale or not:

- **current** — class colour, solid 1.5 px outline (unchanged);
- **stale** — the same class colour, **2 px dashed** outline; tooltip and accessible name say
  "neaktuální, naposledy <local date time>" (de "veraltet, zuletzt …", en "stale, last at …"),
  so colour is not the only cue;
- **no valid temperature** — grey `NO_VALUE_COLOR` (`#7d7b74`, formerly `STALE_COLOR`), 2 px
  dashed outline, "bez hodnoty".

Selected markers keep the larger radius and 3 px outline (dashed when stale or without a value).

Clusters: colour = mean of the members' last valid temperatures, stale ones included (members
without a value ignored). Dashed ring (`sensor-cluster--stale`) when no member is current; grey
with a dashed ring (`sensor-cluster--no-value`) only when no member has a value. The blue
selection ring is unchanged. The badge's accessible name gets ", neaktuální" / ", bez hodnoty"
in those two cases.

Legend: the former "neaktuální / bez hodnoty" grey entry is replaced by "neaktuální (poslední
hodnota)" (dashed outline around a strip of all class colours, since a stale marker can have any
of them) and "bez hodnoty" (grey, dashed).

The sensor card was already showing the latest values with "(neaktuální)" and is unchanged; the
map uses the same word.

## Changed files

New (`web/src/ui`):
- `MarkerLook.ts` — `SensorMarkerLook` (paint: radius, fill, outline width, dash; tooltip detail
  lines; accessible name), `TemperatureReading`, `readingOf`, `freshnessOf`
  (`current` / `stale` / `none`), marker size constants moved here from `MapView`.
- `MapLegend.ts` — legend title and rows.

Changed (`web/src`): `ui/MapView.ts` (uses `SensorMarkerLook` and `MapLegend`; cluster badges get
`readingOf(latest)` instead of "current temperature or null"), `ui/ClusterIcon.ts`
(`appearance(readings, selectedCount)`, `freshness` in `ClusterAppearance`, `clusterFreshness`,
stale class, accessible-name variants), `ui/palette.ts` (`STALE_COLOR` → `NO_VALUE_COLOR`, same
value), `styles.css` (dashed stale cluster ring, 2 px dashed legend swatches),
`i18n/cs.ts`, `de.ts`, `en.ts` (`legendStale` reworded; new `staleSince`, `clusterLabelStale`,
`clusterLabelNoValue`), `app/SensorCatalog.ts` (doc comment wording only).

Tests (`web/tests/ui`): new `MarkerLook.test.ts`, `MapLegend.test.ts`; `ClusterIcon.test.ts`
rewritten for readings (stale members now count); `palette.test.ts` (rename).

Docs: `docs/web.md` (architecture tree, MapView / MarkerLook / MapLegend / ClusterIcon rows,
*Clustering*, *Colours*, staleness note, tests), `docs/site.md` (one sentence: the map marks a
stale sensor with a dashed outline instead of greying it out), `README.md` (map portal line),
this note, screenshots `docs/wp_log/img/WP-3.9-{desktop-overview,desktop,mobile}.png`.

No change to the demo fixture: it already has stale sensors (77800065, 90000203, 90000302) and
one without a temperature (90000301, last sample `temp_c: null`).

## How it was verified

In `/home/user/wt/wp-3.9/web` (Node 22):

- `npm run lint` → clean.
- `npm run typecheck` → clean.
- `npm test` → 35 files, **358 tests passed**; coverage of `src/**` (existing exclusions
  `main.ts`, `MapView.ts`, `SeriesChart.ts`): lines 99.41 % (2388/2402), statements 99.4 %
  (2512/2527). Changed / new files: `MarkerLook.ts` 100 % lines and branches (31/31, 26/26),
  `MapLegend.ts` 100 % lines (19/19), branches 83.33 % (the `upperC ?? ''` fallback),
  `ClusterIcon.ts` 100 % lines, branches 95.45 %, `palette.ts` 100 % lines.
- `npm run build` → built.
- Expected values are hand-checked: class colours from `TEMPERATURE_EDGES_C` (12.3 °C → [10, 15)
  `#fec44f`; 24 °C → [20, 25) `#ec7014`; mean (12 + 18) / 2 = 15 °C → `#fe9929`, where the old
  rule (stale ignored) would have given 12 °C `#fec44f`); ink on `#ec7014`: WCAG contrast dark
  6.5 : 1 vs white 3.0 : 1 → dark; 1796475600 s = 2026-12-05 13:00 UTC = 14:00 CET →
  "5. 12. 2026 14:00".
- Browser check (`vite preview` + Playwright, Chromium 1243 at `/opt/pw-browsers`, headless,
  synthetic demo data, `lang=cs`; screenshot script kept outside the repository): no page errors;
  no horizontal scroll at 1280 and 390 px. After zooming into the "Obec B" cluster the markers
  carry: 90000203 / 90000302 stale — fill `#fe9929`, `stroke-dasharray="4 3"`, width 2, name
  "…: 16,4 °C, neaktuální, naposledy 20. 9. 2026 9:35"; 90000301 — fill `#7d7b74`, dashed,
  "bez hodnoty"; the others current, solid. Tooltip of 90000203 as in the name. Legend rows end
  with "neaktuální (poslední hodnota)", "bez hodnoty".
- Screenshots: `WP-3.9-desktop-overview.png` (1280 × 800, overview with clusters),
  `WP-3.9-desktop.png` (1280 × 800, zoomed in, tooltip of a stale sensor),
  `WP-3.9-mobile.png` (390 × 844, zoomed in, legend open). Map tiles are not reachable from the
  sandbox, so the background is blank.

## Not verified

- Not checked against the real `latest.json` of 2026-12-07 (no access to production data from
  the agent environment); the behaviour is covered by unit tests and the synthetic demo.
- No screenshot of a stale cluster: in the demo data every cluster has a current member at the
  overview zoom. The stale cluster class is covered by `ClusterIcon.test.ts` only.
- Screen-reader output was not checked with a real screen reader; only the `aria-label` texts.

## Deviations

- Cluster accessible names now say ", neaktuální" / ", bez hodnoty" when no member is current
  (not explicitly asked; added so that the dashed ring is not a purely visual cue).
- The accessible name of a current marker now includes the local time of the sample
  ("label: value, time"), as the brief asks for label, value and time.
- A sensor whose last sample has `temp_c: null` still shows the sample time next to
  "bez hodnoty" (as before in the tooltip).

## Out of scope findings

- The demo fixture's `latest.json` takes the last row regardless of QC (90000301 ends with a
  MISSING row), so it is not "the last valid sample" as the pipeline writes it. Harmless for the
  demo, and it conveniently gives a no-value sensor; not changed.

## Open questions for the owner

- Stale style: a 2 px dashed outline with the fill unchanged. If it is too subtle on the real
  map (with tiles), an alternative is a lower fill opacity for stale markers, at the cost of the
  colour no longer matching the legend class exactly.

## Review

_Pending._
