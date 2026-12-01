// Synthetic values used only by tests; never bundled into the dashboard.
const row = (date: string, value: number | null) => ({ date, value, realtime_start: '2024-03-01', realtime_end: '2024-03-01' })
export const fixture = {
  schema_version: 1, series_id: 'UNRATE', title: 'Unemployment Rate', source: 'FRED',
  source_url: 'https://fred.stlouisfed.org/series/UNRATE', units: 'Percent', frequency: 'Monthly',
  seasonal_adjustment: 'Seasonally Adjusted', retrieved_at: '2024-03-10T10:00:00+00:00',
  available_start: '2024-01-01', available_end: '2024-03-01',
  observations: [row('2024-01-01', 3.7), row('2024-02-01', null), row('2024-03-01', 3.8)],
}

export const inflationFixture = {
  ...fixture, series_id: 'CPIAUCSL_YOY', title: 'CPI inflation, year over year',
  source_url: 'https://fred.stlouisfed.org/series/CPIAUCSL', source_series_id: 'CPIAUCSL',
  transformation: { kind: 'year_over_year', lag_months: 12,
    formula: '(CPI this month / CPI in the same month one year earlier - 1) * 100' },
  observations: [row('2024-01-01', 5), row('2024-02-01', null), row('2024-03-01', -2)],
}

export const fedfundsFixture = {
  ...fixture, series_id: 'FEDFUNDS', title: 'Federal Funds Effective Rate',
  source_url: 'https://fred.stlouisfed.org/series/FEDFUNDS', seasonal_adjustment: 'Not Seasonally Adjusted',
  observations: [row('2024-01-01', 5.33), row('2024-02-01', null), row('2024-03-01', 5.32)],
}

export const gdpFixture = {
  ...fixture, series_id: 'GDPC1', title: 'Real Gross Domestic Product', units: 'Billions of Chained 2017 Dollars',
  source_url: 'https://fred.stlouisfed.org/series/GDPC1', frequency: 'Quarterly',
  seasonal_adjustment: 'Seasonally Adjusted Annual Rate', available_end: '2024-10-01',
  observations: [row('2024-01-01', 24000), row('2024-04-01', null), row('2024-07-01', 24550), row('2024-10-01', 24500.123)],
}

export const gdpAnnualFixture = {
  ...gdpFixture, series_id: 'GDPC1_QOQ_ANNUALIZED', title: 'Real GDP growth, annualized quarter over quarter',
  units: 'Percent', source_series_id: 'GDPC1',
  transformation: { kind: 'quarter_over_quarter_annualized', lag_quarters: 1, annualization_factor: 4,
    formula: '((GDP this quarter / GDP in the preceding quarter) ** 4 - 1) * 100' },
  observations: [row('2024-01-01', 4.060401), row('2024-04-01', null), row('2024-07-01', 2), row('2024-10-01', -0.5)],
}

export const gdpQoqFixture = {
  ...gdpAnnualFixture, series_id: 'GDPC1_QOQ', title: 'Real GDP growth, quarter over quarter',
  seasonal_adjustment: 'Seasonally Adjusted',
  transformation: { kind: 'quarter_over_quarter', lag_quarters: 1, annualization_factor: 1,
    formula: '(GDP this quarter / GDP in the preceding quarter - 1) * 100' },
  observations: [row('2024-01-01', 1), row('2024-04-01', null), row('2024-07-01', 0.5), row('2024-10-01', -0.13)],
}

export const gdpYoyFixture = {
  ...gdpAnnualFixture, series_id: 'GDPC1_YOY', title: 'Real GDP growth, year over year',
  seasonal_adjustment: 'Seasonally Adjusted',
  transformation: { kind: 'year_over_year', lag_quarters: 4, annualization_factor: 1,
    formula: '(GDP this quarter / GDP in the same quarter one year earlier - 1) * 100' },
  observations: [row('2024-01-01', 2), row('2024-04-01', null), row('2024-07-01', 3), row('2024-10-01', 2.4)],
}

export function fixtureForUrl(url: string) {
  if (url.endsWith('GDPC1_QOQ_ANNUALIZED')) return gdpAnnualFixture
  if (url.endsWith('GDPC1_QOQ')) return gdpQoqFixture
  if (url.endsWith('GDPC1_YOY')) return gdpYoyFixture
  if (url.endsWith('GDPC1')) return gdpFixture
  return url.endsWith('FEDFUNDS') ? fedfundsFixture : url.endsWith('CPIAUCSL_YOY') ? inflationFixture : fixture
}
