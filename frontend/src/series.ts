export type Observation = {
  date: string
  value: number | null
  realtime_start: string | null
  realtime_end: string | null
}

export type Series = {
  schema_version: number
  series_id: string
  title: string
  source: string
  source_url: string
  units: string
  frequency: string
  seasonal_adjustment: string
  retrieved_at: string
  available_start: string | null
  available_end: string | null
  observations: Observation[]
  source_series_id?: string
  transformation?: { kind: string; lag_months?: number; lag_quarters?: number; annualization_factor?: number; formula: string }
}

export type SeriesView = {
  domain: string; tabLabel: string; title: string; chartTitle: string; label: string
  loading: string; sourceId: string; sourceName: string; units: string; frequency: string
  seasonalAdjustment: string; subtitle: string; legend: string
  precision: number; tone: 'violet' | 'cyan' | 'amber' | 'emerald' | 'rose'; showZeroLine: boolean
  overview?: boolean; group?: string; modeLabel?: string; latestLabel?: string
  valueStyle?: 'currency-billions'
  minimum?: number; maximum?: number; exclusiveMinimum?: number
  derivation?: { kind: string; lagMonths?: number; lagQuarters?: number; annualizationFactor?: number; formula: string }
  note?: { label: string; formula?: string; description: string }
}

const gdpSource = {
  domain: 'Growth', sourceId: 'GDPC1', sourceName: 'U.S. Bureau of Economic Analysis',
  frequency: 'Quarterly',
} as const

const gdpGrowth = {
  ...gdpSource, group: 'gdp-growth', units: 'Percent', precision: 1,
  tone: 'rose', showZeroLine: true, exclusiveMinimum: -100,
} as const

