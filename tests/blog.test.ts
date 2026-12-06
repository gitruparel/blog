import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import matter from "gray-matter";
import { createSessionToken, verifyAdminPassword, verifySessionToken } from "../src/lib/auth";
import { deletePostInD1, getD1Stats, syncAllPostsToD1, upsertPostInD1 } from "../src/lib/d1-backup";
import type { D1Like, D1PreparedStatementLike } from "../src/lib/env";
import { normalizeObsidianMarkdown, renderMarkdownToHtml } from "../src/lib/obsidian";
import type { BlogPost } from "../src/lib/types";

test("normalizeObsidianMarkdown infers metadata, strips images/comments, converts Obsidian syntax", async () => {
  const input = [
    "# Systems and Simplicity",
    "",
    "%% internal todo: revise later %%",
    "Look at ![[diagram.png]] and ![alt text](https://example.com/pic.jpg) plus <img src=\"x.png\" />.",
    "",
    "See [[Private Social Networks|that note]] and ==key insight==.",
    "",
    "> [!note] Remember",
    "> Keep writing.",
  ].join("\n");

  const result = normalizeObsidianMarkdown(input, {
    filename: "Systems Note.md",
    dateOverride: "2026-12-07T00:00:00.000Z",
  });

  assert.equal(result.title, "Systems and Simplicity");
  assert.equal(result.slug, "systems-and-simplicity");
  assert.equal(result.strippedImages.length, 3);
  assert.equal(result.strippedComments, 1);
  assert.equal(result.convertedWikilinks, 1);
  assert.ok(!result.contentMarkdown.includes("diagram.png"));
  assert.ok(!result.contentMarkdown.includes("pic.jpg"));
  assert.ok(!result.contentMarkdown.includes("<img"));
  assert.ok(!result.contentMarkdown.includes("internal todo"));
  assert.ok(result.contentMarkdown.includes("[that note](/blog/private-social-networks)"));
  assert.ok(result.contentMarkdown.includes("**Note — Remember**"));

  const html = await renderMarkdownToHtml(result.contentMarkdown);
  assert.ok(html.includes("<mark>key insight</mark>"));
  assert.ok(!html.includes("<img"));
});

test("auth password hashing and HMAC session roundtrip", async () => {
  const salt = crypto.randomBytes(16).toString("hex");
  const iterations = 100_000;
  const derived = crypto
    .pbkdf2Sync("correct-horse-battery", Buffer.from(salt, "hex"), iterations, 32, "sha256")
    .toString("hex");
  const storedHash = `pbkdf2_sha256$${iterations}$${salt}$${derived}`;

  assert.equal(await verifyAdminPassword("correct-horse-battery", storedHash), true);
  assert.equal(await verifyAdminPassword("wrong-pass", storedHash), false);

  const secret = "test-session-secret-32-chars-min";
  const token = await createSessionToken(secret, 1_700_000_000_000);
  assert.equal(await verifySessionToken(token, secret, 1_700_000_010_000), true);
  assert.equal(await verifySessionToken(`${token}x`, secret, 1_700_000_010_000), false);
  assert.equal(await verifySessionToken(token, secret, 1_701_000_000_000), false);
});

test("d1-backup handles missing binding and mocked D1 operations cleanly", async () => {
  const samplePost: BlogPost = {
    slug: "test-post",
    title: "Test Post",
    date: "2026-12-07T00:00:00.000Z",
    tags: ["Notes"],
    source: "obsidian",
    contentMarkdown: "Hello world",
    rawMarkdown: "---\ntitle: Test Post\n---\nHello world\n",
  };

  const missingRes = await upsertPostInD1(undefined, samplePost);
  assert.equal(missingRes.ok, false);
  assert.equal(missingRes.reason, "unconfigured");

  const executed: string[] = [];
  const mockDb: D1Like = {
    prepare(query: string): D1PreparedStatementLike {
      return {
        bind() {
          return this;
        },
        async run() {
          executed.push(query.trim().slice(0, 12));
          return { success: true };
        },
        async first<T>() {
          return { total: 46, lastUpdated: "2026-12-07T00:00:00.000Z" } as T;
        },
        async all<T>() {
          return { results: [] as T[] };
        },
      };
    },
    async batch(statements) {
      for (const s of statements) await s.run();
      return [];
    },
  };

  assert.equal((await upsertPostInD1(mockDb, samplePost)).ok, true);
  assert.equal((await syncAllPostsToD1(mockDb, [samplePost])).syncedCount, 1);
  assert.equal((await deletePostInD1(mockDb, "test-post")).ok, true);
  const stats = await getD1Stats(mockDb);
  assert.equal(stats.available, true);
  assert.equal(stats.count, 46);
  assert.equal(executed.length, 3);
});

test("migrated Blogger corpus has 46 valid text-only LIVE markdown files", () => {
  const postsDir = path.resolve(process.cwd(), "content", "posts");
  const files = fs.readdirSync(postsDir).filter((f) => f.endsWith(".md"));
  assert.equal(files.length, 46);

  for (const file of files) {
    const raw = fs.readFileSync(path.join(postsDir, file), "utf8");
    const parsed = matter(raw);
    assert.ok(typeof parsed.data.title === "string" && parsed.data.title.length > 0, file);
    assert.ok(typeof parsed.data.slug === "string" && parsed.data.slug.length > 0, file);
    assert.ok(!Number.isNaN(Date.parse(String(parsed.data.date))), file);
    assert.equal(parsed.data.source, "blogger", file);
    assert.ok(!/<img\b/i.test(parsed.content), `Found <img> in ${file}`);
    assert.ok(!/!\[[^\]]*\]\([^)]+\)/.test(parsed.content), `Found markdown image in ${file}`);
  }
});
