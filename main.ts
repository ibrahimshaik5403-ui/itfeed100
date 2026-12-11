// Collects Indian regulatory notifications (income tax, company law, excise,
// finance, CA/CS/CMA, DGFT, RBI, SEBI) from the RSS feeds listed in
// sources.json, saves every notification ever seen to a JSON store, and
// publishes atom feeds (all categories and one per category), the JSON store
// and a simple HTML page.
// License: GPLv3

import { XMLParser } from "fast-xml-parser";

// ---------- configuration ----------

interface SourceConfig {
  name: string;
  url: string;
  // remove a "Category | " prefix from titles (TaxGuru adds one)
  stripTitlePrefix?: boolean;
  // only keep items whose link matches this regular expression
  includeLinks?: string;
}

interface CategoryConfig {
  slug: string;
  name: string;
  sources: SourceConfig[];
}

interface Config {
  categories: CategoryConfig[];
}

// most recent entries written to each atom feed (the JSON keeps everything)
// feed.xml takes the latest ALL_FEED_PER_CATEGORY of every category, so a
// busy category never pushes a quieter one out of the combined feed
const ALL_FEED_PER_CATEGORY = 100;
const CATEGORY_FEED_LIMIT = 200;
const PAGE_PER_CATEGORY = 50;

// ---------- stored data ----------

interface Notification {
  id: string;
  title: string;
  link: string;
  categories: string[];
  source: string;
  published: string;
  firstSeen: string;
  summary: string;
}

interface Store {
  updated: string;
  items: Notification[];
}

// ---------- helpers ----------

interface RssItem {
  title?: string;
  link?: string;
  description?: string;
  pubDate?: string;
  guid?: string | { "#text"?: string };
  "dc:date"?: string;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
  rupee: "₹",
};

// the XML parser leaves numeric character references (e.g. &#038;, common in
// WordPress feeds) and HTML entities as is, so decode them for plain text
function decodeEntities(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] != "#") return NAMED_ENTITIES[code.toLowerCase()] ?? m;
    const n = code[1].toLowerCase() == "x"
      ? parseInt(code.slice(2), 16)
      : parseInt(code.slice(1), 10);
    try {
      return String.fromCodePoint(n);
    } catch {
      return m;
    }
  });
}

function toPlainText(html: string) {
  return decodeEntities(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]*>/g, " "),
  ).replace(/\s+/g, " ").trim();
}

function escapeXml(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function cleanLink(url: string, base: string) {
  try {
    const u = new URL(url.trim(), base);
    u.searchParams.delete("redirect");
    return u.toString();
  } catch {
    return url.trim();
  }
}

// Indian sources often omit the time zone (RBI) or use odd formats
// (SEBI: "10 Dec, 2026 +0530"), so normalise before parsing; dates without a
// time zone are taken as IST
function parseDate(value?: string) {
  if (!value) return undefined;
  let v = String(value).trim().replace(/^(\d{1,2} \w{3}),/, "$1");
  if (!/(Z|[+-]\d{2}:?\d{2}|GMT|UTC)$/i.test(v)) {
    v = /^\d{4}-\d{2}-\d{2}T/.test(v) ? `${v}+05:30` : `${v} +0530`;
  }
  const d = new Date(v);
  return isNaN(d.getTime()) ? undefined : d;
}

function formatIST(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " IST";
}

function truncate(s: string, max: number) {
  return s.length <= max ? s : s.slice(0, max - 1).trimEnd() + "…";
}

// ---------- fetching ----------

async function fetchText(url: string, retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const r = await fetch(url, {
        headers: {
          "User-Agent": "itrfeed (+https://github.com)",
          "Accept": "application/rss+xml, application/xml, text/xml",
        },
        signal: AbortSignal.timeout(60_000),
      });
      if (r.status != 200) {
        await r.body?.cancel();
        throw new Error(`HTTP ${r.status} ${r.statusText}`);
      }
      return await r.text();
    } catch (e) {
      console.warn(`  attempt ${attempt} failed: ${e}`);
      if (attempt < retries) {
        await new Promise((res) => setTimeout(res, attempt * 5000));
      }
    }
  }
  return undefined;
}

