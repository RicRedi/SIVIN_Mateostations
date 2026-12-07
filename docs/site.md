# Static site data (`sivin build-site`, WP-3.2)

`sivin build-site` writes the JSON files the web portal ([web.md](web.md)) reads, exactly per the
site data contract, [MIGRATION_PLAN §2.6](../MIGRATION_PLAN.md) (`schema_version: 1`), with the
`off_site` intervals of §2.8 and the optional precipitation and battery fields of WP-1.9.
`sivin run` builds the site as its last step ([cli.md](cli.md)).

```
sivin build-site [--out DIR] [--season YEAR ...] [--full]
```

Default output: `<paths.site_dir>/data` = `site/data`. The code is in `src/sivin/site/`
(`SiteBuilder` and one writer class per file kind) and `src/sivin/app/site.py` (wiring).

## Inputs

- **Measurements through quality control.** Every published sensor is read from the store with
  `QualityService.checked` — QC over the sensor's whole record, with the off-site log
  (`PRE_DEPLOYMENT`) and the precipitation set-aside — never as raw store data. In `sivin run`
  the QC results of the `qc` step are reused.
- **Indices** come from `IndicesService` (a dry-run instance: it writes no file under
  `data/derived/`), with the parameters of `analytics.indices`.
- **Published sensors** are the registry sensors that have stored data. Retired (and inactive)
  sensors are published with their whole history; the manifest carries their `status` so the
  web can grey them out. A sensor with stored data but no registry entry has no position or
  label: it is left out with a warning. A registry sensor without data is only in
  `sensors.geojson`.
- Times and masks: `time.display_timezone` (local days), `time.expected_interval_s` (daily
  coverage), `analytics.exclude_mask` (valid samples), `analytics.auxiliary_exclude_mask`
  (daily precipitation and battery).

Nothing from the run records, no error text and no absolute path is published.

## Output

```
site/data/manifest.json
site/data/sensors.geojson
site/data/latest.json
site/data/series/<sensor_id>/raw/<YYYY-MM>.json
site/data/series/<sensor_id>/daily.json
site/data/events/<sensor_id>.json
site/data/indices/<season>.json
```

The incremental build state is kept outside the published directory, in
`<paths.derived_dir>/site-build-state.json` (`data/derived/`), so it is never deployed. Every
other output directory (`--out`) has its own state,
`site-build-state-<12 hex digits of the SHA-256 of its resolved path>.json`.

**Encoding.** UTF-8 JSON, compact (no spaces), one line plus a final line break. Keys are
written in the order of the contract (§2.6), sensors sorted by id, so the same data always give
the same bytes. Missing values are `null`. Times in the data are **Unix seconds UTC**, whole
seconds (rounded down; the store keeps whole seconds); `generated_at` and `computed_at` are ISO
8601 UTC with `Z`.

**Rounding** (`sivin.site.columns`):

| Values | Decimals | Why |
|---|---|---|
| temperature °C, humidity %, precipitation mm, battery V (raw and daily) | 2 (0.01) | the provider's precision (temperature and battery 0.01, humidity and precipitation 0.1); keeps every raw value exactly and removes float noise of daily means |
| shares 0-1: daily `coverage`, index `coverage` | 3 | 0.001 of a day = 86 s, below one sampling interval |
| index `value` (in the unit of the index) | 2 | display precision |
| event `confidence` 0-1 | 2 | display precision |

### `manifest.json`

`schema_version` (1), `generated_at`, `display_timezone`, **`stale_after_s`** (the staleness
threshold, so the web can judge staleness against the current time; optional in the web
contract), **`min_daily_coverage`** (WP-3.4: the complete-day share 0-1 of the indices, so the
web computes the records of a sensor from the same complete days; optional in the web
contract, which falls back to 0.9; the value of `analytics.min_daily_coverage`), then:

