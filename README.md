# SIVIN Meteostations

Data collection, quality control, climate indices and a public map portal for weather stations
in South Moravian vineyards (Dolní Věstonice). The stations measure air temperature and relative
humidity about every 30 minutes; precipitation and battery voltage are taken over as well.

**Portal:** <https://ricredi.github.io/SIVIN_Mateostations/>

**Author:** Richard Redina (195715@vut.cz), Brno University of Technology; International Clinical
Research Center, Brno. GitHub: [RicRedi](https://github.com/RicRedi)

## How it works

The data provider (`lemon.e-service.cz`) has no API, so an automated browser reads the
measurements from the data table on each sensor's page (the Excel export of the portal, tried as
the fallback, has produced no file in the live runs so far). There is no server and no database:

```
provider portal ─► sivin fetch ─► ingest (parse, validate) ─► store (CSV on branch `data`)
                                                                   │
        web portal (GitHub Pages) ◄─ sivin build-site ◄─ indices ◄─ quality control
```

- A GitHub Actions workflow (`.github/workflows/pipeline.yml`) runs the whole chain every day at
  06:00 Europe/Prague and on demand. It keeps the measurements on the `data` branch and deploys
  the portal to GitHub Pages.
- The web page only reads pre-generated static JSON. Opening it never starts a workflow.
- The measured data are public; portal credentials are only in repository Secrets (`SIVIN_USER`,
  `SIVIN_PASSWORD`) or a local `.env`.

## What it does