const parser = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false,
  trimValues: true,
  isArray: (name) => name == "item",
});

async function fetchSource(
  category: CategoryConfig,
  source: SourceConfig,
  now: string,
) {
  console.info(`[${category.name}] ${source.url}`);
  const xml = await fetchText(source.url);
  if (xml == undefined) {
    console.error(`  failed, keeping previously saved items`);
    return undefined;
  }

  let items: RssItem[];
  try {
    items = parser.parse(xml)?.rss?.channel?.item ?? [];
  } catch (e) {
    console.error(`  could not parse the feed: ${e}`);
    return undefined;
  }

  const include = source.includeLinks
    ? new RegExp(source.includeLinks)
    : undefined;
  const result: Notification[] = [];
  for (const item of items) {
    let title = toPlainText(String(item.title ?? ""));
    if (source.stripTitlePrefix) {
      title = title.replace(/^[^|]{2,40}\s\|\s+/, "");
    }
    const rawGuid = typeof item.guid == "object"
      ? item.guid["#text"]
      : item.guid;
    const link = cleanLink(
      decodeEntities(String(item.link ?? rawGuid ?? "")),
      source.url,
    );
    if (!title || !link) continue;
    if (include && !include.test(link)) continue;

    const id = rawGuid ? cleanLink(decodeEntities(rawGuid), source.url) : link;
    const published = parseDate(item["dc:date"]) ?? parseDate(item.pubDate);
    const summary = toPlainText(String(item.description ?? ""))
      // TaxGuru appends "The post <title> appeared first on TaxGuru."
      .replace(/\s*The post .* appeared first on [^.]+\.\s*$/, "");

    result.push({
      id,
      title,
      link,
      categories: [category.name],
      source: source.name,
      published: (published ?? new Date(now)).toISOString(),
      firstSeen: now,
      summary: truncate(summary, 500),
    });
  }
  console.info(`  ${result.length} items`);
  return result;
}

// ---------- store ----------

function loadStore(path: string): Store {
  try {
    const store = JSON.parse(Deno.readTextFileSync(path)) as Store;
    if (Array.isArray(store.items)) return store;
  } catch (e) {
    if (!(e instanceof Deno.errors.NotFound)) {
      console.error(`could not read ${path}: ${e}`);
      Deno.exit(1);
    }
  }
  return { updated: "", items: [] };
}

function merge(store: Store, fetched: Notification[]) {
  const byId = new Map(store.items.map((n) => [n.id, n]));
  let added = 0;
  for (const n of fetched) {
    const existing = byId.get(n.id);
    if (existing) {
      for (const c of n.categories) {
        if (!existing.categories.includes(c)) existing.categories.push(c);
      }
    } else {
      byId.set(n.id, n);
      added++;
    }
  }
  const items = [...byId.values()].sort((a, b) =>
    b.published.localeCompare(a.published) ||
    b.firstSeen.localeCompare(a.firstSeen)
  );
  return { items, added };
}

// ---------- output ----------