- `variables`: `temp_c` (°C), `rh_pct` (%), `precip_mm` (mm) and `battery_v` (V) with labels
  `cs`/`de`/`en` (`sivin.site.labels.VARIABLES`). The web looks labels up by id; extra entries
  do no harm.
- `sensors`: per published sensor `first_t`, `last_t` (first and last sample), `raw_months`
  (UTC months with a raw file) and **`status`** (`active`, `inactive`, `retired`; optional in
  the web contract). A sensor whose build **failed** in this run (its files are those of an
  earlier build) also has **`data_status: "error"`** and **`last_built_at`** (the
  `generated_at` of its last successful build). `status` is not overwritten with `"error"`,
  because it would hide that a sensor is retired.
- `seasons`: the seasons with an indices file.
- `indices`: every registered index with `id`, `unit`, `doc` (`docs/indices/<id>.md`) and
  `label` (`sivin.site.labels.INDEX_LABELS`; an index without a label is shown under its id and
  a warning is logged; a test checks that every registered index has one).

### `sensors.geojson`

The **public projection** of the registry file `paths.sensors_file` (owner decision
2026-10-05: internal notes are not published): the same sensors, keys and order as the
registry, with every sensor's `notes` and every placement's `note` set to `null`. Everything
else is published as is, including `portal_name` (required by the contract), `municipality`,
`track`, `variety`, `status` and the placement history. The text has the canonical form of the
registry file (2-space indentation). The registry file in the repository keeps its notes.

`PublicRegistryWriter` (`sivin.site.site_files`) writes it with
`PublicRegistryProjection` (`sivin.site.public_registry`); `tests/site/test_service.py` builds a
site from a registry whose notes carry marker texts and checks that none of them reaches any
output file.

### `latest.json`

Per sensor the **last valid sample**: both temperature and humidity present and no flag of
`analytics.exclude_mask` (the whole-row rule of §0.5): `t`, `temp_c`, `rh_pct`, `qc` (only
informative flags can be set) and `stale`. A sensor without any valid sample (for example
77799986, off site for its whole export) is left out; the map shows it grey.

