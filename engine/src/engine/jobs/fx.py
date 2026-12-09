"""A fixed table of exchange rates, used only to compare a posting's pay with a floor.

The rates are set by hand and never fetched, so the pay check stays free and
predictable. A converted figure is always shown as approximate. To update the rates,
edit `UNITS_PER_USD` and `RATES_AS_OF` and deploy; evaluations already made keep the
figures they were made with.

Sources for 2026-12-08: mid-market quotes on exchangerates.org.uk and Google Finance,
cross-checked against Kenyan bank rates (I&M Bank).
"""

RATES_AS_OF = "2026-12-08"

# How many units of each currency one US dollar buys.
UNITS_PER_USD: dict[str, float] = {
    "USD": 1.0,
    "KES": 130.10,
    "EUR": 0.921,
    "GBP": 0.769,
    "ZAR": 17.39,
    "CAD": 1.42,
    "AUD": 1.52,
}


def convert(amount: int, from_currency: str, to_currency: str) -> int | None:
    """`amount` in `to_currency`, rounded; None when a currency is not listed."""
    source = UNITS_PER_USD.get(from_currency.upper())
    target = UNITS_PER_USD.get(to_currency.upper())
    if source is None or target is None:
        return None
    return round(amount / source * target)