function buildAtom(
  id: string,
  title: string,
  subtitle: string,
  items: Notification[],
  updated: string,
  // start every title with its categories, e.g. "[Income Tax] ..."
  prefixCategory = false,
) {
  const parts = [
    `<?xml version="1.0" encoding="UTF-8"?>\n`,
    `<feed xmlns="http://www.w3.org/2005/Atom">\n`,
    `  <id>${escapeXml(id)}</id>\n`,
    `  <title>${escapeXml(title)}</title>\n`,
    `  <subtitle>${escapeXml(subtitle)}</subtitle>\n`,
    `  <updated>${updated}</updated>\n`,
    `  <author><name>itrfeed</name></author>\n`,
    `  <generator>itrfeed</generator>\n`,
  ];
  for (const n of items) {
    const title = prefixCategory
      ? `[${n.categories.join(", ")}] ${n.title}`
      : n.title;
    const body = [
      n.summary ? `<p>${escapeXml(n.summary)}</p>` : "",
      `<p>Category: ${escapeXml(n.categories.join(", "))}<br>`,
      `Source: ${escapeXml(n.source)}<br>`,
      `Published: ${formatIST(n.published)}</p>`,
      `<p><a href="${escapeXml(n.link)}">Read the notification</a></p>`,
    ].join("");
    parts.push(
      `  <entry>\n`,
      `    <id>${escapeXml(n.id)}</id>\n`,
      `    <title>${escapeXml(title)}</title>\n`,
      `    <link rel="alternate" href="${escapeXml(n.link)}"/>\n`,
      `    <published>${n.published}</published>\n`,
      `    <updated>${n.published}</updated>\n`,
      `    <author><name>${escapeXml(n.source)}</name></author>\n`,
      ...n.categories.map((c) =>
        `    <category term="${escapeXml(c)}" label="${escapeXml(c)}"/>\n`
      ),
      `    <summary>${
        escapeXml(truncate(n.summary || n.title, 300))
      }</summary>\n`,
      `    <content type="html">${escapeXml(body)}</content>\n`,
      `  </entry>\n`,
    );
  }
  parts.push(`</feed>\n`);
  return parts.join("");
}

