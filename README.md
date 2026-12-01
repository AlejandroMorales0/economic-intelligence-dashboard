# U.S. Economic Intelligence Dashboard

A portfolio project for understanding national U.S. economic conditions across growth, inflation, labor, interest rates, and fiscal health using FRED and U.S. Treasury Fiscal Data.

## Current status

Four vertical slices work locally: unemployment (`UNRATE`), CPI inflation derived from `CPIAUCSL`, the federal funds effective rate (`FEDFUNDS`), and quarterly real GDP (`GDPC1`) with growth calculations. All retain raw responses, normalize data, serve stored observations through a Python read API, and display interactive React charts. The database and AWS infrastructure remain planned; no AWS resources have been deployed.

## Local setup

Requires Python 3.11 or newer. The initial backend uses the standard library and has no runtime dependencies.

```sh
python3 -m venv .venv
source .venv/bin/activate
cp .env.example .env
```

Get a [FRED API key](https://fred.stlouisfed.org/docs/api/api_key.html) and set `FRED_API_KEY` in `.env`. Keep the key on the backend. Load the trusted local environment file, then run from the repository root:

```sh
set -a
source .env
set +a
PYTHONPATH=backend/src python -m economic_dashboard ingest-unrate --start 2000-01-01
```

`.env` is not loaded automatically. An exported environment variable works too. Optional `--end YYYY-MM-DD` bounds the requested interval. Defaults are configured through `.env.example`.

If a python.org macOS installation reports a TLS certificate verification failure, run `Install Certificates.command` from its Python folder in `/Applications` (for example, `/Applications/Python 3.11/Install Certificates.command`) and retry. This installs the certificate bundle used by that Python installation, including virtual environments based on it. See [Python's macOS setup instructions](https://docs.python.org/3/using/mac.html).

Generated files under `data/local/` are ignored by Git:

- `raw/fred/UNRATE/<run-id>.json`: original response pages plus retrieval provenance (no API key).
- `processed/UNRATE.json`: latest normalized snapshot, ordered by observation date; missing values are `null`.

Re-running refreshes the snapshot rather than appending duplicate observations. FRED revisions replace previously retrieved values; this is a latest-data view, not a historical vintage database. A failed request or invalid response leaves the existing processed snapshot intact.

## Ingest CPI and calculate inflation

After loading `.env` as above, run from the repository root:

```sh
PYTHONPATH=backend/src python -m economic_dashboard ingest-cpi --start 2000-01-01
```

The reusable command `ingest --series CPIAUCSL --start 2000-01-01` does the same job; `ingest --series UNRATE` supports unemployment too. Existing `ingest-unrate` commands continue to work.

CPI ingestion automatically fetches from January 1999 for a January 2000 display start. The raw archive is under `data/local/raw/fred/CPIAUCSL/`; the normalized original-unit index is stored in `data/local/processed/CPIAUCSL.json`, including the lookback. `requested_start` records the actual fetch start; `display_start` records the requested chart start. Optional `--end` remains inclusive.

The read API computes `CPIAUCSL_YOY` from that single CPI snapshot before applying API date filters:

```text
Inflation (%) = (CPI this month / CPI in the same month one year earlier - 1) × 100
```

The calculation matches dates, not row positions. Missing current/prior observations produce `null`; an absent current month inside the display period is represented as a null observation to keep a chart gap. CPI values must be positive; inflation can be negative. The derived series keeps full precision until display, which rounds to one decimal place. A derived snapshot is not independently persisted, so its values and source index cannot drift between refreshes.

`CPIAUCSL` is seasonally adjusted, monthly, and measured in Index 1982-1984=100. This derived rate can differ from the commonly reported headline rate based on unadjusted CPI. See [FRED's CPI metadata](https://fred.stlouisfed.org/series/CPIAUCSL).

## Ingest interest rates

After loading `.env`, run from the repository root:

```sh
PYTHONPATH=backend/src python -m economic_dashboard ingest-fedfunds --start 2000-01-01
```

The equivalent reusable command is `ingest --series FEDFUNDS --start 2000-01-01`. Optional `--end` and `--data-dir` work as for the existing series. FEDFUNDS fetches exactly the requested interval without CPI's extra lookback.

The raw archive is saved under `data/local/raw/fred/FEDFUNDS/`; the normalized snapshot is `data/local/processed/FEDFUNDS.json`. As with other series, a successful refresh replaces the snapshot, retains a new raw archive, and leaves the previous snapshot intact on fetch or validation failure.

FEDFUNDS is the monthly average of daily effective federal funds rates, in percent and **not seasonally adjusted**. It is distinct from the Federal Reserve's target range. Source: [FRED's FEDFUNDS metadata](https://fred.stlouisfed.org/series/FEDFUNDS), provided by the Board of Governors of the Federal Reserve System (US). The UI displays two decimal places; source precision is preserved in storage and API responses. Zero values remain zero; missing values remain null. Validation accepts finite rates without imposing CPI's positive-index rule or unemployment's 0–100 bound.

## Ingest quarterly real GDP

After loading `.env`, run from the repository root:

```sh
PYTHONPATH=backend/src python -m economic_dashboard ingest-gdp --start 2000-01-01
```

`ingest --series GDPC1 --start 2000-01-01` is equivalent. The client requests original observations without frequency conversion. GDP normalization accepts only quarter-start dates: January 1, April 1, July 1, and October 1. Ingestion fetches four extra quarters (January 1999 for a January 2000 display start) to support all growth comparisons from the first displayed quarter. For a mid-quarter start, the lookback begins a year before that quarter's start, and output excludes quarter-start dates before the requested start.

Raw archives are under `data/local/raw/fred/GDPC1/`; the normalized level snapshot is `data/local/processed/GDPC1.json`. Its `requested_start` records the actual fetch start, and `display_start` records the requested view start. Positive finite levels, original precision, source metadata, and retrieval time are preserved. API responses for GDP level and growth omit the warmup period. An absent quarter inside the output range becomes a null observation so the chart keeps a gap.

The **GDP level** tile shows inflation-adjusted output in billions of chained 2017 dollars, at a seasonally adjusted annual rate (SAAR). Values marked `$…B` use billions; chart ticks marked `$…T` use trillions. A level is not a growth percentage, and the source's annual-rate level is not multiplied by four again. See [FRED's GDPC1 metadata](https://fred.stlouisfed.org/series/GDPC1).

The separate **GDP growth** tile defaults to annualized quarter-over-quarter growth. Its detail view has three calculations:

| Calculation | Formula | Meaning |
| --- | --- | --- |
| Quarter-over-quarter | `(GDP_t / GDP_previous_quarter - 1) * 100` | Actual change over one quarter |
| Annualized quarter-over-quarter | `((GDP_t / GDP_previous_quarter) ** 4 - 1) * 100` | Extrapolate one quarter's pace over four quarters |
| Year-over-year | `(GDP_t / GDP_same_quarter_last_year - 1) * 100` | Actual change from the same quarter a year earlier |

Annualization and year-over-year growth are different measures. The annualized formula follows the compound-growth approach described by [BEA](https://www.bea.gov/help/faq/463). All growth is calculated locally from the stored GDPC1 snapshot before date filtering, using exact quarter matches rather than row offsets. Missing current or comparison quarters stay null; negative growth and zero growth are preserved. Source precision is retained until display; small differences from published growth can occur because the source level series is rounded and revised.

Quarter labels, tooltips, tables, and coverage use `Q1 2026`-style periods. A 1Y preset includes four quarters, anchored to the latest saved quarter. Custom date filters are inclusive and apply to quarter-start dates: a February start excludes the January record. Switching growth calculations preserves the selected date range. Reloading any GDP detail refreshes the level and all three growth measures together; the measures are derived from a single saved level snapshot, not separately persisted files.

## Run the dashboard

Use Node.js 22 LTS (22.12+) or 24 LTS and npm in addition to Python. Check `node --version` and select your current Node installation before running npm; older system installations will not run Vite. From the repository root, start the read API in one terminal:

```sh
source .venv/bin/activate
PYTHONPATH=backend/src python -m economic_dashboard serve
```

In a second terminal, start the frontend:

```sh
cd frontend
npm ci
npm run dev
```

If you use nvm, `frontend/.nvmrc` selects Node 22: run `nvm install` and `nvm use` from `frontend/` before npm commands. No default Node installation is changed by the project itself.

Open **http://127.0.0.1:5173**. The API listens on `127.0.0.1:8000`; Vite proxies `/api` to it. Both servers bind to loopback for local use. Run all backend commands from the repository root so the default `data/local` path resolves correctly. If ingestion uses another data directory, pass the same directory with `serve --data-dir PATH` (or load `.env` in that terminal).

Use the **Dark mode / Light mode** button in the header to switch themes. The initial theme follows your device preference, and an explicit selection is remembered in this browser. All charts, tooltips, tables, and date controls follow the selected theme.

The home page shows five tiles: **Unemployment**, **Inflation**, **Federal funds effective rate**, **Real GDP level**, and **Real GDP growth, annualized QoQ**. Each shows its latest numeric value, up to five years of chart history, source, and retrieval date. Click a tile (or focus it and press Enter) to open its large chart with date filters, methodology, and an observation table. **Back to overview** returns to the tiles and restores keyboard focus. Detail tabs match these views, while a calculation selector groups the three GDP growth measures under one tile and tab. Arrow keys wrap across tabs; Home/End select the first/last. All series load independently and remain cached when navigating, so a missing snapshot does not hide healthy tiles.

The read API needs no FRED key. Each view shows saved data only: run ingestion again, then click **Reload saved data** to see a new snapshot. On the overview, reload refreshes every configured series; in a detail view, it refreshes the selected source family (all four GDP views together, one series for other domains). Reload does not fetch FRED. Date presets end at the latest saved observation; custom date filters are inclusive. The latest-value card and observation table follow the selected range. Retrieval time and overall dataset coverage describe the saved snapshot and remain visible across filters. Missing values stay null and break the chart line. Switching domains resets date filters to that domain's available range. Missing snapshots show the corresponding ingestion command and leave other indicators available. Restart the Python server after code changes to load new routes; reloading the frontend alone does not reload Python modules.

Read API routes:

- `GET /api/health`: server health (does not imply data availability).
- `GET /api/series/UNRATE`: metadata and saved observations.
- `GET /api/series/UNRATE?start=2020-01-01&end=2024-12-31`: inclusive date filtering.
- `GET /api/series/CPIAUCSL`: original-unit CPI index, including the stored lookback.
- `GET /api/series/CPIAUCSL_YOY`: separately labeled derived inflation with its formula and source-series identity.
- `GET /api/series/FEDFUNDS`: monthly federal funds effective rates, with the same inclusive date-filter parameters.
- `GET /api/series/GDPC1`: real GDP level in billions of chained 2017 dollars, omitting the stored lookback.
- `GET /api/series/GDPC1_QOQ`: locally calculated quarter-over-quarter growth, not annualized.
- `GET /api/series/GDPC1_QOQ_ANNUALIZED`: locally calculated annualized quarter-over-quarter growth.
- `GET /api/series/GDPC1_YOY`: locally calculated change from the same quarter a year earlier.

All series routes accept the same optional `start` and `end` filters. Derived growth identifiers are local, not FRED series IDs; their source links point to CPIAUCSL or GDPC1. The API validates the corresponding stored snapshot and computes derived values on each read; it never calls FRED.

Errors return JSON with an `error.code` and `error.message`: invalid queries return 400, missing snapshots or routes return 404, and corrupt/unreadable snapshots return 503. There are no ingestion or filesystem browsing endpoints. The standard-library HTTP server is for local development; a production API adapter is a later milestone.

## Verification

Run the offline test suite:

```sh
PYTHONPATH=backend/src python -m unittest discover -s backend/tests -v
```

Frontend tests and production build:

```sh
cd frontend
npm test
npm run build
```

`npm run preview` serves the build at the same frontend address and proxies to the running read API. The deployed frontend/API boundary will be configured in a later infrastructure phase. Frontend tests use synthetic fixtures; the running app always uses the saved API snapshot.

`frontend/.npmrc` avoids an npm 9/11 crash when resolving optional Vitest browser-provider peers. Required runtime and test dependencies are declared explicitly; keep this setting when regenerating the lockfile or running `npm ci`.

Frontend indicator definitions in `frontend/src/series.ts` control tile/tab order, expected units and adjustment, source labels, formatting precision, validation bounds, explanatory notes, and theme colors. `useSeriesCollection.ts` independently loads and caches every configured indicator, handles reloads/timeouts, and prevents canceled requests from replacing fresh data. Backend `catalog.py` defines source metadata, numeric validation rules, and ingestion shortcuts. Adding a future series still requires verified backend and frontend definitions plus tests; `data/indicators.yaml` remains documentation rather than executable configuration.

## Repository layout

```text
backend/src/economic_dashboard/  Catalog, ingestion, analytics, read API, CLI, Lambda entry point
backend/tests/                  Offline ingestion and API tests
frontend/                      React, TypeScript, Vite, Tailwind, Recharts
data/indicators.yaml            Indicator catalog and implementation status
docs/MVP.md                     Scope, milestones, and acceptance criteria
docs/ARCHITECTURE.md            Local design and planned AWS architecture
```

Implemented stack: React, TypeScript, Vite, Tailwind, Recharts, and Python. Planned: additional analytics; AWS Lambda, EventBridge, S3, CloudFront, Aurora DSQL; Terraform and GitHub Actions.

See [MVP scope](docs/MVP.md) and [architecture](docs/ARCHITECTURE.md). Source references: [FRED observations API](https://fred.stlouisfed.org/docs/api/fred/series_observations.html), [UNRATE metadata](https://fred.stlouisfed.org/series/UNRATE), and [Treasury Fiscal Data API](https://fiscaldata.treasury.gov/api-documentation/).
