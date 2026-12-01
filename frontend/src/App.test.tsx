import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import App from './App'
import { fixture, inflationFixture, fedfundsFixture, fixtureForUrl } from './test-fixtures'

// Layout is verified separately in a real browser. jsdom has no chart dimensions.
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  LineChart: () => <div data-testid="chart" />, CartesianGrid: () => null,
  Line: () => null, ReferenceLine: () => null, Tooltip: () => null, XAxis: () => null, YAxis: () => null,
}))

function respond(data: unknown = fixture, ok = true) {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => ({ ok, json: async () => data === fixture ? fixtureForUrl(url) : data })))
}

describe('dashboard', () => {
  it('opens the GDP level tile with dollars, quarter labels and a four-quarter preset', async () => {
    respond(); render(<App />)
    await screen.findByText('$24,500.1B')
    fireEvent.click(screen.getByRole('button', { name: 'Open Real GDP level' }))
    expect(screen.getByRole('heading', { name: 'Real GDP over time' })).toBeInTheDocument()
    expect(screen.getByText('Latest level in selected range').parentElement).toHaveTextContent('$24,500.1B')
    expect(screen.getByText(/Available through Q4 2024/)).toBeInTheDocument()
    expect(screen.getByText(/U.S. Bureau of Economic Analysis/)).toBeInTheDocument()
    expect(screen.getByText(/Billions of Chained 2017 Dollars/)).toBeInTheDocument()
    expect(screen.queryByLabelText('GDP growth calculation')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '1Y' }))
    expect(screen.getByLabelText('Start date')).toHaveValue('2024-01-01')
    fireEvent.click(screen.getByText(/View selected observations/))
    expect(screen.getByRole('columnheader', { name: 'Quarter' })).toBeInTheDocument()
    expect(screen.getByRole('rowheader', { name: 'Q4 2024' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /FRED/ })).toHaveAttribute('href', 'https://fred.stlouisfed.org/series/GDPC1')
  })
  it('switches all GDP growth calculations while preserving the selected range', async () => {
    respond(); render(<App />); await screen.findByText('-0.5%')
    fireEvent.click(screen.getByRole('button', { name: 'Open Real GDP growth, annualized QoQ' }))
    expect(screen.getByRole('heading', { name: 'Annualized quarterly GDP growth' })).toBeInTheDocument()
    expect(screen.getByText(/not the actual change over the past year/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2024-01-01' } })
    expect(screen.getByText('Latest rate in selected range').parentElement).toHaveTextContent('4.1%')
    fireEvent.change(screen.getByLabelText('GDP growth calculation'), { target: { value: 'GDPC1_QOQ' } })
    expect(screen.getByRole('heading', { name: 'Quarter-over-quarter GDP growth' })).toBeInTheDocument()
    expect(screen.getByText('Latest rate in selected range').parentElement).toHaveTextContent('1.00%')
    expect(screen.getByLabelText('End date')).toHaveValue('2024-01-01')
    fireEvent.change(screen.getByLabelText('GDP growth calculation'), { target: { value: 'GDPC1_YOY' } })
    expect(screen.getByRole('heading', { name: 'Year-over-year GDP growth' })).toBeInTheDocument()
    expect(screen.getByText('Latest rate in selected range').parentElement).toHaveTextContent('2.0%')
    expect(screen.getByRole('tab', { name: 'GDP growth' })).toHaveAttribute('aria-selected', 'true')
    expect(fetch).toHaveBeenCalledTimes(7)
    fireEvent.click(screen.getByRole('button', { name: '← Back to overview' }))
    expect(screen.getByRole('button', { name: 'Open Real GDP growth, annualized QoQ' })).toHaveFocus()
    expect(screen.getAllByTestId('chart')).toHaveLength(5)
  })
  it('reloads the GDP source family together', async () => {
    respond(); render(<App />); await screen.findByText('$24,500.1B')
    fireEvent.click(screen.getByRole('button', { name: 'Open Real GDP level' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved data' }))
    await screen.findByText('Latest level in selected range')
    expect(fetch).toHaveBeenCalledTimes(11)
    expect(vi.mocked(fetch).mock.calls.slice(7).map(call => call[0])).toEqual([
      '/api/series/GDPC1', '/api/series/GDPC1_QOQ_ANNUALIZED', '/api/series/GDPC1_QOQ', '/api/series/GDPC1_YOY',
    ])
  })
  it('keeps monthly indicators usable when the GDP snapshot is missing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => ({
      ok: !url.includes('/GDPC1'), json: async () => url.includes('/GDPC1')
        ? { error: { message: 'No saved GDPC1 data. Run ingest-gdp first.' } } : fixtureForUrl(url),
    })))
    render(<App />)
    const errors = await screen.findAllByRole('alert')
    expect(errors).toHaveLength(2)
    expect(errors[0]).toHaveTextContent('Run ingest-gdp first')
    expect(screen.getByText('3.8%')).toBeInTheDocument()
    expect(screen.getByText('5.32%')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open Unemployment rate' }))
    expect(screen.getByRole('heading', { name: 'Unemployment over time' })).toBeInTheDocument()
  })
  it('opens the interest-rate tile with correct precision, source, adjustment and filters', async () => {
    respond(); render(<App />)
    await screen.findByText('5.32%')
    fireEvent.click(screen.getByRole('button', { name: 'Open Federal funds effective rate' }))
    expect(screen.getByRole('heading', { name: 'Federal funds rate over time' })).toBeInTheDocument()
    expect(screen.getByText('Latest rate in selected range').parentElement).toHaveTextContent('5.32%')
    expect(screen.getByText(/Monthly · Percent · Not Seasonally Adjusted/)).toBeInTheDocument()
    expect(screen.getByText(/observed overnight lending rate/)).toBeInTheDocument()
    expect(screen.getByText(/Board of Governors/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /FRED/ })).toHaveAttribute('href', fedfundsFixture.source_url)
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2024-01-01' } })
    expect(screen.getByText('Latest rate in selected range').parentElement).toHaveTextContent('5.33%')
    fireEvent.click(screen.getByRole('button', { name: '← Back to overview' }))
    expect(screen.getByRole('button', { name: 'Open Federal funds effective rate' })).toHaveFocus()
    expect(fetch).toHaveBeenCalledTimes(7)
  })
  it('reloads only the selected series and navigates every overview tab with wraparound', async () => {
    respond(); render(<App />); await screen.findByText('5.32%')
    fireEvent.click(screen.getByRole('button', { name: 'Open Unemployment rate' }))
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Labor' }), { key: 'ArrowRight' })
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Inflation' }), { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Interest rates' })).toHaveFocus()
    expect(screen.getByRole('heading', { name: 'Federal funds rate over time' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved data' }))
    await screen.findByRole('heading', { name: 'Federal funds rate over time' })
    expect(fetch).toHaveBeenCalledTimes(8)
    expect(fetch).toHaveBeenLastCalledWith('/api/series/FEDFUNDS', expect.objectContaining({ signal: expect.anything() }))
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Interest rates' }), { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'GDP level' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'GDP level' }), { key: 'Home' })
    expect(screen.getByRole('tab', { name: 'Labor' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Labor' }), { key: 'End' })
    expect(screen.getByRole('tab', { name: 'GDP growth' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'GDP growth' }), { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Labor' })).toHaveAttribute('aria-selected', 'true')
  })
  it('shows a FEDFUNDS ingestion hint without hiding healthy tiles', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => ({
      ok: !url.endsWith('FEDFUNDS'), json: async () => url.endsWith('FEDFUNDS')
        ? { error: { message: 'No saved FEDFUNDS data. Run ingest-fedfunds first.' } } : fixtureForUrl(url),
    })))
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Run ingest-fedfunds first')
    expect(screen.getByText('3.8%')).toBeInTheDocument()
    expect(screen.getByText('-2.0%')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open Federal funds effective rate' }))
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
  it('does not let an older request overwrite data from an overview reload', async () => {
    let finishOldRequest!: (value: unknown) => void
    let fedRequests = 0
    vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('FEDFUNDS') && fedRequests++ === 0) return new Promise(resolve => { finishOldRequest = resolve })
      return Promise.resolve({ ok: true, json: async () => fixtureForUrl(url) })
    }))
    render(<App />); await screen.findByText('3.8%')
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved data' }))
    await screen.findByText('5.32%')
    await act(async () => finishOldRequest({ ok: true, json: async () => ({ ...fedfundsFixture,
      observations: fedfundsFixture.observations.map(row => ({ ...row, value: 9.99 })) }) }))
    expect(screen.getByText('5.32%')).toBeInTheDocument()
    expect(screen.queryByText('9.99%')).not.toBeInTheDocument()
    expect(fetch).toHaveBeenCalledTimes(14)
  })
  it('opens on independently loaded chart tiles and expands and returns without refetching', async () => {
    respond()
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Economic overview' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByTestId('chart')).toHaveLength(5))
    expect(screen.getByText('3.8%')).toBeInTheDocument()
    expect(screen.getByText('-2.0%')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledTimes(7)
    fireEvent.click(screen.getByRole('button', { name: 'Open CPI inflation, year over year' }))
    expect(screen.getByRole('heading', { name: 'Inflation over time' })).toBeInTheDocument()
    expect(screen.getByLabelText('Start date')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledTimes(7)
    fireEvent.click(screen.getByRole('button', { name: '← Back to overview' }))
    expect(screen.getAllByTestId('chart')).toHaveLength(5)
    expect(screen.getByRole('button', { name: 'Open CPI inflation, year over year' })).toHaveFocus()
    expect(fetch).toHaveBeenCalledTimes(7)
  })
  it('keeps a healthy tile usable when the other snapshot is missing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => ({
      ok: !url.endsWith('CPIAUCSL_YOY'), json: async () => url.endsWith('CPIAUCSL_YOY')
        ? { error: { message: 'Run ingest-cpi first.' } } : fixtureForUrl(url),
    })))
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Run ingest-cpi first')
    expect(screen.getByText('3.8%')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open Unemployment rate' }))
    expect(screen.getByRole('heading', { name: 'Unemployment over time' })).toBeInTheDocument()
  })
  it('shows loading before data arrives', () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})))
    render(<App />); fireEvent.click(screen.getByRole('button', { name: 'Open Unemployment rate' }))
    expect(screen.getByRole('status')).toHaveTextContent('Loading unemployment data')
  })
  it('loads the saved series and filters cards and table together', async () => {
    respond()
    render(<App />); fireEvent.click(screen.getByRole('button', { name: 'Open Unemployment rate' }))
    await screen.findByText('Latest rate in selected range')
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2024-01-01' } })
    expect(screen.getByText('Latest rate in selected range').parentElement).toHaveTextContent('3.7%')
    expect(screen.getByText('Selected observations').parentElement).toHaveTextContent('1')
    fireEvent.click(screen.getByText(/View selected observations/))
    expect(screen.getAllByRole('row')).toHaveLength(2)
    fireEvent.click(screen.getByText('Reset range'))
    expect(screen.getAllByRole('row')).toHaveLength(4)
    expect(screen.getByRole('link', { name: /FRED/ })).toHaveAttribute('href', fixture.source_url)
  })
  it('shows empty, all-missing, and invalid range states', async () => {
    respond(); render(<App />); fireEvent.click(screen.getByRole('button', { name: 'Open Unemployment rate' })); await screen.findByText('Latest rate in selected range')
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2025-12-31' } })
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2025-01-01' } })
    expect(screen.getByText('No data to plot')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2024-02-01' } })
    expect(screen.getByRole('alert')).toHaveTextContent('start on or before the end')
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2024-02-01' } })
    expect(screen.getByText('All observations in this range have missing values.')).toBeInTheDocument()
  })
  it('reports API errors and retries successfully', async () => {
    respond({ error: { message: 'No saved UNRATE data. Run ingest-unrate first.' } }, false)
    render(<App />); fireEvent.click(screen.getByRole('button', { name: 'Open Unemployment rate' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Run ingest-unrate first')
    respond()
    fireEvent.click(screen.getByText('Try again'))
    await waitFor(() => expect(screen.getByTestId('chart')).toBeInTheDocument())
  })
  it('switches domains, displays deflation and methodology, and resets filters on return', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => ({
      ok: true, json: async () => fixtureForUrl(url),
    })))
    render(<App />); fireEvent.click(screen.getByRole('button', { name: 'Open Unemployment rate' }))
    await screen.findByText('Latest rate in selected range')
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2024-01-01' } })
    fireEvent.click(screen.getByRole('tab', { name: 'Inflation' }))
    await screen.findByText('Year-over-year change:')
    expect(screen.getByText('Latest rate in selected range').parentElement).toHaveTextContent('-2.0%')
    expect(screen.getByRole('link', { name: /FRED/ })).toHaveAttribute('href', inflationFixture.source_url)
    expect(screen.getByLabelText('End date')).toHaveValue('2024-03-01')
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2024-01-01' } })
    expect(screen.getByText('Latest rate in selected range').parentElement).toHaveTextContent('5.0%')
    fireEvent.click(screen.getByRole('tab', { name: 'Labor' }))
    await screen.findByRole('heading', { name: 'Unemployment over time' })
    expect(screen.getByText('Latest rate in selected range').parentElement).toHaveTextContent('3.8%')
  })
  it('shows a CPI ingestion hint when inflation data is missing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => ({
      ok: !url.endsWith('CPIAUCSL_YOY'), json: async () => url.endsWith('CPIAUCSL_YOY')
        ? { error: { message: 'No saved CPIAUCSL data. Run ingest-cpi first.' } } : fixtureForUrl(url),
    })))
    render(<App />); fireEvent.click(screen.getByRole('button', { name: 'Open Unemployment rate' })); await screen.findByText('Latest rate in selected range')
    fireEvent.click(screen.getByRole('tab', { name: 'Inflation' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Run ingest-cpi first')
  })
  it('supports keyboard domain navigation', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => ({
      ok: true, json: async () => fixtureForUrl(url),
    })))
    render(<App />); fireEvent.click(screen.getByRole('button', { name: 'Open Unemployment rate' })); await screen.findByText('Latest rate in selected range')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Labor' }), { key: 'ArrowRight' })
    await screen.findByText('Year-over-year change:')
    expect(screen.getByRole('tab', { name: 'Inflation' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Inflation' }), { key: 'Home' })
    await screen.findByRole('heading', { name: 'Unemployment over time' })
    expect(screen.getByRole('tab', { name: 'Labor' })).toHaveAttribute('aria-selected', 'true')
  })
})
