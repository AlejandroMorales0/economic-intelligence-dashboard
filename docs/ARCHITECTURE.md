# Architecture

## Implemented locally

```text
FRED observations API
        |
Python CLI -> paginated HTTP client -> validation and normalization
        |                                  |
data/local/raw/fred/<series>/<run-id>.json  data/local/processed/<series>.json
                                           |
                          Python read API (127.0.0.1:8000)
                                           |
                             Vite /api development proxy
                                           |
                        React dashboard (127.0.0.1:5173)
```

Python 3.11+ is the initial runtime. Standard-library HTTP and JSON keep the ingestion scaffold runnable without dependency installation. `data/indicators.yaml` records catalog metadata; implemented runtime contracts in `catalog.py` support UNRATE, CPIAUCSL, FEDFUNDS, and GDPC1 plus locally derived inflation and GDP growth identifiers. Source and derived-series registries supply actual units, frequencies, seasonal adjustments, transformation metadata, validation rules, and CLI shortcuts. Planned YAML entries are not dynamically executed.

The local read API uses a standard-library `ThreadingHTTPServer`, bound to loopback. `GET /api/series/UNRATE` validates and reads the processed snapshot on each request. Optional `start` and `end` parameters are inclusive ISO dates; unknown or duplicate parameters are rejected. Responses expose public metadata, coverage, filter scope, counts, and observations, excluding internal paths and ingestion identifiers. The API never calls FRED and requires no key. `GET /api/health` checks server availability only. JSON errors distinguish invalid requests, absent data, and corrupt snapshots; responses disable caching so reloads can see revisions. This is a development server, not a production HTTP runtime.

The React/TypeScript frontend uses Vite, Tailwind, and Recharts. Vite proxies `/api` to `127.0.0.1:8000` during development and local production preview; no CORS configuration or frontend credential is needed. The frontend fetches the whole stored series, validates it, and applies date filters locally to the chart, latest-in-range rate, counts, and accessible observation table. Presets are anchored to the latest saved month. Time-based horizontal positioning preserves date spacing; straight line segments avoid invented smoothed values, and missing observations break the line. Source dates use UTC month formatting; retrieval timestamps include the viewer's timezone. Reload retrieves the saved snapshot, never upstream data. A hosted API URL/proxy will be defined during deployment implementation.

The client requests ascending observations with original units and no frequency transformation. Network requests use a timeout and bounded retry/backoff for HTTP 429, HTTP 5xx, and connection failures. Authentication and other client errors fail immediately. Error output excludes request URLs and API credentials.

Each successful fetch produces a raw archive with all original response pages and a chart-ready latest snapshot. Normalization validates dates, numeric values, realtime fields, duplicate dates, date bounds, and the unemployment rate's 0–100 percent domain. FRED's `.` sentinel becomes JSON `null`. Writes use temporary files and atomic replacement; failed retrieval or validation does not replace the previous snapshot. Raw archival and snapshot publication are separate writes, not a cross-file transaction.

Snapshot contract (shape example only, not real economic data):

```json
{
  "schema_version": 1,
  "series_id": "UNRATE",
  "source": "FRED",
  "source_url": "https://fred.stlouisfed.org/series/UNRATE",
  "title": "Unemployment Rate",
  "units": "Percent",
  "frequency": "Monthly",
  "seasonal_adjustment": "Seasonally Adjusted",
  "retrieved_at": "2026-01-01T00:00:00+00:00",
  "requested_start": "2000-01-01",
  "requested_end": null,
  "observations": [
    {"date": "2000-01-01", "value": null, "realtime_start": "2026-01-01", "realtime_end": "2026-01-01"}
  ]
}
```

Observation dates identify periods, not publication dates. Realtime fields describe the returned FRED data version; preserving them does not implement a full vintage history. Re-runs replace the latest snapshot, accommodating revisions. Concurrent writers are outside the local scaffold's scope.

The Lambda entry point invokes the same ingestion service with local filesystem storage. It defaults to `/tmp/economic-dashboard`, which is ephemeral. It is a handler scaffold only; durable S3/DSQL adapters and deployment packaging remain to be implemented.

## CPI and derived inflation

The shared FRED client accepts implemented raw series IDs and retrieves original units. CPI ingestion fetches from the first day of the same month one year before the requested display start. It stores raw pages and a normalized CPIAUCSL index snapshot in its own source/series path. CPI normalization requires positive finite index values; the unemployment-specific 0–100 check stays scoped to UNRATE. Monthly observations must use the first day of the month.

The CPI snapshot records `requested_start` (actual fetch start), `display_start` (requested chart start), and optional `requested_end`. `GET /api/series/CPIAUCSL` exposes the stored index and lookback; `GET /api/series/CPIAUCSL_YOY` derives the year-over-year rate from that same index before applying date filters. This avoids independently published index and derived snapshots getting out of sync. Both routes retain source attribution and retrieval time, and the derived route adds `source_series_id` and transformation metadata. Source revision fields are retained for the current observation; they do not establish a complete historical vintage.

