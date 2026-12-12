# ETF Dashboard

A passcode-gated dashboard for long-term ASX ETF investing: https://julianaxue-35.github.io/etf-dashboard/

**Not personal financial advice.** Trust scores are a rubric, not objective truth. Confirm tax with an accountant.

This repository is public. The passcode is only a screen in the browser, not real security.

## What each tab is for

| Tab | What it is for |
|---|---|
| This week | Returns over 5 years, 3 years, 1 year and 7 days, and growth of $100 |
| My holdings | Your buys and distributions, value and gain, the next monthly buy, backup |
| News | The weekly digest; every story is in a closed section underneath |
| Funds | Your five funds with role, target and signal; the watchlist with reasons |
| Compare | Fees, returns, swings and largest falls side by side |
| Dividends | What each fund pays, and an estimate of franking and tax |
| Scenarios | Ranges of possible outcomes from past returns |
| Falls in context | Each fund's largest past falls and how long recovery took |
| Risk | How much an investment has moved in the past |
| After-tax | A worked tax example, and an estimate using your own parcels |
| Plan | Your target portfolio, what to buy each month, and other calculators |
| Research | Outside tools and the funds you do not follow |

## Weekly schedule

- Prices and news refresh every Saturday, Melbourne time (9am in summer, 8am in winter). GitHub can start it hours late.
- The News tab digest holds only changes to your funds (up to 5 each), the RBA cash rate decision (from the RBA's cash rate table) and the CPI figure (from the ABS release).
- A **Weekly digest** issue opens only when the digest has one of those. No issue means nothing new, or a source could not be read: the News tab says which.
- Every 1 July one **Yearly check** issue lists the end-of-year jobs and the annual tax settings review. On 3 July 2027 a one-off issue confirms the 30 June 2027 prices were saved.
- To get these by email, keep "Watch" switched on for this repository.
- Issues are public. Never write holdings, amounts or units in them.

## Where your data lives

- Your holdings, monthly amounts and brokerage are saved **only in the browser you typed them into**. Nothing is uploaded and nothing is in this repository.
- Phone and laptop each keep their own copy. Clearing site data removes it.
- Safari can delete a site's saved data after 7 days of use without a visit. On iPhone, add the dashboard to the Home Screen.
- Other pages on julianaxue-35.github.io share the same browser storage.

## Back up and restore

1. On **My holdings**, press **Export backup**. A file named `etf-holdings-backup-DATE.json` downloads.
2. Keep it somewhere private. Do not put it in this repository.
3. To restore, or to move to another device, press **Import backup**, choose the file, read what will change, then press **Replace my holdings**.

## If GitHub switches the schedule off

GitHub can switch off schedules in a public repository after 60 days without activity.

1. Open the repository's **Actions** tab.
2. Choose **Refresh ETF data** and press **Enable workflow**.
3. Press **Run workflow** to refresh straight away.
4. Do the same for **Yearly reminders** if it is off.

The dashboard warns you when data is more than 9 days old.

## For changes

Tests: `python -m pytest -q` and `node --test tests-js/*.test.js`. A change is only published if they pass. Bump `APP_VERSION` in `js/config.js` and add a line to `CHANGELOG.md`.
