# Historical currency translation for PFL

The input adapter `pfl-local-currency-translation/1` prepares reporting-currency levels locally. Asset identities, total-return conventions, calendar qualification and the candidate `pfl-observed-metrics/0.1.0-rc.1` retain their existing definitions.

| Field | Meaning |
|---|---|
| Quote currency | Currency of this financial listing or documented cash balance. It remains attached to the identity after translation. |
| Input currency | Denomination of the actual level supplied by the source. |
| Reporting currency | Denomination used to value the portfolio. Converted levels must use this currency. |
| FX lineage | Mode, pair, direction, source, method reference, declared acquisition, original clock convention and local authorization. Dated FX inputs additionally retain their byte length, original SHA-256, rate field and decimal convention. |

The historical FX leg translates the monetary denomination of the observed level. Underlying holdings, a fund's economic exposures and the operations of a currency-hedged share class have their own identities and accounting. Changing the share class requires a separate identity match.

## Dated local quotes

The FX input can be a private UTF-8 CSV, TSV or pasted table. The first three fields are `Date,Valuation UTC,FX UTC`. The final field must identify the units, for example `EUR_per_USD` or `USD_per_EUR`. The dates must match all of the supplied level dates, one for one, with a finite positive quote for each. The two instants use UTC to the second and must coincide on the specified session date. Daily rates with unknown fixing time, quotations from another session, spot rates from the broker snapshot, interpolated values, and session labels that cross UTC midnight fall outside this adapter. Both the input and FX vintage must be eligible at the analysis cutoff.

For units of reporting currency per native unit, each output level is the native level multiplied by its dated rate. The reporting return is the native growth factor multiplied by the FX growth factor, minus one. For the inverse quotation the native level is divided by the rate. Both underlying byte digests remain separate. An overflow or a positive level that would round to zero fails the conversion.

When the browser has already admitted ETFIQ, the user can reuse the verified native rows and add a local FX file. The native edition, ISIN, market, attribution, limitations, and hash remain available after deriving a separate local version. For sessions in the reviewed 2024–2026 US equity calendar the UTC valuation must correspond to the 16:00 New York regular close or 13:00 early close. Daylight saving is resolved from the IANA New York timezone. A new year requires extending the documented clock review. Records for other markets rely on the user's actual valuation times and methodology reference.

[NYSE announced early closes for 2024–2026](https://ir.theice.com/press/news-details/2023/NYSE-Group-Announces-2024-2025-and-2026-Holiday-and-Early-Closings-Calendar/default.aspx) · [NYSE core trading sessions](https://www.nyse.com/markets/hours-calendars) · [Nasdaq market hours](https://www.nasdaq.com/market-activity/stock-market-holiday-schedule) · [Nasdaq 2024 calendar](https://www.nasdaqtrader.com/content/technicalsupport/2024tradingcalendar.pdf) · [Nasdaq 2025 calendar](https://www.nasdaqtrader.com/content/technicalsupport/2025tradingcalendar.pdf)

## Provider-translated levels and cash

When the provider delivers the same instrument's level in reporting currency, the user confirms an unhedged monetary translation, source of FX, documented method and acquisition date. The supplied levels are used directly and the receipt marks `PROVIDER_TRANSLATED`. The provider's unseen FX observations cannot be audited locally. An advanced CSV denominated in EUR for a USD holding remains unavailable until the guided import records this evidence. The currencies printed on a file and a matching ticker alone are insufficient.

A foreign cash holding remains economically present. Its local import requires an actual documented return series for the balance and an explicit declaration concerning remuneration, together with the historical translation. The separate consent for domestic nominal unremunerated cash applies only in its own reporting currency.

## Reproduction and independent checks

`scripts/portfolio-fragility-history-before.mjs` runs against the pinned published source. The guided USD levels passed the old importer but failed the EUR reporting gate. The same instrument's EUR-denominated levels failed the old importer. The current unit tests exercise both admissions, declared and missing supporting facts, future fixings, out-of-range values, cash, byte hashes, acquisition dates, and the complete published SPY series.

`python -B scripts/pfl-history-fx-oracle.py` compares the actual TypeScript adapter and the engine's first differences to an 80-digit Python Decimal oracle. The expectations compose native and FX growth factors independently. The deterministic corpus uses the 20 ordered pairs of USD, EUR, GBP, CHF, JPY, both quote directions, 2,000 scenarios, 8,000 levels and 6,000 returns. The script emits the seed, corpus SHA-256, measured absolute and relative errors, tolerance and divergences. Production sources receive no part of this synthetic corpus or the investor's FX files.