`analytics.py` uses `(current / same-month-prior-year - 1) * 100`, without rounding stored/source values. It emits a monthly spine from the display start through available CPI history within the requested end. Missing current values, absent current months, and missing/absent prior values yield nulls. Rates may be negative; the frontend uses a scale that includes negative values and marks zero. Missing comparisons never become zero or use the twelfth previous row. The formula and seasonally adjusted input appear beside the chart.

Frontend overview loading requests each configured series endpoint independently and caches the responses. Domain navigation reuses that data and resets the range when switching. Original-unit CPI remains accessible through the API; the Inflation view plots only its derived percentage, avoiding index/rate ambiguity. The Lambda scaffold remains scoped to UNRATE; this slice introduces no AWS behavior.

## Interest rates and reusable indicator views

FEDFUNDS uses the shared HTTP client, original-unit normalization, archival, snapshot publication, and read API without applying CPI's lookback or calculation. Its snapshot is `processed/FEDFUNDS.json`, and its read route is `/api/series/FEDFUNDS`. It retains Percent, Monthly, and Not Seasonally Adjusted metadata. Numeric validation accepts finite rates, including zero, independently of unemployment bounds and positive CPI-index requirements. Reads do not contact FRED. Existing unemployment and CPI snapshot metadata remains compatible.

The frontend registry in `series.ts` supplies each indicator's title, tab name, source, units, frequency, seasonal adjustment, precision, validation bounds, notes, and color. FEDFUNDS has two-decimal formatting and explains the effective-rate/monthly-average definition and its distinction from a target range. Both chart sizes use a domain that can include negative values. `useSeriesCollection.ts` provides an independent state and cancelable request for every registry entry; reload targets one selected indicator or all overview indicators. Aborted or superseded requests cannot overwrite a newer response. Navigation and keyboard wraparound use registry order instead of assuming exactly two indicators. This is still an explicit, bounded registry, not automatic support for arbitrary FRED series or frequencies.

## Quarterly GDP and growth

GDPC1 adds a quarterly source while keeping the shared original-unit FRED client and storage layout. Normalization checks that quarterly dates fall on January 1, April 1, July 1, or October 1. Its positive finite levels retain Billions of Chained 2017 Dollars and Seasonally Adjusted Annual Rate metadata. Ingestion fetches from the same quarter one year before the requested display period and validates the three growth calculations before publishing a single source snapshot.

The read API resolves derived identifiers to their source through `catalog.py`. For GDP, it validates the lookback and returns either a quarterly level timeline or locally derived growth, omitting warmup observations. `quarterly_levels()` inserts nulls for absent quarters inside the output period; `gdp_growth()` matches preceding or year-earlier quarter dates. QoQ uses `(current/prior - 1)*100`; annualized QoQ uses `((current/prior)**4 - 1)*100`; YoY compares four quarters earlier without exponentiation. Missing or null input values produce null growth. Invalid nonpositive levels, nonfinite results, overflow, and precision underflow fail clearly. Filtering follows derivation so comparisons remain available for the first returned period. No derived GDP files are independently stored.

The frontend registry adds a dollar-valued GDP level and a grouped GDP growth view. Five overview tiles map to seven loaded series, including the three growth calculations. Growth modes share one navigation tab and preserve the date range when switched. GDP detail reloads refresh all four views of the source. Formatting distinguishes billions in level values and trillions on the level axis from percentages in growth views. Quarter-aware labels and explicit quarter-date ticks avoid monthly interpretation; presets step in quarters and custom filters retain inclusive date semantics. Source metadata and retrieval time remain visible. This is display and calculation support for quarterly data, not automatic alignment or resampling across monthly and quarterly series.

## Planned AWS design

```mermaid
flowchart LR
    E[EventBridge schedule] --> I[Python ingestion Lambda]
    F[FRED] --> I
    T[Treasury Fiscal Data] --> I
    I --> S[S3 raw archives]
    I --> D[Aurora DSQL normalized observations]
    D --> A[Python read API Lambda]
    A --> G[HTTP API gateway]
    G --> U[React / TypeScript dashboard]
    W[S3 frontend assets] --> C[CloudFront]
    C --> U
```

API Gateway is a proposed HTTP boundary, additional to the initial stack. Confirm its configuration during the API milestone. Prefer one ingestion path per source and reusable normalization/storage interfaces. A proposed latest-observation key is `(source, series_id, observation_date)`; ingestion runs track retrieval time and raw archive references. Schema, DSQL SQL compatibility, authentication, and transaction behavior must be verified before selecting an upsert strategy.

Frontend: Vite, React, TypeScript, Tailwind, and Recharts are implemented locally. The local API contract provides series metadata, observations, date filters, and retrieval information; a production API adapter is still required. Python analytics will compute explicitly documented transformations rather than mixing series units or frequencies implicitly.

Terraform will define cloud infrastructure. GitHub Actions will run tests and validation, then later use AWS OIDC for authorized deployments. Store FRED credentials server-side in an appropriate AWS secret store; scope IAM access to necessary data and services. Add CloudWatch logging, failed-ingestion alerts, and freshness checks before scheduled operation. Source release dates and retrieval timestamps are separate freshness signals.

No Terraform resources, AWS connections, database migrations, or deployment workflows are created in this foundation.
