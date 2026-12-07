import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import matter from "gray-matter";
import { createSessionToken, verifyAdminPassword, verifySessionToken } from "../src/lib/auth";
import { buildPostExcerpt } from "../src/lib/brevo";
import { deletePostInD1, getD1Stats, syncAllPostsToD1, upsertPostInD1 } from "../src/lib/d1-backup";
import { processEmailNotificationBatch } from "../src/lib/email-queue";
import type { D1Like, D1PreparedStatementLike, QueueLike, RuntimeEnv } from "../src/lib/env";
import { normalizeObsidianMarkdown, renderMarkdownToHtml } from "../src/lib/obsidian";
import {
  confirmSubscriberByToken,
  createOrRefreshPendingSubscriber,
  enqueuePostNotifications,
  unsubscribeByToken,
} from "../src/lib/subscribers";
import type { BlogPost, EmailNotificationJob, SubscriberRecord } from "../src/lib/types";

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

test("buildPostExcerpt strips markdown formatting cleanly", () => {
  const md = "# Title\n\nHere is a **bold** [link](https://example.com) and ==highlight==.";
  assert.equal(buildPostExcerpt(md, 100), "Title Here is a bold link and highlight.");
});

test("subscriber double opt-in, duplicate prevention, enqueue, and queue delivery", async () => {
  const subscribers = new Map<string, SubscriberRecord>();
  const deliveries = new Map<string, { id: string; post_slug: string; subscriber_id: string; status: string; attempts: number }>();

  const mockDb: D1Like = {
    prepare(query: string): D1PreparedStatementLike {
      let bound: unknown[] = [];
      return {
        bind(...values: unknown[]) {
          bound = values;
          return this;
        },
        async run() {
          if (query.startsWith("INSERT INTO subscribers")) {
            const rec: SubscriberRecord = {
              id: String(bound[0]),
              email: String(bound[1]),
              status: "pending",
              confirm_token: String(bound[3]),
              unsubscribe_token: String(bound[4]),
              created_at: String(bound[5]),
              confirmed_at: null,
              unsubscribed_at: null,
              updated_at: String(bound[6]),
            };
            subscribers.set(rec.id, rec);
          } else if (query.includes("SET status = 'pending'")) {
            const sub = subscribers.get(String(bound[3]));
            if (sub) {
              sub.status = "pending";
              sub.confirm_token = String(bound[0]);
              sub.unsubscribe_token = String(bound[1]);
              sub.unsubscribed_at = null;
            }
          } else if (query.includes("SET status = 'active'")) {
            const sub = subscribers.get(String(bound[1]));
            if (sub) {
              sub.status = "active";
              sub.confirmed_at = String(bound[0]);
            }
          } else if (query.includes("SET status = 'unsubscribed'")) {
            const sub = subscribers.get(String(bound[1]));
            if (sub) {
              sub.status = "unsubscribed";
              sub.unsubscribed_at = String(bound[0]);
            }
          } else if (query.startsWith("INSERT INTO email_deliveries")) {
            deliveries.set(String(bound[0]), {
              id: String(bound[0]),
              post_slug: String(bound[1]),
              subscriber_id: String(bound[2]),
              status: "queued",
              attempts: 0,
            });
          } else if (query.includes("SET status = 'sent'")) {
            const del = deliveries.get(String(bound[2]));
            if (del) {
              del.status = "sent";
              del.attempts += 1;
            }
          } else if (query.includes("SET status = 'failed'")) {
            const del = deliveries.get(String(bound[1]));
            if (del) {
              del.status = "failed";
              del.attempts += 1;
            }
          }
          return { success: true };
        },
        async first<T>() {
          if (query.includes("FROM subscribers WHERE email")) {
            const email = String(bound[0]);
            return ([...subscribers.values()].find((s) => s.email === email) ?? null) as T | null;
          }
          if (query.includes("FROM subscribers WHERE confirm_token")) {
            const token = String(bound[0]);
            return ([...subscribers.values()].find((s) => s.confirm_token === token) ?? null) as T | null;
          }
          if (query.includes("FROM subscribers WHERE unsubscribe_token")) {
            const token = String(bound[0]);
            return ([...subscribers.values()].find((s) => s.unsubscribe_token === token) ?? null) as T | null;
          }
          if (query.includes("FROM subscribers WHERE id")) {
            return (subscribers.get(String(bound[0])) ?? null) as T | null;
          }
          if (query.includes("SELECT status FROM email_deliveries WHERE id")) {
            const del = deliveries.get(String(bound[0]));
            return (del ? { status: del.status } : null) as T | null;
          }
          return null;
        },
        async all<T>() {
          if (query.includes("FROM subscribers WHERE status = 'active'")) {
            return {
              results: [...subscribers.values()].filter((s) => s.status === "active") as T[],
            };
          }
          if (query.includes("FROM email_deliveries WHERE post_slug")) {
            const slug = String(bound[0]);
            return {
              results: [...deliveries.values()].filter((d) => d.post_slug === slug) as T[],
            };
          }
          return { results: [] as T[] };
        },
      };
    },
    async batch() {
      return [];
    },
  };

  // 1. Double opt-in & duplicate prevention
  const first = await createOrRefreshPendingSubscriber(mockDb, "Reader@Example.com");
  assert.equal(first.action, "created_pending");
  assert.equal(first.subscriber.email, "reader@example.com");

  const confirmed = await confirmSubscriberByToken(mockDb, first.subscriber.confirm_token);
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.alreadyConfirmed, false);

  const dup = await createOrRefreshPendingSubscriber(mockDb, "reader@example.com");
  assert.equal(dup.action, "already_active");

  // 2. Queue notifications on new post
  const queuedJobs: EmailNotificationJob[] = [];
  const mockQueue: QueueLike = {
    async send(msg) {
      queuedJobs.push(msg);
    },
    async sendBatch(msgs) {
      for (const m of msgs) queuedJobs.push(m.body);
    },
  };

  const env: RuntimeEnv = {
    GITHUB_OWNER: "gitruparel",
    GITHUB_REPO: "blog",
    GITHUB_BRANCH: "main",
    BREVO_API_KEY: "test-brevo-key",
    BREVO_SENDER_EMAIL: "swayam.ruparel@gmail.com",
    BREVO_SENDER_NAME: "Swayam Ruparel",
    SITE_URL: "https://swayamruparel.com/blog",
    USE_LOCAL_CONTENT: true,
    DB: mockDb,
    EMAIL_QUEUE: mockQueue,
  };

  const post: BlogPost = {
    slug: "on-building",
    title: "On building things that matter",
    date: "2026-12-07T00:00:00.000Z",
    tags: [],
    source: "obsidian",
    contentMarkdown: "Short essay content for readers.",
    rawMarkdown: "---\ntitle: On building things that matter\n---\nShort essay content for readers.\n",
  };

  const enqueued = await enqueuePostNotifications(env, post);
  assert.equal(enqueued.queued, 1);
  assert.equal(queuedJobs.length, 1);

  // 3. Process queue batch with mocked Brevo fetch
  const origFetch = globalThis.fetch;
  let acked = 0;
  let retried = 0;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ messageId: "<msg-1>" }), { status: 201 })) as typeof fetch;

  try {
    await processEmailNotificationBatch(
      {
        messages: [
          {
            body: queuedJobs[0],
            ack: () => {
              acked += 1;
            },
            retry: () => {
              retried += 1;
            },
          },
        ],
      },
      {
        DB: mockDb,
        BREVO_API_KEY: "test-brevo-key",
        BREVO_SENDER_EMAIL: "swayam.ruparel@gmail.com",
        SITE_URL: "https://swayamruparel.com/blog",
      }
    );
  } finally {
    globalThis.fetch = origFetch;
  }

  assert.equal(acked, 1);
  assert.equal(retried, 0);

  // Duplicate enqueue for same post should skip already-sent
  const dupEnqueue = await enqueuePostNotifications(env, post);
  assert.equal(dupEnqueue.queued, 0);

  // 4. Unsubscribe flow
  const unsub = await unsubscribeByToken(mockDb, first.subscriber.unsubscribe_token);
  assert.equal(unsub.ok, true);
  assert.equal(unsub.alreadyUnsubscribed, false);
});
