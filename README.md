# itrfeed

A simple tool which converts Indian income tax notifications into a clean atom
feed which can then be used in various integrations (like feed readers, bots)

Source feed (TaxGuru, "Income Tax Notifications"):
[https://taxguru.in/tag/income-tax-notifications/feed/](https://taxguru.in/tag/income-tax-notifications/feed/)

The official
[Income Tax Department feed](https://wm.incometaxindia.gov.in/notification-rss-feed/-/asset_publisher/bxhj/rss)
currently refuses automated access (HTTP 403), so TaxGuru's public feed is used
instead. Each item links to the article on taxguru.in.

Feed URL (refreshed every 12 hours):
[https://ibrahimshaik5403-ui.github.io/itfeed100/feed.xml](https://ibrahimshaik5403-ui.github.io/itfeed100/feed.xml)

## What it does

- Fetches the source RSS feed (with 3 retries)
- Removes any `?redirect=...` tracking parameter from links so that every
  notification keeps a stable link and id between refreshes
- Decodes character references such as `&#038;` in titles
- Sorts the notifications newest first
- Builds a description for each item with the title, the source summary, the
  published date and time in IST, the author name and a link to the article
- Saves the result as an atom feed

# Installation

## Build Requirements

- [Deno](https://deno.com)

## Usage

To run the script:

```
deno task run
```

This will generate the `feed.xml` in the same directory which can be copied to
any location of choice.

The script optionally accepts custom path to the feed file as first argument

```
deno task run /path/to/feed.xml
```

The source feed URL can be overridden with the `ITR_SOURCE_URL` environment
variable (useful for testing or to switch to another source)

```
ITR_SOURCE_URL=https://example.org/rss deno task run
```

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
