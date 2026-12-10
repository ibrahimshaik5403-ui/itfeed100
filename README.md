# itrfeed

A simple tool which converts the Notifications published by the Indian
[Income Tax Department](https://www.incometaxindia.gov.in) as RSS (atom) feeds
which can then be used in various integrations (like feed readers, bots)

Source feed:
[https://www.incometaxindia.gov.in/notification-rss-feed/-/asset_publisher/bxhj/rss](https://www.incometaxindia.gov.in/notification-rss-feed/-/asset_publisher/bxhj/rss)

Feed URL (refreshed every 12 hours):
[https://ibrahimshaik5403-ui.github.io/itrfeed/feed.xml](https://ibrahimshaik5403-ui.github.io/itrfeed/feed.xml)

## What it does

- Fetches the official notification RSS feed (with 3 retries)
- Removes the `?redirect=...` tracking parameter from links so that every
  notification keeps a stable link and id between refreshes
- Sorts the notifications newest first
- Fills the empty description of each item with the title, the published date
  and time in IST, the uploader name and a link to the notification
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
variable (useful for testing or if the department changes the URL)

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