function buildPage(config: Config, items: Notification[], updated: string) {
  const nav = config.categories.map((c) =>
    `<a href="#${escapeXml(c.slug)}">${escapeXml(c.name)}</a>`
  ).join(" · ");
  const sections = config.categories.map((c) => {
    const inCategory = items.filter((n) => n.categories.includes(c.name));
    const rows = inCategory.slice(0, PAGE_PER_CATEGORY).map((n) =>
      `<tr><td>${escapeXml(formatIST(n.published))}</td>` +
      `<td><a href="${escapeXml(n.link)}">${escapeXml(n.title)}</a></td>` +
      `<td>${escapeXml(n.source)}</td></tr>`
    ).join("\n");
    return `<section id="${escapeXml(c.slug)}">
<h2>${escapeXml(c.name)} <small>${inCategory.length} saved ·
<a href="feeds/${
      escapeXml(c.slug)
    }.xml">feed</a> · <a href="#top">top</a></small></h2>
<table>
<thead><tr><th>Published</th><th>Title</th><th>Source</th></tr></thead>
<tbody>
${rows || `<tr><td colspan="3">No notifications yet</td></tr>`}
</tbody>
</table>
</section>`;
  }).join("\n");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Regulatory notifications feed</title>
<link rel="alternate" type="application/atom+xml" title="All notifications" href="feed.xml">
<style>
body { font: 15px/1.5 system-ui, sans-serif; margin: 2rem auto; max-width: 70rem; padding: 0 1rem; color: #1a1a1a; }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; padding: .4rem .6rem; border-bottom: 1px solid #ddd; vertical-align: top; }
th { background: #f4f4f4; }
td:first-child { white-space: nowrap; width: 11rem; }
td:last-child { width: 9rem; }
a { color: #0b57d0; }
nav { position: sticky; top: 0; background: #fff; padding: .6rem 0; border-bottom: 1px solid #ddd; }
section { margin-top: 2rem; scroll-margin-top: 3rem; }
h2 small { font-size: .8rem; font-weight: normal; color: #555; }
</style>
</head>
<body id="top">
<h1>Regulatory notifications</h1>
<p>${items.length} notifications saved. Last updated ${
    escapeXml(formatIST(updated))
  }. Subscribe to everything in one feed:
<a href="feed.xml">feed.xml</a> (each title starts with its category) ·
<a href="notifications.json">all saved notifications (JSON)</a></p>
<nav>${nav}</nav>
${sections}
</body>
</html>
`;
}

// the published notifications.json: every saved notification, grouped by
// category and indented so that it reads clearly in a browser
function buildJson(config: Config, items: Notification[], updated: string) {
  return JSON.stringify(
    {
      updated: formatIST(updated),
      total: items.length,
      categories: config.categories.map((c) => {
        const inCategory = items.filter((n) => n.categories.includes(c.name));
        return {
          category: c.name,
          count: inCategory.length,
          feed: `feeds/${c.slug}.xml`,
          notifications: inCategory.map((n) => ({
            title: n.title,
            date: formatIST(n.published),
            source: n.source,
            link: n.link,
            summary: n.summary,
            ...(n.categories.length > 1
              ? { alsoIn: n.categories.filter((x) => x != c.name) }
              : {}),
            published: n.published,
          })),
        };
      }),
    },
    null,
    2,
  ) + "\n";
}

function write(path: string, content: string) {
  const dir = path.replace(/[\\/][^\\/]*$/, "");
  if (dir != path) Deno.mkdirSync(dir, { recursive: true });
  Deno.writeTextFileSync(path, content);
}

// ---------- main ----------

async function main() {
  // usage: main.ts [data file] [output directory]
  const dataFile = Deno.args[0] ?? "data/notifications.json";
  const outDir = Deno.args[1] ?? "public";

  const config = JSON.parse(
    Deno.readTextFileSync(new URL("./sources.json", import.meta.url)),
  ) as Config;
  const store = loadStore(dataFile);
  const now = new Date().toISOString();

  const fetched: Notification[] = [];
  let failures = 0;
  let total = 0;
  for (const category of config.categories) {
    for (const source of category.sources) {
      total++;
      const items = await fetchSource(category, source, now);
      if (items == undefined) failures++;
      else fetched.push(...items);
    }
  }

  const { items, added } = merge(store, fetched);
  console.info(
    `${added} new notifications, ${items.length} saved in total, ` +
      `${failures} of ${total} sources failed`,
  );
  if (failures == total && store.items.length == 0) {
    console.error("No source could be fetched and nothing is saved yet");
    Deno.exit(1);
  }

  const updated = added > 0 || !store.updated ? now : store.updated;
  write(
    dataFile,
    JSON.stringify({ updated, items } satisfies Store, null, 1) + "\n",
  );

  const inAllFeed = new Set<string>();
  for (const c of config.categories) {
    items.filter((n) => n.categories.includes(c.name))
      .slice(0, ALL_FEED_PER_CATEGORY)
      .forEach((n) => inAllFeed.add(n.id));
  }
  write(
    `${outDir}/feed.xml`,
    buildAtom(
      "urn:itrfeed:all",
      "Regulatory Notifications (India)",
      `All categories: ${config.categories.map((c) => c.name).join(", ")}`,
      items.filter((n) => inAllFeed.has(n.id)),
      updated,
      true,
    ),
  );
  for (const c of config.categories) {
    write(
      `${outDir}/feeds/${c.slug}.xml`,
      buildAtom(
        `urn:itrfeed:${c.slug}`,
        `${c.name} Notifications`,
        `${c.name} notifications, India`,
        items.filter((n) => n.categories.includes(c.name)).slice(
          0,
          CATEGORY_FEED_LIMIT,
        ),
        updated,
      ),
    );
  }
  write(`${outDir}/notifications.json`, buildJson(config, items, updated));
  write(`${outDir}/index.html`, buildPage(config, items, updated));
  console.info(`Saved ${dataFile} and the feeds in ${outDir}/`);

  // show a partly failed run as a warning in GitHub Actions; the run still
  // succeeds so that everything that could be fetched gets published
  if (failures > 0 && Deno.env.get("GITHUB_ACTIONS")) {
    console.log(`::warning::${failures} of ${total} sources failed`);
  }
}

main();