- **Ingest:** Excel and CSV exports of the provider, validated (schema, timestamps, local time
  Europe/Prague converted to UTC); rejected files go to quarantine with a report. Source: the
  device page's data table, written as a file in the export's CSV layout, with the Excel export
  as the fallback (`ingest.portal.sources: [table, export]`,
  [docs/ingest.md](docs/ingest.md#the-device-table-primary-source)). Only rows newer than the last
  stored measurement are read.
- **Quality control:** missing values, range, spike, step, stuck sensor, sampling, precipitation
  and battery checks; a manually kept off-site log (`sensors/offsite_log.yaml`) marks periods
  when a sensor was not in the vineyard. A row missing temperature or humidity is invalid as a whole.
- **Sensor registry:** `sensors/sensors.geojson` with position history, municipality and vineyard
  track (two-level grouping), variety and status (`active` / `retired`).
- **Alignment:** pairing of series from several sensors with different clocks for comparison.
- **Climate indices:** 17 viticultural indices per sensor and season (see below).
- **Map portal:** map of the sensors (OpenStreetMap, clustering of nearby markers; markers
  coloured by the last valid temperature, with a dashed outline when it is stale), sensor picker
  with search grouped by municipality → vineyard track, comparison of up to 8 sensors in one
  temperature/humidity chart, sensor card with latest values and a button that copies the GPS
  position for navigation. The chart can be maximised into a dialog with all its controls,
  zoomed with the mouse wheel and panned by dragging (pinch and swipe on touch screens), show
  derived quantities on demand (dew point, VPD, absolute humidity, estimated leaf wetness) as
  well as precipitation and battery voltage, and export exactly what it shows as CSV for Excel.
- **Indicators on the map portal:** for the selected sensors and season, season index cards side
  by side (GDD/Winkler, Huglin, BEDD, GST, Cool Night Index, orientational phenology dates) with
  unit, class, coverage and a "how it is computed" link to `docs/indices`; a daily risk strip
  in traffic-light colours for grey mould, powdery mildew and frost (grey = no data); records
  and extremes (season minimum and maximum, daily means, daily precipitation, last spring and
  first autumn frost) from complete days only.

Not yet done (see [MIGRATION_PLAN.md](MIGRATION_PLAN.md) §4): season comparison (when there are
more seasons of data), admin mode for editing the registry and the off-site log on the web (WP-3.3),
publication plots and animations (WP-5.1) and removal of the legacy scripts (WP-5.2).

## Climate indices

Computed per sensor and season from the quality-checked data (`sivin indices`) and shown in the
"Ukazatele" section of the map portal ([docs/web.md](docs/web.md#indicators-wp-34)). Each index has a
page with its formula, period, interpretation, limitations and literature; the overview with a
short explanation of every index is [docs/indices/README.md](docs/indices/README.md).

| Group | Indices |
|---|---|
| Heat of the season | growing degree-days / Winkler regions, Huglin index, BEDD, growing season temperature |
| Phenology (orientational) | budburst, flowering and véraison (GFV), sugar ripeness (GSR) |
| Ripening conditions | Cool Night Index, diurnal range during ripening, hours in temperature bands |
| Frost and extremes | frost hours and nights, winter freeze, tropical days and nights |
| Humidity and disease risk | dew point, vapour pressure deficit, grey mould (Broome), powdery mildew (Gubler-Thomas) |

Downy mildew is not implemented yet (needs rain and leaf-wetness data; planned in WP-2.5).

## Quick start

Requirements: Python 3.12, Chrome or Chromium (only for `sivin fetch`), Node 22 (only for the
web portal).

```bash
python3.12 -m venv .venv && .venv/bin/pip install -e ".[dev,ingest,viz]"   # or: make install
cp .env.example .env                 # fill in SIVIN_USER and SIVIN_PASSWORD
.venv/bin/sivin sensors check        # registry and off-site log
.venv/bin/sivin run                  # fetch -> ingest -> QC -> indices -> site data
.venv/bin/sivin run --skip-fetch     # the same without the provider portal
```

Main commands: `fetch`, `ingest`, `qc`, `indices`, `run`, `build-site`, `report`, `sensors`,
`config`. Options and exit codes: [docs/cli.md](docs/cli.md). All settings are in one file,
`config/sivin.yaml`: [docs/configuration.md](docs/configuration.md).

Local data are written to `data/` (ignored by git); in production they live on the `data` branch.

### Web portal

```bash
cd web && npm ci
npm run dev        # http://localhost:5173/SIVIN_Mateostations/ with synthetic demo data
```

Details: [docs/web.md](docs/web.md).

## Development

```bash
make lint type test     # ruff, mypy --strict, pytest
make cov                # tests with coverage (fails under 85 %)
cd web && npm run lint && npm run typecheck && npm test && npm run build
```

Standards and workflow: [CONTRIBUTING.md](CONTRIBUTING.md). Work is split into workpackages
(one branch and one pull request each) described in [MIGRATION_PLAN.md](MIGRATION_PLAN.md);
hand-off notes and reviews are in [docs/wp_log/](docs/wp_log/). Rules for AI agents working in
this repository: [CLAUDE.md](CLAUDE.md).

## Repository layout

```
src/sivin/        Python package (cli, app services, ingest, quality, registry, alignment,
                  analytics, storage, site, config, core contracts)
tests/            pytest suite with synthetic fixtures
web/              map portal (TypeScript, Vite, Leaflet, uPlot)
config/sivin.yaml configuration of the package
sensors/          sensor registry and off-site log (+ JSON schemas)
docs/             architecture, data formats, operations, indices and literature
.github/workflows ci.yml, web.yml (checks), pipeline.yml (daily run and deployment)
```

## Documentation

| Topic | Page |
|---|---|
| Architecture and data flow | [docs/architecture.md](docs/architecture.md) |
| Daily pipeline, GitHub Pages, Secrets, recovery | [docs/operations.md](docs/operations.md) |
| Command line and exit codes | [docs/cli.md](docs/cli.md) |
| Configuration reference | [docs/configuration.md](docs/configuration.md) |
| Downloading from the provider portal | [docs/ingest.md](docs/ingest.md) |
| Export and storage formats | [docs/data-format.md](docs/data-format.md), [docs/storage.md](docs/storage.md) |
| Sensor registry and off-site log | [docs/sensors.md](docs/sensors.md) |
| Quality control | [docs/quality-control.md](docs/quality-control.md) |
| Pairing of sensors | [docs/alignment.md](docs/alignment.md) |
| Climate indices and literature | [docs/indices/README.md](docs/indices/README.md), [docs/literature-verification.md](docs/literature-verification.md) |
| Static site data and web portal | [docs/site.md](docs/site.md), [docs/web.md](docs/web.md) |

## Legacy scripts

The original scripts in the repository root (`chrome_driver.py`, `vineyard_analyst.py`,
`one_variable_plot.py`, `two_variable_plot.py`, `rolling_stats.py`, `sampl_freq_basic.py`,
`generate_animation.py`) and their YAML files are superseded by the `sivin` package and kept only
as reference until WP-5.2 removes them. The plotting scripts are replaced by WP-5.1.

## License and attribution

Created by Richard Redina, Brno University of Technology, for academic and research use in
viticulture and agricultural monitoring. No open-source license has been chosen yet.
