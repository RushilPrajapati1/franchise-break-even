# Franchise break-even calculator

**Live: https://franchise-break-even.vercel.app**

Pick one of 186 US franchise brands, type in one store's price, sales and costs, and see the sales it needs to break even, the cash left after the loan, how long the purchase takes to earn back, and the highest price it can earn back by your target year. It also covers opening a new store, and you can save stores to compare.

## Run it

    cd app && python3 -m http.server 8000      # then open http://localhost:8000

Static site with no build step. `vercel.json` tells Vercel to serve the `app` folder.

## Files

    app/index.html             the page
    app/calc.js                the math, no page code
    app/data/franchises.json   built data
    data/raw/disclosure_documents.psv   80 brands (Franchise Cost Sheet)
    data/raw/franchisevs.psv            106 more brands (FranchiseVS)
    data/categories.json       starting cost guesses by type of business
    scripts/build_data.py      rebuilds franchises.json (standard library only)

To add a brand, add a line to a file in data/raw and run `python3 scripts/build_data.py`.

## What can I afford?

Enter your cash, living costs and other income. Every brand is run through calc.js `afford()`:
fits = your cash covers the down payment, the store pays you what you need, and what's left is at least 1.25x the loan payments.
Your numbers are kept in the browser only. The brand data is a snapshot, not a live connection to the source sites.

## Location

`local()` in calc.js turns a place's wages, prices and rents into multipliers on the starting figures: 51 states (with D.C.) and 42 metro areas.
Sales x local prices; goods share x goods prices / local prices; labor share x local pay / local prices; rent x half of the housing-rent gap.
Counting half of the rent gap is a judgment call, because the data is housing rent, not store rent. New-store opening costs are not adjusted.
Figures you type in are never adjusted.

- `data/raw/places.psv`: pay from BLS OEWS May 2025 (mean hourly, one job type per kind of business; the U.S. row is an employment-weighted average of the states), price levels from BEA regional price parities 2025
- `data/raw/min_wage_2027.psv`: state minimum wages on 2027-01-01, from nextep.com; shown for information only

## HVAC business analysis (metro areas only)

Choose "HVAC business" in the Franchise list on the "Check one store" tab. It places a typical independent HVAC company in each of 42 metro areas and rates the deal and the market. It is separate from the franchise list.

- `data/hvac_model.json`: median sales, earnings and price of 562 HVAC sales reported on [BizBuySell](https://www.bizbuysell.com/learning-center/valuation-benchmarks/hvac/), plus our cost split (a judgment call that adds up to those earnings).
- `data/raw/hvac_metros.psv`: technician pay (BLS 49-9021, May 2025), contractors and employees (Census County Business Patterns 2023, NAICS 238220, which includes plumbers), owner-occupied single-family homes and median year built (Census ACS 2025, tables B25032 and B25035), heating and cooling degree days (NOAA 1991-2020 normals, one station per metro).
- Deal rating: the same four checks as franchises. Market rating: average percentile of homes per contractor and degree days; top third strong, bottom third weak.
- These figures come out once a year, so the daily job doesn't touch them.

## Analyze the data

Every page ends with "How we got these numbers": the working for what is on screen, a source for each figure, and links into the data explorer (`app/analyze.js`), which charts any measure, or one against another, and writes out the main findings: highest, lowest, middle value, correlation and outliers. Tables sort, and download as CSV.

- Business types: `app/data/business_types.json`, 38 kinds of firms in 42 metro areas. Built by `scripts/build_business_types.py` from Census County Business Patterns 2023 and ACS 2025 households; the GitHub job runs it only if the file is missing.
- Franchise brands and metro areas: the same data as the rest of the app.
- Your own CSV or pasted table: read in the browser, never uploaded or saved.

## US stores, updated daily

`.github/workflows/update-stores.yml` runs every day at 12:23 UTC, with a backup run at 18:41 (or from the Actions tab, "Run workflow"). It runs `scripts/update_stores.py`, saves changes to this repo, and Vercel then redeploys the site.

- Source: [All The Places](https://alltheplaces.xyz) (CC0), which reads each chain's own store finder about once a week, so most days nothing changes.
- `data/store_sources.json` maps 103 brands to crawlers. The other 83 have no US crawler.
- Output: `app/data/stores/<brand>.json` and `index.json` (counts by state and metro area).
- Incomplete crawls: under 75% of the brand's own unit count, the job looks through the last 100 days for a better crawl; still under 75% is marked partial; under 40% is not published.
- A list that suddenly loses over 20% of its stores is held for up to four weeks.
- "Added" and "removed" mean a store appeared in or left the brand's store finder. Large jumps are treated as a source change and not logged.

Run it yourself: `pip install -r scripts/requirements.txt && python3 scripts/update_stores.py --only Popeyes`

## Ratings

`rate()` in calc.js scores four checks; the deal gets the colour of its worst one.

| Check | Green | Yellow | Red |
|---|---|---|---|
| Store cash / loan payments | 1.25 or more | 1 to 1.25 | under 1 |
| How far sales can fall | 15% or more | 5% to 15% | under 5% |
| Full cost earned back | by your target year | up to twice that | longer |
| Left for you a year, salary included | $50K or more | $20K to $50K | under $20K |

The cut-offs are judgment calls. Brands with missing or unusual figures are not rated.

## The math

- Break-even sales = (fixed costs + loan payments) / (1 - variable costs as a share of sales)
- Variable: goods, the non-fixed part of labor, card fees and supplies, royalty, ad fund
- Fixed: the rest of labor (40% by default), rent, utilities and insurance, flat franchise fees, your salary
- Full cost earned back: a month-by-month run as if you paid all cash
- Your own cash back: the same run with the loan
- Before income tax. Resale value is not counted.

## Where the numbers come from (read 2026-12-21)

- Fees, investment, transfer fees and sales: franchise disclosure documents, as compiled by https://franchisecostsheet.com/en/ and https://franchisevs.com/. On Culver's, checked in both, the investment, fees and average sales matched. The original filings were not opened one by one.
- McDonald's and Wendy's investment ranges: 2026 documents, as quoted by jackintheboxfranchising.com. Their fees and sales are from the 2024 and 2025 documents.
- Subway, Taco Bell and Little Caesars sales are press estimates.
- Fast food cost guesses: food 32.4% (National Restaurant Association median), food + labor 65% (same), rent 5.2% (reported 2024 median). Everything else in categories.json is a judgment call.
- Asking price guess: 3x yearly store cash, the low end of the 3x to 5x quoted for single units (https://ctacquisitions.com/sell-my-franchise/), with a floor of 15% of sales.
- Loan rate: prime 7.25% + 3 points, the SBA 7(a) cap above $350,000.

Left out: Wyndham and Express Employment (their figures don't fit a single-store calculation).
Not financial advice. Not affiliated with any brand.
