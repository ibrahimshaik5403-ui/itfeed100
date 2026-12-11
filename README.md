# itrfeed

Collects Indian regulatory notifications into clean RSS 2.0 feeds, which can
then be used in various integrations (like feed readers, bots). Every
notification ever seen is saved, with its category, title, source and link.

Site and feeds (refreshed every 3 hours):

- Overview page:
  [https://ibrahimshaik5403-ui.github.io/itfeed100/](https://ibrahimshaik5403-ui.github.io/itfeed100/)
- All categories in one feed (each title starts with its category, e.g.
  `[Income Tax] ...`):
  [https://ibrahimshaik5403-ui.github.io/itfeed100/feed.xml](https://ibrahimshaik5403-ui.github.io/itfeed100/feed.xml)
- One feed per category:
  `https://ibrahimshaik5403-ui.github.io/itfeed100/feeds/<category>.xml`
- All saved notifications as JSON:
  [https://ibrahimshaik5403-ui.github.io/itfeed100/notifications.json](https://ibrahimshaik5403-ui.github.io/itfeed100/notifications.json)

## Categories and sources

| Category      | Feed file               | Sources                                                             |
| ------------- | ----------------------- | ------------------------------------------------------------------- |
| Income Tax    | `feeds/income-tax.xml`  | TaxGuru "Income Tax Notifications"                                  |
| Company Law   | `feeds/company-law.xml` | TaxGuru "Company Law Notifications"                                 |
| Excise        | `feeds/excise.xml`      | TaxGuru "Excise Duty Notifications"                                 |
| Finance       | `feeds/finance.xml`     | TaxGuru "Ministry of Finance"                                       |
| CA / CS / CMA | `feeds/ca-cs-cma.xml`   | TaxGuru "CA, CS, CMA" category, "ICAI" and "ICSI" tags              |
| DGFT          | `feeds/dgft.xml`        | TaxGuru "DGFT Notifications"                                        |
| RBI           | `feeds/rbi.xml`         | RBI official notifications feed, TaxGuru "RBI Notifications"        |
| SEBI          | `feeds/sebi.xml`        | SEBI official feed (legal items only), TaxGuru "SEBI Notifications" |

The sources are listed in [sources.json](sources.json): add, remove or change a
feed there, no code change is needed. Each source can set
`"stripTitlePrefix": true` to remove a `Category |` prefix from titles, and
`"includeLinks"` (a regular expression) to keep only matching links.

The official Income Tax Department feed refuses automated access (HTTP 403), so
it is not used.

## What it does

- Fetches every source feed (with 3 retries each); a source that fails is
  skipped for that run and its saved notifications are kept
- Saves every new notification to `data/notifications.json` with its id, title,
  link, categories, source, published date, the date it was first seen and a
  short summary; the scheduled workflow commits this file, so nothing is ever
  lost
- A notification found in more than one category is saved once with all its
  categories
- Removes `?redirect=...` tracking parameters and decodes entities such as
  `&#038;` in titles; dates without a time zone are taken as IST
- Writes to the output folder:
  - `feed.xml`: one RSS feed with every saved notification from all categories,
    each title starting with its category, e.g. `[RBI] ...`
  - `feeds/<category>.xml`: every saved notification of that category
  - `notifications.json`: all saved notifications, grouped by category, with
    each item's title, date (IST), source, link and summary
  - `index.html`: an overview page with a section for each category (latest 50
    each) and a menu to jump between them

# Installation

## Build Requirements

- [Deno](https://deno.com)

## Usage

```
deno task run [data file] [output folder]
```

The defaults are `data/notifications.json` and `public`.

To compile as binary:

```
deno task build
```

For development:

```
deno task dev
```

# License

This script is licensed under the GNU `GPLv3`
