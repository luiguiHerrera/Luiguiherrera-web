# PFL financial intake oracle

The accounting oracle uses seed `20261201` and Python’s standard-library Decimal with 70 significant digits. It generates synthetic trades, provider records and independent expectations without importing the web or Python PFL engines. The Node checker calls the public TypeScript intake, valuation, reconciliation and account-return functions. GitHub Actions regenerates the JSONL on each PFL run and retains the gzip archive with the generator hash, comparator hash, corpus hash and tested commit.

| Corpus | Count | What the check compares |
| --- | ---: | --- |
| Valid ledgers | 10,000 | 200,000 movements. Each currency balance, surviving quantity, current valuation and normalized weight |
| Account-return cases | 10,000 | Net contributions, monetary profit, compounded TWR, missing marks and individual capital spells after a full loss or withdrawal |
| IBKR-format statements | 700 | Every economic record classified, provider identity collisions, cash and NAV, material discrepancies, missing NAV and incomplete coverage |
| Invalid ledgers | 1,200 | Expected rejection reason for intra-period deficits, unsupported short sales, unfunded commission currencies, future transactions and inconsistent trade inputs |
| Numeric and interpretation cases | 12 | Underflow, overflow, unrepresentable normalization, invalid decimal separators and representable extremes |

The ledger generator posts each movement directly to its affected currency and instrument accounts, including separate fee currencies. It generates explicit expenses, rebates, deposits, withdrawals, interest, taxes and sales, varying which two or three of gross amount, quantity and unit price are supplied. The independent return generator simulates a marked account before each external cash flow and calculates returns from those known capital periods.

For comparison to the web’s binary64 outputs, the acceptance bound is `absolute + relative × |expected|`. Cash, valuations and monetary profit use `1e-8 + 2e-14 × |expected|`. Quantities use `1e-12 + 2e-14 × |expected|`. Weights, ratios and returns use `1e-13 + 2e-14 × |expected|`. Membership, availability, zero versus missing, classifications and rejection reasons have discrete comparisons. These numeric comparison bounds are separate from the end-user reconciliation tolerance computed from the actual currency and reported precision.

## Reproduction

Run from the web repository with Python 3.12 and Node 24 or later.

```sh
python3 -B scripts/portfolio-fragility-accounting-oracle.py /tmp/pfl-accounting.jsonl
node --test scripts/portfolio-fragility-accounting-check.test.mjs
node scripts/portfolio-fragility-accounting-check.mjs /tmp/pfl-accounting.jsonl
```

The test controls deliberately alter a cash balance, position, weight and TWR and remove evidence to confirm the checker rejects a material discrepancy. The CLI fails for missing, repeated or unexpected cases and returns the first 20 discrepancies with their case IDs. The full report includes counts and maximum errors per metric. The deterministic corpus SHA-256 is `8f490a2a34f407fcd5da810071f644842c9e137d4f0c8ee915309ca66bf64bd4`.

This corpus contains entirely synthetic data. Coverage of the generated layouts is distinct from compatibility confirmed with a particular authenticated, anonymized provider statement.
