import fs from "node:fs";
import path from "node:path";
import * as cheerio from "cheerio";
import matter from "gray-matter";
import TurndownService from "turndown";

const FEED_PATH = path.resolve(
  process.cwd(),
  "Blogs",
  "Swayam Ruparel_s Blog",
  "feed.atom"
);
const OUTPUT_DIR = path.resolve(process.cwd(), "content", "posts");

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function cleanBloggerHtml(rawHtml: string): {
  markdown: string;
  strippedImages: number;
} {
  const $ = cheerio.load(rawHtml, { xml: false });
  let strippedImages = 0;

  // Remove all <img> elements and empty image wrapper links/separators
  $("img").each((_, el) => {
    strippedImages += 1;
    const parentLink = $(el).closest("a");
    $(el).remove();
    if (
      parentLink.length &&
      parentLink.text().trim() === "" &&
      parentLink.find("*").length === 0
    ) {
      const sep = parentLink.closest("div.separator");
      parentLink.remove();
      if (sep.length && sep.text().trim() === "" && sep.find("img").length === 0) {
        sep.remove();
      }
    }
  });

  // Remove any leftover empty separator divs
  $("div.separator").each((_, el) => {
    if ($(el).text().trim() === "" && $(el).find("*").length === 0) {
      $(el).remove();
    }
  });

  // Unwrap inline styling spans while keeping their text/children
  $("span").each((_, el) => {
    $(el).replaceWith($(el).html() ?? "");
  });

  // Convert Blogger <div><br></div> spacers into paragraph breaks
  $("div").each((_, el) => {
    const html = ($(el).html() ?? "").trim();
    if (html === "" || /^<br\s*\/?>$/i.test(html)) {
      $(el).replaceWith("\n\n");
    }
  });

  const turndown = new TurndownService({
    headingStyle: "atx",
    bulletListMarker: "-",
    emDelimiter: "*",
    strongDelimiter: "**",
    codeBlockStyle: "fenced",
  });

  // Treat <div> as a clean block paragraph break
  turndown.addRule("bloggerDiv", {
    filter: "div",
    replacement: (content) => {
      const trimmed = content.trim();
      return trimmed ? `\n\n${trimmed}\n\n` : "\n\n";
    },
  });

  // Strip any stray <img> that might survive
  turndown.addRule("noImages", {
    filter: "img",
    replacement: () => "",
  });

  const bodyHtml = $("body").html() ?? rawHtml;
  const md = turndown
    .turndown(bodyHtml)
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { markdown: md, strippedImages };
}

function main() {
  if (!fs.existsSync(FEED_PATH)) {
    console.error(`feed.atom not found at ${FEED_PATH}`);
    process.exit(1);
  }

  const xml = fs.readFileSync(FEED_PATH, "utf8");
  const $ = cheerio.load(xml, { xmlMode: true });

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  let migrated = 0;
  let skippedDrafts = 0;
  let skippedPages = 0;
  const strippedReport: Array<{ title: string; count: number }> = [];
  const usedSlugs = new Set<string>();

  $("entry").each((_, entry) => {
    const $entry = $(entry);
    const type = $entry.find("blogger\\:type, type").first().text().trim();
    const status = $entry.find("blogger\\:status, status").first().text().trim();

    if (type !== "POST") {
      skippedPages += 1;
      return;
    }
    if (status !== "LIVE") {
      skippedDrafts += 1;
      return;
    }

    const title = $entry.find("title").first().text().trim() || "Untitled";
    const published = $entry.find("published").first().text().trim();
    const updated = $entry.find("updated").first().text().trim();
    const rawHtml = $entry.find("content").first().text();
    const legacyPath = $entry
      .find("blogger\\:filename, filename")
      .first()
      .text()
      .trim();

    const tags: string[] = [];
    $entry.find("category").each((__, cat) => {
      const term = $(cat).attr("term")?.trim();
      if (term) tags.push(term);
    });

    let baseSlug = "";
    if (legacyPath) {
      const match = legacyPath.match(/\/([^/]+)\.html$/i);
      if (match) baseSlug = slugify(match[1]);
    }
    if (!baseSlug) {
      baseSlug = slugify(title) || `post-${migrated + 1}`;
    }

    let slug = baseSlug;
    let suffix = 2;
    while (usedSlugs.has(slug)) {
      slug = `${baseSlug}-${suffix++}`;
    }
    usedSlugs.add(slug);

    const { markdown, strippedImages } = cleanBloggerHtml(rawHtml);
    if (strippedImages > 0) {
      strippedReport.push({ title, count: strippedImages });
    }

    const frontmatter: Record<string, unknown> = {
      title,
      slug,
      date: published || updated || new Date().toISOString(),
      tags,
      source: "blogger",
    };
    if (legacyPath) {
      frontmatter.legacyPath = legacyPath;
    }

    const fileContent = matter.stringify(markdown ? `${markdown}\n` : "", frontmatter);
    fs.writeFileSync(path.join(OUTPUT_DIR, `${slug}.md`), fileContent, "utf8");
    migrated += 1;
  });

  console.log(`Migrated LIVE posts: ${migrated}`);
  console.log(`Skipped DRAFT posts: ${skippedDrafts}`);
  console.log(`Skipped PAGE entries: ${skippedPages}`);
  console.log(`Output directory: ${OUTPUT_DIR}`);
  if (strippedReport.length > 0) {
    console.log("Stripped <img> tags from:");
    for (const item of strippedReport) {
      console.log(`  - ${item.title} (${item.count} image(s))`);
    }
  }
}

main();
