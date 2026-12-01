import { describe, expect, it } from 'vitest'
import { chartMinimum, filterRows, formatAxisValue, formatValue, indicatorIds, isDate, monthLabel, navigationId, overviewIds, parseSeries, periodLabel, presetStart, quarterTicks, relatedIndicators } from './series'

import { fixture, inflationFixture, fedfundsFixture, gdpFixture, gdpAnnualFixture, gdpQoqFixture, gdpYoyFixture } from './test-fixtures'

describe('series contract and date calculations', () => {
  it('distinguishes GDP dollars and growth percentages and validates quarter alignment', () => {
    expect(parseSeries(gdpFixture, 'GDPC1').observations[3].value).toBe(24500.123)
    expect(formatValue(24500.123, 'GDPC1')).toBe('$24,500.1B')
    expect(formatAxisValue(24500, gdpFixture.units)).toBe('$24.5T')
    expect(parseSeries(gdpAnnualFixture, 'GDPC1_QOQ_ANNUALIZED').observations[3].value).toBe(-0.5)
    expect(parseSeries(gdpQoqFixture, 'GDPC1_QOQ').frequency).toBe('Quarterly')
    expect(parseSeries(gdpYoyFixture, 'GDPC1_YOY').transformation?.lag_quarters).toBe(4)
    expect(() => parseSeries({ ...gdpFixture, units: 'Percent' }, 'GDPC1')).toThrow()
    expect(() => parseSeries({ ...gdpFixture, frequency: 'Monthly' }, 'GDPC1')).toThrow()
    expect(() => parseSeries({ ...gdpFixture, observations: [{ ...gdpFixture.observations[0], date: '2024-02-01' }] }, 'GDPC1')).toThrow()
    expect(() => parseSeries({ ...gdpFixture, observations: [{ ...gdpFixture.observations[0], value: 0 }] }, 'GDPC1')).toThrow()
    expect(() => parseSeries({ ...gdpAnnualFixture, transformation: { ...gdpAnnualFixture.transformation, annualization_factor: 1 } }, 'GDPC1_QOQ_ANNUALIZED')).toThrow()
  })
  it('uses true quarters for labels, ticks, and a four-quarter 1Y preset', () => {
    expect(periodLabel('2024-01-01', 'Quarterly')).toBe('Q1 2024')
    expect(periodLabel('2024-10-01', 'Quarterly')).toBe('Q4 2024')
    expect(presetStart('2026-07-01', 1, 'Quarterly')).toBe('2025-10-01')
    expect(presetStart('2024-10-01', 1, 'Quarterly')).toBe('2024-01-01')
    const ticks = quarterTicks(gdpFixture.observations, 'Quarterly', 3)!
    expect(ticks).toHaveLength(3)
    expect(ticks.every(value => gdpFixture.observations.some(row => Date.parse(row.date) === value))).toBe(true)
    expect(quarterTicks([], 'Quarterly')).toBeUndefined()
  })
  it('groups growth modes into one tile/tab and refreshes their shared GDP source', () => {
    expect(overviewIds).toHaveLength(5)
    expect(overviewIds).not.toContain('GDPC1_QOQ')
    expect(navigationId('GDPC1_YOY')).toBe('GDPC1_QOQ_ANNUALIZED')
    expect(relatedIndicators('GDPC1')).toEqual(['GDPC1', 'GDPC1_QOQ_ANNUALIZED', 'GDPC1_QOQ', 'GDPC1_YOY'])
  })
  it('uses the FEDFUNDS contract and formatting instead of CPI or unemployment rules', () => {
    expect(indicatorIds).toContain('FEDFUNDS')
    expect(parseSeries(fedfundsFixture, 'FEDFUNDS').observations[1].value).toBeNull()
    expect(formatValue(5.33, 'FEDFUNDS')).toBe('5.33%')
    expect(formatValue(5.33, 'UNRATE')).toBe('5.3%')
    const rows = fedfundsFixture.observations.map((row, index) => ({ ...row, value: [0, -0.25, 5.33][index] }))
    expect(parseSeries({ ...fedfundsFixture, observations: rows }, 'FEDFUNDS').observations[0].value).toBe(0)
    expect(chartMinimum(-0.25)).toBe(-1)
    expect(() => parseSeries({ ...fedfundsFixture, seasonal_adjustment: 'Seasonally Adjusted' }, 'FEDFUNDS')).toThrow()
    expect(() => parseSeries({ ...fedfundsFixture, units: 'Index' }, 'FEDFUNDS')).toThrow()
    expect(() => parseSeries({ ...fedfundsFixture, observations: [{ ...rows[0], value: Infinity }] }, 'FEDFUNDS')).toThrow()
  })
  it('accepts derived inflation including deflation and checks lineage', () => {
    expect(parseSeries(inflationFixture, 'CPIAUCSL_YOY').observations[2].value).toBe(-2)
    expect(() => parseSeries(inflationFixture)).toThrow()
    expect(() => parseSeries({ ...inflationFixture, transformation: undefined }, 'CPIAUCSL_YOY')).toThrow()
    expect(() => parseSeries({ ...inflationFixture, observations: [{ ...inflationFixture.observations[0], value: -100 }] }, 'CPIAUCSL_YOY')).toThrow()
  })
  it('validates the contract and preserves missing values', () => {
    expect(parseSeries(fixture).observations[1].value).toBeNull()
    expect(() => parseSeries({ ...fixture, observations: [{ ...fixture.observations[0], value: NaN }] })).toThrow()
    expect(() => parseSeries({ ...fixture, observations: [...fixture.observations].reverse() })).toThrow()
    expect(() => parseSeries({ ...fixture, units: 'Dollars' })).toThrow()
  })
  it('filters inclusive bounds without converting nulls to zero', () => {
    expect(filterRows(fixture.observations, '2024-02-01', '2024-03-01')).toEqual(fixture.observations.slice(1))
    expect(filterRows(fixture.observations, '2025-01-01', '')).toEqual([])
    expect(filterRows(fixture.observations, '', '')).toHaveLength(3)
  })
  it('anchors presets to available data and includes exactly 12 months for 1Y', () => {
    expect(presetStart('2026-08-01', 1)).toBe('2025-09-01')
    expect(presetStart('2026-12-01', 5)).toBe('2022-01-01')
  })
  it('formats month dates without local timezone shifts', () => {
    expect(monthLabel('2024-01-01')).toBe('Jan 2024')
    expect(isDate('2024-02-30')).toBe(false)
    expect(isDate('2024-02-29')).toBe(true)
  })
})
