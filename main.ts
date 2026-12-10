// A script which converts the notifications from the Income Tax Department
// (incometaxindia.gov.in) RSS feed into a clean atom feed
// License: GPLv3

import { Atom } from "@feed/feed";
import { XMLParser } from "fast-xml-parser";

const SOURCE_URL = Deno.env.get("ITR_SOURCE_URL") ??
  "https://www.incometaxindia.gov.in/notification-rss-feed/-/asset_publisher/bxhj/rss";
const SITE_URL = "https://www.incometaxindia.gov.in";

let fileName = "feed.xml";

interface RssItem {
  title?: string;
  link?: string;
  description?: string;
  pubDate?: string;
  guid?: string | { "#text"?: string };
  "dc:creator"?: string;
  "dc:date"?: string;
}

// the source links carry a "?redirect=..." tracking parameter which
// changes between runs, so strip it to get a stable link and id
function cleanLink(url: string) {
  try {
    const u = new URL(url.trim(), SITE_URL);
    u.searchParams.delete("redirect");
    return u.toString();
  } catch {
    return url.trim();
  }
}

// prefer the ISO dc:date, fall back to the RFC 822 pubDate
function parseDate(item: RssItem) {
  for (const value of [item["dc:date"], item.pubDate]) {
    if (!value) continue;
    const d = new Date(value);
    if (!isNaN(d.getTime())) return d;
  }
  return new Date();
}

function escapeHtml(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatIST(d: Date) {
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " IST";
}

async function fetchSource(retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const r = await fetch(SOURCE_URL, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (X11; Linux x86_64) itrfeed (+https://github.com)",
          "Accept": "application/rss+xml, application/xml, text/xml",
        },
      });
      if (r.status != 200) {
        throw new Error(`HTTP ${r.status} ${r.statusText}`);
      }
      return await r.text();
    } catch (e) {
      console.warn(`Attempt ${attempt} failed: ${e}`);
      if (attempt < retries) {
        await new Promise((res) => setTimeout(res, attempt * 5000));
      }
    }
  }
  console.error("Failed to fetch the data");
  Deno.exit(1);
}

async function fetchPayload() {
  console.info("Fetching notifications from the Income Tax portal");
  const xml = await fetchSource();

  const parser = new XMLParser({
    ignoreAttributes: true,
    parseTagValue: false,
    trimValues: true,
    isArray: (name) => name == "item",
  });
  const data = parser.parse(xml);
  const channel = data?.rss?.channel;
  const items: RssItem[] = channel?.item ?? [];
  // newest first, the source list is not always in date order
  items.sort((a, b) => parseDate(b).getTime() - parseDate(a).getTime());

  if (!channel || items.length == 0) {
    console.error("No items found in the source feed");
    Deno.exit(1);
  }

  console.info(`Generating feed from ${items.length} items ...`);

  const lastUpdated = channel["dc:date"] ?? channel.pubDate;
  const atomFeed = new Atom({
    title: "Income Tax Notifications",
    description: "Notifications from the Income Tax Department, India",
    link: "https://www.incometaxindia.gov.in/notification",
    authors: [
      {
        name: "Income Tax Department, India",
        email: "test@example.org",
      },
    ],
    updated: lastUpdated ? new Date(lastUpdated) : new Date(),
    id: SITE_URL,
  });

  const seen = new Set<string>();
  for (const item of items) {
    const title = String(item.title ?? "").trim();
    const rawGuid = typeof item.guid == "object"
      ? item.guid["#text"]
      : item.guid;
    const link = cleanLink(String(item.link ?? rawGuid ?? SITE_URL));
    const id = cleanLink(String(rawGuid ?? link));
    if (!title || seen.has(id)) continue;
    seen.add(id);

    const date = parseDate(item);
    const creator = String(item["dc:creator"] ?? "").trim();
    const description = String(item.description ?? "").trim();

    // the source has empty descriptions, so build a small body
    const body = [
      `<p>${escapeHtml(title)}</p>`,
      description ? `<div>${description}</div>` : "",
      `<p>Published: ${formatIST(date)}</p>`,
      creator ? `<p>Uploaded by: ${escapeHtml(creator)}</p>` : "",
      `<p><a href="${escapeHtml(link)}">View on incometaxindia.gov.in</a></p>`,
    ].join("");

    atomFeed.addItem({
      title,
      link,
      id,
      updated: date,
      summary: title,
      content: {
        body,
        type: "html",
      },
    });
  }

  // export to a file
  try {
    Deno.writeTextFileSync(`${fileName}`, atomFeed.build());
    console.log(`Saved to ${fileName}`);
  } catch (e) {
    console.error(`failed to save file: ${fileName}\n${e}`);
    Deno.exit(1);
  }
}

function main() {
  const args = Deno.args;

  if (args.length == 1) {
    fileName = args[0];
  }

  fetchPayload();
}
main();
