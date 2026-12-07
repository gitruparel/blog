import { buildPostExcerpt } from "./brevo";
import type { D1Like, RuntimeEnv } from "./env";
import type {
  BlogPost,
  EmailNotificationJob,
  SubscriberCounts,
  SubscriberRecord,
  SubscriberStatus,
} from "./types";

function generateToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  const email = normalizeEmail(raw);
  if (!email || email.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export async function createOrRefreshPendingSubscriber(
  db: D1Like,
  rawEmail: string
): Promise<{
  action: "already_active" | "resent_pending" | "created_pending";
  subscriber: SubscriberRecord;
}> {
  const email = normalizeEmail(rawEmail);
  const now = new Date().toISOString();

  const existing = await db
    .prepare("SELECT * FROM subscribers WHERE email = ?1")
    .bind(email)
    .first<SubscriberRecord>();

  if (existing) {
    if (existing.status === "active") {
      return { action: "already_active", subscriber: existing };
    }

    const nextConfirmToken = generateToken();
    const nextUnsubscribeToken = existing.unsubscribe_token || generateToken();
    await db
      .prepare(
        `UPDATE subscribers
         SET status = 'pending',
             confirm_token = ?1,
             unsubscribe_token = ?2,
             unsubscribed_at = NULL,
             updated_at = ?3
         WHERE id = ?4`
      )
      .bind(nextConfirmToken, nextUnsubscribeToken, now, existing.id)
      .run();

    return {
      action: existing.status === "pending" ? "resent_pending" : "created_pending",
      subscriber: {
        ...existing,
        status: "pending",
        confirm_token: nextConfirmToken,
        unsubscribe_token: nextUnsubscribeToken,
        unsubscribed_at: null,
        updated_at: now,
      },
    };
  }

  const record: SubscriberRecord = {
    id: crypto.randomUUID(),
    email,
    status: "pending",
    confirm_token: generateToken(),
    unsubscribe_token: generateToken(),
    created_at: now,
    confirmed_at: null,
    unsubscribed_at: null,
    updated_at: now,
  };

  await db
    .prepare(
      `INSERT INTO subscribers (
        id, email, status, confirm_token, unsubscribe_token,
        created_at, confirmed_at, unsubscribed_at, updated_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, NULL, ?7)`
    )
    .bind(
      record.id,
      record.email,
      record.status,
      record.confirm_token,
      record.unsubscribe_token,
      record.created_at,
      record.updated_at
    )
    .run();

  return { action: "created_pending", subscriber: record };
}

export async function confirmSubscriberByToken(
  db: D1Like,
  token: string
): Promise<{ ok: boolean; alreadyConfirmed?: boolean; email?: string }> {
  const clean = token.trim();
  if (!clean) return { ok: false };

  const existing = await db
    .prepare("SELECT * FROM subscribers WHERE confirm_token = ?1")
    .bind(clean)
    .first<SubscriberRecord>();

  if (!existing) return { ok: false };

  if (existing.status === "active") {
    return { ok: true, alreadyConfirmed: true, email: existing.email };
  }

  const now = new Date().toISOString();
  await db
    .prepare(
      `UPDATE subscribers
       SET status = 'active',
           confirmed_at = COALESCE(confirmed_at, ?1),
           unsubscribed_at = NULL,
           updated_at = ?1
       WHERE id = ?2`
    )
    .bind(now, existing.id)
    .run();

  return { ok: true, alreadyConfirmed: false, email: existing.email };
}

export async function unsubscribeByToken(
  db: D1Like,
  token: string
): Promise<{ ok: boolean; alreadyUnsubscribed?: boolean }> {
  const clean = token.trim();
  if (!clean) return { ok: false };

  const existing = await db
    .prepare("SELECT * FROM subscribers WHERE unsubscribe_token = ?1")
    .bind(clean)
    .first<SubscriberRecord>();

  if (!existing) return { ok: false };

  if (existing.status === "unsubscribed") {
    return { ok: true, alreadyUnsubscribed: true };
  }

  const now = new Date().toISOString();
  await db
    .prepare(
      `UPDATE subscribers
       SET status = 'unsubscribed',
           unsubscribed_at = ?1,
           updated_at = ?1
       WHERE id = ?2`
    )
    .bind(now, existing.id)
    .run();

  return { ok: true, alreadyUnsubscribed: false };
}

export async function getSubscriberCounts(db: D1Like | undefined): Promise<SubscriberCounts> {
  if (!db) {
    return { active: 0, pending: 0, unsubscribed: 0, total: 0 };
  }

  const { results } = await db
    .prepare("SELECT status, COUNT(*) as cnt FROM subscribers GROUP BY status")
    .all<{ status: SubscriberStatus; cnt: number }>();

  const counts: SubscriberCounts = { active: 0, pending: 0, unsubscribed: 0, total: 0 };
  for (const row of results ?? []) {
    const n = Number(row.cnt ?? 0);
    if (row.status === "active") counts.active = n;
    else if (row.status === "pending") counts.pending = n;
    else if (row.status === "unsubscribed") counts.unsubscribed = n;
    counts.total += n;
  }
  return counts;
}

export async function listSubscribersForAdmin(db: D1Like | undefined): Promise<SubscriberRecord[]> {
  if (!db) return [];
  const { results } = await db
    .prepare("SELECT * FROM subscribers ORDER BY created_at DESC LIMIT 500")
    .all<SubscriberRecord>();
  return results ?? [];
}

export async function deleteSubscriberById(db: D1Like, id: string): Promise<void> {
  await db.prepare("DELETE FROM email_deliveries WHERE subscriber_id = ?1").bind(id).run();
  await db.prepare("DELETE FROM subscribers WHERE id = ?1").bind(id).run();
}

export async function setSubscriberStatusById(
  db: D1Like,
  id: string,
  status: SubscriberStatus
): Promise<void> {
  const now = new Date().toISOString();
  if (status === "unsubscribed") {
    await db
      .prepare(
        "UPDATE subscribers SET status = 'unsubscribed', unsubscribed_at = ?1, updated_at = ?1 WHERE id = ?2"
      )
      .bind(now, id)
      .run();
  } else if (status === "active") {
    await db
      .prepare(
        "UPDATE subscribers SET status = 'active', confirmed_at = COALESCE(confirmed_at, ?1), unsubscribed_at = NULL, updated_at = ?1 WHERE id = ?2"
      )
      .bind(now, id)
      .run();
  }
}

export interface DeliveryStatsRow {
  post_slug: string;
  sent: number;
  queued: number;
  failed: number;
  last_activity: string;
}

export async function getRecentDeliveryStats(
  db: D1Like | undefined
): Promise<DeliveryStatsRow[]> {
  if (!db) return [];
  const { results } = await db
    .prepare(
      `SELECT
         post_slug,
         SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) as sent,
         SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END) as queued,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
         MAX(COALESCE(sent_at, created_at)) as last_activity
       FROM email_deliveries
       GROUP BY post_slug
       ORDER BY last_activity DESC
       LIMIT 20`
    )
    .all<DeliveryStatsRow>();

  return (results ?? []).map((r) => ({
    post_slug: r.post_slug,
    sent: Number(r.sent ?? 0),
    queued: Number(r.queued ?? 0),
    failed: Number(r.failed ?? 0),
    last_activity: r.last_activity,
  }));
}

export async function enqueuePostNotifications(
  env: RuntimeEnv,
  post: BlogPost,
  options?: { forceResend?: boolean }
): Promise<{
  ok: boolean;
  queued: number;
  activeCount: number;
  skippedReason?: string;
}> {
  if (!env.DB) {
    return { ok: false, queued: 0, activeCount: 0, skippedReason: "D1 database (DB) is not bound." };
  }

  const { results: activeSubscribers } = await env.DB
    .prepare("SELECT * FROM subscribers WHERE status = 'active'")
    .all<SubscriberRecord>();

  const activeList = activeSubscribers ?? [];
  if (activeList.length === 0) {
    return { ok: true, queued: 0, activeCount: 0, skippedReason: "No active subscribers yet." };
  }

  if (!env.EMAIL_QUEUE) {
    return {
      ok: false,
      queued: 0,
      activeCount: activeList.length,
      skippedReason: "Cloudflare Queue (EMAIL_QUEUE) is not bound in this environment.",
    };
  }

  const { results: existingDeliveries } = await env.DB
    .prepare("SELECT id, subscriber_id, status FROM email_deliveries WHERE post_slug = ?1")
    .bind(post.slug)
    .all<{ id: string; subscriber_id: string; status: string }>();

  const existingBySub = new Map<string, { id: string; status: string }>();
  for (const row of existingDeliveries ?? []) {
    existingBySub.set(row.subscriber_id, { id: row.id, status: row.status });
  }

  const now = new Date().toISOString();
  const excerpt = buildPostExcerpt(post.contentMarkdown);
  const jobs: EmailNotificationJob[] = [];

  for (const sub of activeList) {
    const existing = existingBySub.get(sub.id);
    if (existing && existing.status === "sent" && !options?.forceResend) {
      continue;
    }

    const deliveryId = existing?.id ?? crypto.randomUUID();
    if (existing) {
      await env.DB
        .prepare("UPDATE email_deliveries SET status = 'queued', last_error = NULL WHERE id = ?1")
        .bind(deliveryId)
        .run();
    } else {
      await env.DB
        .prepare(
          `INSERT INTO email_deliveries (
             id, post_slug, subscriber_id, status, attempts, created_at
           ) VALUES (?1, ?2, ?3, 'queued', 0, ?4)`
        )
        .bind(deliveryId, post.slug, sub.id, now)
        .run();
    }

    jobs.push({
      type: "post_notification",
      deliveryId,
      post: {
        slug: post.slug,
        title: post.title,
        date: post.date,
        excerpt,
      },
      subscriber: {
        id: sub.id,
        email: sub.email,
        unsubscribeToken: sub.unsubscribe_token,
      },
    });
  }

  if (jobs.length === 0) {
    return {
      ok: true,
      queued: 0,
      activeCount: activeList.length,
      skippedReason: "All active subscribers have already received this post.",
    };
  }

  // Cloudflare Queues sendBatch accepts up to 100 messages per call
  for (let i = 0; i < jobs.length; i += 100) {
    const chunk = jobs.slice(i, i + 100).map((body) => ({ body }));
    await env.EMAIL_QUEUE.sendBatch(chunk);
  }

  return { ok: true, queued: jobs.length, activeCount: activeList.length };
}
