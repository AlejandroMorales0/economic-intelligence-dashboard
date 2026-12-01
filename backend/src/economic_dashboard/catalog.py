"""Implemented series contracts; planned catalog entries are not executable."""

RAW_SERIES = {
    "UNRATE": {"title": "Unemployment Rate", "units": "Percent",
               "frequency": "Monthly", "seasonal_adjustment": "Seasonally Adjusted"},
    "CPIAUCSL": {
        "title": "Consumer Price Index for All Urban Consumers: All Items in U.S. City Average",
        "units": "Index 1982-1984=100",
        "frequency": "Monthly", "seasonal_adjustment": "Seasonally Adjusted",
    },
    "FEDFUNDS": {
        "title": "Federal Funds Effective Rate", "units": "Percent",
        "frequency": "Monthly", "seasonal_adjustment": "Not Seasonally Adjusted",
    },
    "GDPC1": {
        "title": "Real Gross Domestic Product", "units": "Billions of Chained 2017 Dollars",
        "frequency": "Quarterly", "seasonal_adjustment": "Seasonally Adjusted Annual Rate",
    },
}
# Finite values are required for every series. Interest rates have no imposed
# unemployment-style 0–100 bound; zero and negative rates remain valid numbers.
VALUE_RULES = {
    "UNRATE": {"minimum": 0, "maximum": 100},
    "CPIAUCSL": {"exclusive_minimum": 0},
    "FEDFUNDS": {},
    "GDPC1": {"exclusive_minimum": 0},
}
INGEST_COMMANDS = {"ingest-unrate": "UNRATE", "ingest-cpi": "CPIAUCSL",
                   "ingest-fedfunds": "FEDFUNDS", "ingest-gdp": "GDPC1"}
INFLATION_ID = "CPIAUCSL_YOY"
INFLATION_FORMULA = "(CPI this month / CPI in the same month one year earlier - 1) * 100"
GDP_ANNUALIZED_ID = "GDPC1_QOQ_ANNUALIZED"
GDP_GROWTH_MODES = {GDP_ANNUALIZED_ID: "qoq_annualized", "GDPC1_QOQ": "qoq", "GDPC1_YOY": "yoy"}
DERIVED_SERIES = {
    INFLATION_ID: {
        "title": "CPI inflation, year over year", "units": "Percent",
        "frequency": "Monthly", "seasonal_adjustment": "Seasonally Adjusted",
        "source_series_id": "CPIAUCSL",
        "transformation": {"kind": "year_over_year", "lag_months": 12, "formula": INFLATION_FORMULA},
    },
    GDP_ANNUALIZED_ID: {
        "title": "Real GDP growth, annualized quarter over quarter", "units": "Percent",
        "frequency": "Quarterly", "seasonal_adjustment": "Seasonally Adjusted Annual Rate",
        "source_series_id": "GDPC1",
        "transformation": {"kind": "quarter_over_quarter_annualized", "lag_quarters": 1,
                           "annualization_factor": 4, "formula": "((GDP this quarter / GDP in the preceding quarter) ** 4 - 1) * 100"},
    },
    "GDPC1_QOQ": {
        "title": "Real GDP growth, quarter over quarter", "units": "Percent",
        "frequency": "Quarterly", "seasonal_adjustment": "Seasonally Adjusted",
        "source_series_id": "GDPC1",
        "transformation": {"kind": "quarter_over_quarter", "lag_quarters": 1,
                           "annualization_factor": 1, "formula": "(GDP this quarter / GDP in the preceding quarter - 1) * 100"},
    },
    "GDPC1_YOY": {
        "title": "Real GDP growth, year over year", "units": "Percent",
        "frequency": "Quarterly", "seasonal_adjustment": "Seasonally Adjusted",
        "source_series_id": "GDPC1",
        "transformation": {"kind": "year_over_year", "lag_quarters": 4,
                           "annualization_factor": 1, "formula": "(GDP this quarter / GDP in the same quarter one year earlier - 1) * 100"},
    },
}


def source_series_id(series_id: str) -> str:
    if series_id in DERIVED_SERIES:
        return DERIVED_SERIES[series_id]["source_series_id"]
    if series_id in RAW_SERIES:
        return series_id
    raise ValueError("Unsupported series.")


def metadata(series_id: str) -> dict:
    source_id = source_series_id(series_id)
    fields = DERIVED_SERIES[series_id] if series_id in DERIVED_SERIES else RAW_SERIES[source_id]
    return {"series_id": series_id, "source": "FRED", **fields,
            "source_url": f"https://fred.stlouisfed.org/series/{source_id}"}