**Staleness:** `stale` is `true` when `generated_at − t > site.stale_after_s`, default
**36 h** (129 600 s): the pipeline runs once a day at 06:00 local time (Q5), so a healthy
sensor's last sample is at most about 24 h old; 36 h tolerates one late or failed run before
the map marks a sensor stale (it keeps its temperature colour with a dashed outline,
[web.md](web.md#colours)). A sample exactly 36 h old is not stale. Because `stale` is frozen at
`generated_at`, the manifest also carries `stale_after_s` and the web marks a sample stale when it
is older than that **at the time of viewing** (`SensorCatalog.build`), so a stopped pipeline
shows up as stale too; the build-time `stale` stays for compatibility.

### `series/<id>/raw/<YYYY-MM>.json`

One file per **UTC** calendar month with samples (`2026-07` = `[2026-07-01T00:00Z,
2026-08-01T00:00Z)`, owner decision 2026-10-05). Columns `t`, `temp_c`, `rh_pct`, then the
optional `precip_mm` and `battery_v`, then `qc`. Every sample of the QC'd series is written,
flagged ones included — the web hides them by their `qc` (display mask 311), e.g. off-site
samples carry `PRE_DEPLOYMENT` (32). Values set aside by QC (implausible precipitation) are
`null`. `precip_mm` and `battery_v` are written only for a month in which at least one value is
present (older data and devices without them omit the fields; the web tolerates that).
`precip_total_mm` (the device counter) is not published.

### `series/<id>/daily.json`

`DailyWeather` of the QC'd series, one row per local calendar day (`time.display_timezone`)
from the first to the last sample, days without valid samples included (values `null`,
coverage 0): `date`, `temp_min`, `temp_mean`, `temp_max`, `rh_min`, `rh_mean`, `rh_max`,
`coverage`, then the optional

- `precip_sum_mm` and **`precip_n_samples`** — the daily sum and the number of interval values
  in it. `precip_n_samples` **is published** (decision of WP-3.2): the precipitation sum does
  not follow the temperature/humidity coverage (WP-1.9), so without the count a sum over half a
  day would look like a full day (a full day has about 86 400 s / 1830 s ≈ 47 values). It is an
  optional column of the web contract.
- `battery_min_v`.

Each optional group is written only when some day has a value.

### `events/<id>.json`

`{"sensor_id": ..., "events": [...]}`, written for every published sensor (possibly with an
empty list). QC reports many event kinds; `site.events` selects the published ones. Each keeps
its kind as `type`; `source` is `log`, `detected` or `registry`; `confidence` is 0-1 or `null`;
`detail` is the QC text, except for `off_site`.

**Off-site notes are not published.** By analogy with the owner decision of 2026-10-05 on
registry notes, the `detail` of an `off_site` event is only the **reason category** of the
off-site log entry (`office`, `service`, `transport`, `storage`, `other`), never its free-text
`note` (`SiteEventMapping` with the filter `public_reason` of `sivin.registry.offsite`; a text
that does not start with a known reason gives `detail: null`). The web translates the reason.
Internal outputs keep the full `"<reason>: <note>"`: `data/derived/events/`, the run record
and job summary, and the CLI. `tests/site/test_service.py` writes a marker note into the
off-site log and checks that it reaches no site file but stays in the derived events. (To be
confirmed by the owner.)

| QC event kind | Published by default | Shape | Web |
|---|---|---|---|
| `off_site` (off-site log) | yes | interval, `t_end` = end (exclusive), `null` while open | grey band, data hidden ([web.md](web.md#off-site-periods)) |
| `deployment`, `retrieval` (detector, `enforce` mode only) | yes | point (no `t_end`) | dashed line + marker |
| `step` (step check) | yes | point | dashed line + marker |
| `low_battery` (battery check) | yes | interval, `t_end` = last low reading | amber marker at `t`, label with the end; no data hidden |
| `unlogged_off_site` (detector, advisory) | **no** (opt-in in `site.events`) | interval, `t_end` = end of the indoor-like period | amber marker at `t`, label with the end; no data hidden |
| `unconfirmed_transition` | no | point | — |
| `gap`, `irregular_sampling`, `non_positive_interval`, `precip_out_of_range`, `precip_counter_reset`, `precip_counter_mismatch`, `deployment_mismatch` | no | interval if it has an end | — (stay in `data/derived/events/`) |

A kind added to `site.events` that the web does not know is skipped by the web with a console
warning (it does not reject the file). In the default advisory mode the detector produces no
`deployment`/`retrieval` events; its findings are `unlogged_off_site` warnings — an unconfirmed
guess whose `detail` is an instruction for the owner, so it is not public by default (review of
WP-3.2) and the scheduled run reports it in its job summary instead (WP-4.1).

### `indices/<season>.json`

`season`, `computed_at` (the `generated_at` of the build that wrote the file) and `sensors`:
sensor → index id → `value`, `unit`, `coverage`, `complete`, `class`, **`estimated`** (`true`
when the index uses a proxy, e.g. leaf wetness from humidity) and **`status`** (`"ok"` or
`"no_data"`); `estimated`, `status` and `detail` are optional in the web contract. The index
`details` are not published. A sensor without data in the season window is absent; an index
that failed for a sensor is left out of its entry and reported as a failure (exit code 1).

**Nothing is published that the data do not support** (`sivin.site.indices.index_entry`):

- **coverage 0** (no complete day in the index period, e.g. a sensor off site the whole
  season): `value: null`, `class: null`, `status: "no_data"`, `detail: "no data"` — whatever the
  index returned (the disease models return 0 and `"low"` without data, see the hand-off note of
  WP-3.2);
- a **`class` only for a `complete` result**: a class of a partial heat sum or of a partial risk
  count would be misleading, so an incomplete result keeps its `value` (with `complete: false`
  and its `coverage`) but `class: null`.

**Daily risk block (WP-3.4).** An index that defines a risk level per day
(`IndexResult.daily_levels`: `botrytis_broome`, `powdery_mildew_gt`, `frost`) gets the optional
key **`daily`** in its entry (`sivin.site.indices.daily_block`), unless the entry is
`no_data`:

```jsonc
"powdery_mildew_gt": { "value": 80.0, "unit": "points", …, "status": "ok",
  "daily": { "levels": ["low", "moderate", "high"], "start": "2026-04-01", "end": "2026-10-31",
             "date": ["2026-05-30", "2026-05-31"], "value": [0.0, 60.0], "level": ["low", "high"] } }
```

- `levels`: the possible levels, lowest risk first; `start`/`end`: the index period (local
  dates, inclusive). The web colours by rank (lowest green, highest of three or more red, the
  rest amber) and shows every day of the period, so a day that is not listed is "no data".
- `date`, `value`, `level`: one row per day the index computed (local date, increasing); `value`
  is the index's daily value (`IndexResult.daily`, rounded to 0.01 in the unit of the index);
  a day without enough data has `level: null` **and** `value: null`.
- The levels are only the classes the indices define (no new thresholds):
  - `powdery_mildew_gt`: the class (`low` / `moderate` / `high`, UC IPM) of the index at the end
    of the day; `null` on a day whose temperature coverage is below `min_daily_coverage` (its
    index is only carried over);
  - `frost`: `hard_frost` with hours at or below `hard_frost_c` (−2 °C), else `frost` with hours
    at or below `frost_c` (0 °C), else `none`; only complete days (others are not listed);
  - `botrytis_broome`: with configured `risk_bands` the band of the day's highest infection
    probability (`Y = 0` on a covered day without a wetness period); without bands (the
    default — the literature gives no class limits) `wetness` when an estimated wetness period
    ends on the day and `no_wetness` on a covered day without one. `null` on a day that is
    neither covered (temperature and humidity) nor has a period.
- The daily levels are published for incomplete seasons too: they describe single days, while
  the seasonal `class` stays `null` for an incomplete result.

**Why in `indices/<season>.json`** and not in a new per-sensor file: the change is additive
(`schema_version` stays 1; older web code ignores the key), the web already loads this file for
the season cards, and the incremental build needs no new file kind (the entries are part of the
build state and of the reuse rule). Cost: about 6 KB per risk index, sensor and season, so
about 20 KB per sensor and season; with many sensors a split into
`risk/<season>/<sensor_id>.json` would load less per selection (proposal, not done).

**Seasons:** `--season YEAR` (repeatable) sets them; by default every calendar year (display
time zone) from the first to the last sample of any published sensor. The output holds exactly
these seasons; indices files of other seasons are removed.

## Incremental build

**One-time full rebuild after WP-3.4:** `SITE_OUTPUT_FORMAT` is 2 (the index entries of the
risk indices carry the daily block). It is part of the shared fingerprint, so the first build
after the update rebuilds every sensor. The state itself is still read: a sensor that fails in
that build keeps the files, summary and index entries of its last successful build (an entry
from before WP-3.4 has no `daily` block, which the web tolerates)
(`tests/site/test_service.py::test_output_format_change_keeps_the_files_of_a_failing_sensor`).

The build state `<paths.derived_dir>/site-build-state.json` (outside the published directory)
holds a fingerprint of the shared inputs, the seasons,
and per sensor a fingerprint of its store files (`data/raw/<id>/*`, names and contents), the
SHA-256 of every per-sensor file written, its summary (times, months, latest sample, years), its
index entries, the time of its last successful build and whether it must be retried.

A build

1. ignores the state if `--full` is given, if it is missing, unreadable or of another format,
   or if the **shared inputs** changed: the configuration (every section except `paths` and
   `ingest`), the registry file, the off-site log file, the `sivin` version or the output format
   version (`SITE_OUTPUT_FORMAT`). Then every sensor is rebuilt;
2. **reuses** a sensor whose store fingerprint is unchanged, that did not fail last time (neither
   the sensor nor one of its indices) and whose files are all present
   with their recorded SHA-256 (a deleted or edited output file makes it rebuild) — without
   reading or checking its data;
3. quality-checks and writes the other sensors, computes their indices, and rebuilds every
   sensor when the seasons differ from the last build;
4. writes manifest, public registry, `latest.json` and the indices files on every build
   (`generated_at` changes), but any file only when its bytes change;
5. deletes files under `series/`, `events/` and `indices/` that are no longer produced (removed
   sensors, months or seasons); other files in the directory are never touched.

The result is **byte-identical** to a full build of the same inputs at the same time
(`tests/site/test_service.py::test_incremental_and_full_builds_are_byte_identical`).

**Failures** never remove published data, also not in a full build: a sensor whose QC or build
fails keeps the files, summary and indices of its last successful build (taken from the state
even when the shared inputs changed or `--full` is given), stays in the manifest with
`data_status: "error"` and `last_built_at`, and is retried by every later build. A sensor or
index that failed is never recorded as up to date, so every build retries it and exits with 1
while it keeps failing. A new sensor that fails is not published. Failures are printed; in
`sivin run` they go into the run record. If the output directory cannot be written, `sivin run`
records `site: ...` and goes on.

The state holds only fingerprints, relative paths, summaries and index entries — no paths of the
machine, no credentials. For the incremental build to help, the scheduled workflow (WP-4.1) has
to keep `site/data` and `data/derived/site-build-state.json` between runs; otherwise every run is
a full build, which gives the same files. Each output directory has its own state (above), so a
build with `--out` never touches the state of `site/data`. A failed sensor's earlier files are
reused only if all of them are present, with their SHA-256, in the current output; otherwise it
is left out of the manifest with a warning (the manifest never lists files that do not exist).

## Cross-language contract test

`web/tests/fixtures/python-site/` is produced by the Python pipeline: `sivin run --skip-fetch`
in a temporary project with the repository's registry and off-site log, the trimmed **real**
export of 77799986 (public by owner decision; off site for the whole export) and a
**synthetic** 4-day export of 77678271 across the May/June 2026 month boundary, `generated_at`
fixed to 2026-10-05T04:00:00Z.

- `tests/e2e/test_site.py` rebuilds it and fails when the committed copy differs.
- `web/tests/pythonSite.test.ts` reads every file through the web's validators (no
  `ContractError`, no warning) and the `DataClient` (raw ranges, daily, events, indices) and
  checks the values.

Regenerate after a change of the output (and bump `SITE_OUTPUT_FORMAT` in
`src/sivin/app/site.py` so existing sites are rebuilt in full; WP-3.4 raised it to 2 for the daily
risk block):

```bash
.venv/bin/python -m tests.site.python_site
```

## Configuration (`site`)

| Key | Default | Meaning |
|---|---|---|
| `site.stale_after_s` | `129600.0` | staleness threshold of `latest.json` in seconds (36 h) |
| `site.events` | `off_site, deployment, retrieval, step, low_battery` | published QC event kinds (`unlogged_off_site` opt-in) |

The output directory is `<paths.site_dir>/data`. Reference: [configuration.md](configuration.md).

## Limitations

- Only the trimmed real export of one sensor exists (off site all the time), so the site was
  never built from real vineyard data; the synthetic sensor stands in.
- Large stores: a reused sensor costs one read of its store files (fingerprint) and of its
  output files (SHA-256); a rebuilt sensor is quality-checked over its whole record.
- `sivin run --sensor X` still builds the site of every published sensor (the others are
  reused when unchanged).