export const views = {
  UNRATE: {
    domain: 'Labor market', tabLabel: 'Labor', title: 'Unemployment rate', chartTitle: 'Unemployment over time',
    label: 'Unemployment rate', loading: 'unemployment', sourceId: 'UNRATE', sourceName: 'U.S. Bureau of Labor Statistics',
    units: 'Percent', frequency: 'Monthly', seasonalAdjustment: 'Seasonally Adjusted',
    subtitle: 'Monthly · percent · seasonally adjusted', legend: 'UNRATE · Unemployment rate',
    precision: 1, tone: 'violet', showZeroLine: false, minimum: 0, maximum: 100,
  },
  CPIAUCSL_YOY: {
    domain: 'Inflation', tabLabel: 'Inflation', title: 'CPI inflation, year over year', chartTitle: 'Inflation over time',
    label: 'Inflation (YoY)', loading: 'inflation', sourceId: 'CPIAUCSL', sourceName: 'U.S. Bureau of Labor Statistics',
    units: 'Percent', frequency: 'Monthly', seasonalAdjustment: 'Seasonally Adjusted',
    subtitle: 'Year-over-year change · seasonally adjusted CPI input', legend: 'CPIAUCSL · Year-over-year change',
    precision: 1, tone: 'cyan', showZeroLine: true, exclusiveMinimum: -100,
    derivation: { kind: 'year_over_year', lagMonths: 12,
      formula: '(CPI this month / CPI in the same month one year earlier - 1) * 100' },
    note: { label: 'Year-over-year change', formula: '(CPI this month / CPI in the same month one year earlier − 1) × 100.',
      description: 'Calculated from seasonally adjusted CPIAUCSL. This can differ from the commonly reported inflation rate based on unadjusted CPI. Missing current or comparison months produce gaps.' },
  },
  FEDFUNDS: {
    domain: 'Interest rates', tabLabel: 'Interest rates', title: 'Federal funds effective rate', chartTitle: 'Federal funds rate over time',
    label: 'Federal funds effective rate', loading: 'interest-rate', sourceId: 'FEDFUNDS',
    sourceName: 'Board of Governors of the Federal Reserve System (US)',
    units: 'Percent', frequency: 'Monthly', seasonalAdjustment: 'Not Seasonally Adjusted',
    subtitle: 'Monthly average · percent · not seasonally adjusted', legend: 'FEDFUNDS · Effective rate',
    precision: 2, tone: 'amber', showZeroLine: true,
    note: { label: 'Monthly effective rate',
      description: 'Average of daily effective federal funds rates. This is the observed overnight lending rate, not the Federal Reserve’s target range.' },
  },
  GDPC1: {
    ...gdpSource, tabLabel: 'GDP level', title: 'Real GDP level', chartTitle: 'Real GDP over time',
    label: 'Real GDP level', loading: 'real GDP', units: 'Billions of Chained 2017 Dollars',
    seasonalAdjustment: 'Seasonally Adjusted Annual Rate',
    subtitle: 'Quarterly · billions of chained 2017 dollars · SAAR', legend: 'GDPC1 · Real GDP level',
    precision: 1, tone: 'emerald', showZeroLine: false, exclusiveMinimum: 0, valueStyle: 'currency-billions',
    latestLabel: 'Latest level in selected range',
    note: { label: 'Inflation-adjusted GDP level',
      description: 'Measured in billions of chained 2017 dollars at a seasonally adjusted annual rate (SAAR). This is the level of output, not its growth rate. Axis labels use trillions of dollars ($T); values marked B are billions.' },
  },
  GDPC1_QOQ_ANNUALIZED: {
    ...gdpGrowth, tabLabel: 'GDP growth', title: 'Real GDP growth, annualized QoQ', chartTitle: 'Annualized quarterly GDP growth',
    label: 'GDP growth (annualized QoQ)', loading: 'GDP growth', modeLabel: 'Annualized quarter-over-quarter',
    seasonalAdjustment: 'Seasonally Adjusted Annual Rate',
    subtitle: 'Quarterly · percent change from preceding quarter, annualized', legend: 'GDPC1 · Annualized QoQ growth',
    derivation: { kind: 'quarter_over_quarter_annualized', lagQuarters: 1, annualizationFactor: 4,
      formula: '((GDP this quarter / GDP in the preceding quarter) ** 4 - 1) * 100' },
    note: { label: 'Annualized quarter-over-quarter growth', formula: '((GDP this quarter / GDP in the preceding quarter)⁴ − 1) × 100.',
      description: 'Extrapolates the change from the preceding quarter over four quarters. It is not the actual change over the past year. Calculated from GDPC1 levels; missing comparison quarters produce gaps.' },
  },
  GDPC1_QOQ: {
    ...gdpGrowth, overview: false, tabLabel: 'GDP growth', title: 'Real GDP growth, quarter over quarter', chartTitle: 'Quarter-over-quarter GDP growth',
    label: 'GDP growth (QoQ)', loading: 'GDP growth', modeLabel: 'Quarter-over-quarter', precision: 2,
    seasonalAdjustment: 'Seasonally Adjusted', subtitle: 'Quarterly · percent change from preceding quarter, not annualized',
    legend: 'GDPC1 · QoQ growth',
    derivation: { kind: 'quarter_over_quarter', lagQuarters: 1, annualizationFactor: 1,
      formula: '(GDP this quarter / GDP in the preceding quarter - 1) * 100' },
    note: { label: 'Quarter-over-quarter growth', formula: '(GDP this quarter / GDP in the preceding quarter − 1) × 100.',
      description: 'The actual change from the immediately preceding quarter, without annualization. Calculated from seasonally adjusted GDPC1 levels; missing comparison quarters produce gaps.' },
  },
  GDPC1_YOY: {
    ...gdpGrowth, overview: false, tabLabel: 'GDP growth', title: 'Real GDP growth, year over year', chartTitle: 'Year-over-year GDP growth',
    label: 'GDP growth (YoY)', loading: 'GDP growth', modeLabel: 'Year-over-year',
    seasonalAdjustment: 'Seasonally Adjusted', subtitle: 'Quarterly · percent change from same quarter one year earlier',
    legend: 'GDPC1 · YoY growth',
    derivation: { kind: 'year_over_year', lagQuarters: 4, annualizationFactor: 1,
      formula: '(GDP this quarter / GDP in the same quarter one year earlier - 1) * 100' },
    note: { label: 'Year-over-year growth', formula: '(GDP this quarter / GDP in the same quarter one year earlier − 1) × 100.',
      description: 'Compares the same quarter across two years. This is distinct from extrapolating a single quarter’s growth. Calculated from seasonally adjusted GDPC1 levels; missing comparison quarters produce gaps.' },
  },
} as const satisfies Record<string, SeriesView>
export type ChartSeriesId = keyof typeof views
export const indicatorIds = Object.keys(views) as ChartSeriesId[]
export const overviewIds = indicatorIds.filter(id => (views[id] as SeriesView).overview !== false)

export function navigationId(id: ChartSeriesId): ChartSeriesId {
  const group = (views[id] as SeriesView).group
  return group ? overviewIds.find(candidate => (views[candidate] as SeriesView).group === group) ?? id : id
}

