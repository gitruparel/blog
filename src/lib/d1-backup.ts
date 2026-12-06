import type { D1Like } from "./env";
import type { BackupStatus, BlogPost } from "./types";

const UPSERT_SQL = `
INSERT INTO blog_posts (
  slug, title, published_at, tags, raw_markdown, content_markdown,
  source, legacy_path, github_sha, updated_at
) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
ON CONFLICT(slug) DO UPDATE SET
  title = excluded.title,
  published_at = excluded.published_at,
  tags = excluded.tags,
  raw_markdown = excluded.raw_markdown,
  content_markdown = excluded.content_markdown,
  source = excluded.source,
  legacy_path = excluded.legacy_path,
  github_sha = excluded.github_sha,
  updated_at = excluded.updated_at
`;

export async function upsertPostInD1(
  db: D1Like | undefined,
  post: BlogPost
): Promise<BackupStatus> {
  if (!db) {
    return {
      ok: false,
      reason: "unconfigured",
      message: "Cloudflare D1 binding (DB) is not configured in this environment.",
    };
  }

  try {
    const now = new Date().toISOString();
    await db
      .prepare(UPSERT_SQL)
      .bind(
        post.slug,
        post.title,
        post.date,
        JSON.stringify(post.tags ?? []),
        post.rawMarkdown,
        post.contentMarkdown,
        post.source,
        post.legacyPath ?? null,
        post.sha ?? null,
        now
      )
      .run();

    return { ok: true, message: "Backed up to Cloudflare D1." };
  } catch (error) {
    return {
      ok: false,
      reason: "error",
      message: error instanceof Error ? error.message : "D1 upsert failed.",
    };
  }
}

export async function deletePostInD1(
  db: D1Like | undefined,
  slug: string
): Promise<BackupStatus> {
  if (!db) {
    return {
      ok: false,
      reason: "unconfigured",
      message: "Cloudflare D1 binding (DB) is not configured in this environment.",
    };
  }

  try {
    await db.prepare("DELETE FROM blog_posts WHERE slug = ?1").bind(slug).run();
    return { ok: true, message: "Removed from Cloudflare D1." };
  } catch (error) {
    return {
      ok: false,
      reason: "error",
      message: error instanceof Error ? error.message : "D1 delete failed.",
    };
  }
}

export async function syncAllPostsToD1(
  db: D1Like | undefined,
  posts: BlogPost[]
): Promise<BackupStatus> {
  if (!db) {
    return {
      ok: false,
      reason: "unconfigured",
      message: "Cloudflare D1 binding (DB) is not configured in this environment.",
    };
  }

  try {
    const now = new Date().toISOString();
    const batchSize = 25;
    for (let i = 0; i < posts.length; i += batchSize) {
      const stmts = posts.slice(i, i + batchSize).map((post) =>
        db
          .prepare(UPSERT_SQL)
          .bind(
            post.slug,
            post.title,
            post.date,
            JSON.stringify(post.tags ?? []),
            post.rawMarkdown,
            post.contentMarkdown,
            post.source,
            post.legacyPath ?? null,
            post.sha ?? null,
            now
          )
      );
      await db.batch(stmts);
    }

    return {
      ok: true,
      syncedCount: posts.length,
      message: `Synced ${posts.length} post(s) to Cloudflare D1.`,
    };
  } catch (error) {
    return {
      ok: false,
      reason: "error",
      message: error instanceof Error ? error.message : "D1 batch sync failed.",
    };
  }
}

export async function getD1Stats(
  db: D1Like | undefined
): Promise<{ available: boolean; count: number; lastUpdated: string | null; error?: string }> {
  if (!db) {
    return { available: false, count: 0, lastUpdated: null, error: "DB binding not configured" };
  }
  try {
    const row = await db
      .prepare("SELECT COUNT(*) as total, MAX(updated_at) as lastUpdated FROM blog_posts")
      .first<{ total: number; lastUpdated: string | null }>();
    return {
      available: true,
      count: Number(row?.total ?? 0),
      lastUpdated: row?.lastUpdated ?? null,
    };
  } catch (error) {
    return {
      available: false,
      count: 0,
      lastUpdated: null,
      error: error instanceof Error ? error.message : "Failed to query D1",
    };
  }
}