export function relatedIndicators(id: ChartSeriesId): ChartSeriesId[] {
  return indicatorIds.filter(candidate => views[candidate].sourceId === views[id].sourceId)
}

export function formatValue(value: number, indicator: ChartSeriesId): string {
  const view = views[indicator]
  if ('valueStyle' in view && view.valueStyle === 'currency-billions') {
    return `$${value.toLocaleString('en-US', { minimumFractionDigits: view.precision, maximumFractionDigits: view.precision })}B`
  }
  return `${value.toFixed(view.precision)}${view.units === 'Percent' ? '%' : ` ${view.units}`}`
}

export function formatAxisValue(value: number, units: string): string {
  if (units === 'Billions of Chained 2017 Dollars') return `$${(value / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })}T`
  return units === 'Percent' ? `${value}%` : value.toLocaleString('en-US')
}

export function chartMinimum(minimum: number): number {
  return Math.min(0, Math.floor(minimum))
}

export function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
}

export function parseSeries(value: unknown, expectedId: ChartSeriesId = 'UNRATE'): Series {
  const data = value as Series | null
  const view: SeriesView = views[expectedId]
  if (!data || data.schema_version !== 1 || data.series_id !== expectedId ||
      data.units !== view.units || data.frequency !== view.frequency ||
      data.source !== 'FRED' || data.source_url !== `https://fred.stlouisfed.org/series/${view.sourceId}` ||
      typeof data.title !== 'string' || data.seasonal_adjustment !== view.seasonalAdjustment ||
      typeof data.retrieved_at !== 'string' || !Number.isFinite(Date.parse(data.retrieved_at)) ||
      !Array.isArray(data.observations)) throw new Error('The saved series has an unexpected format. Run ingestion again.')
  if (view.derivation && (data.source_series_id !== view.sourceId ||
      data.transformation?.kind !== view.derivation.kind || data.transformation.lag_months !== view.derivation.lagMonths ||
      data.transformation.lag_quarters !== view.derivation.lagQuarters ||
      data.transformation.annualization_factor !== view.derivation.annualizationFactor ||
      data.transformation.formula !== view.derivation.formula)) {
    throw new Error('The calculation metadata is invalid. Run ingestion again.')
  }
  let previous = ''
  for (const row of data.observations) {
    if (!row || typeof row.date !== 'string' || !isDate(row.date) || row.date <= previous ||
        (view.frequency === 'Quarterly' && (!['01', '04', '07', '10'].includes(row.date.slice(5, 7)) || row.date.slice(8) !== '01')) ||
        !(row.value === null || (typeof row.value === 'number' && Number.isFinite(row.value) &&
          (view.minimum === undefined || row.value >= view.minimum) &&
          (view.maximum === undefined || row.value <= view.maximum) &&
          (view.exclusiveMinimum === undefined || row.value > view.exclusiveMinimum)))) {
      throw new Error('The saved observations are invalid. Run ingestion again.')
    }
    previous = row.date
  }
  if (data.available_start !== (data.observations[0]?.date ?? null) ||
      data.available_end !== (data.observations.at(-1)?.date ?? null)) {
    throw new Error('The saved series coverage is inconsistent. Run ingestion again.')
  }
  return data
}

export function filterRows(rows: Observation[], start: string, end: string): Observation[] {
  return rows.filter(row => (!start || row.date >= start) && (!end || row.date <= end))
}

export function presetStart(end: string, years: number, frequency: string = 'Monthly'): string {
  const date = new Date(`${end}T00:00:00Z`)
  date.setUTCFullYear(date.getUTCFullYear() - years)
  date.setUTCMonth(date.getUTCMonth() + (frequency === 'Quarterly' ? 3 : 1), 1)
  return date.toISOString().slice(0, 10)
}

export function monthLabel(date: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`))
}

export function periodLabel(date: string, frequency: string): string {
  if (frequency === 'Quarterly') {
    const value = new Date(`${date}T00:00:00Z`)
    return `Q${Math.floor(value.getUTCMonth() / 3) + 1} ${value.getUTCFullYear()}`
  }
  return monthLabel(date)
}

export function quarterTicks(rows: Observation[], frequency: string, maximum: number = 6): number[] | undefined {
  if (frequency !== 'Quarterly' || !rows.length) return undefined
  const count = Math.min(maximum, rows.length)
  return Array.from({ length: count }, (_, index) => Date.parse(`${rows[count === 1 ? 0 : Math.floor(index * (rows.length - 1) / (count - 1))].date}T00:00:00Z`))
}
