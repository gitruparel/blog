import { getCloudflareContext } from "@opennextjs/cloudflare";

export interface KVLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  run(): Promise<{ success: boolean; meta?: Record<string, unknown> }>;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}

export interface D1Like {
  prepare(query: string): D1PreparedStatementLike;
  batch(statements: D1PreparedStatementLike[]): Promise<unknown[]>;
}

export interface RuntimeEnv {
  GITHUB_OWNER: string;
  GITHUB_REPO: string;
  GITHUB_BRANCH: string;
  GITHUB_TOKEN?: string;
  ADMIN_PASSWORD_HASH?: string;
  SESSION_SECRET?: string;
  GITHUB_WEBHOOK_SECRET?: string;
  SITE_URL: string;
  USE_LOCAL_CONTENT: boolean;
  BLOG_CACHE?: KVLike;
  DB?: D1Like;
}

export async function getRuntimeEnv(): Promise<RuntimeEnv> {
  let cfEnv: Record<string, unknown> = {};
  try {
    const ctx = await getCloudflareContext({ async: true });
    cfEnv = (ctx?.env ?? {}) as Record<string, unknown>;
  } catch {
    // Fallback outside Cloudflare Workers (e.g. unit tests or pure Node scripts)
  }

  const readString = (key: string, fallback = ""): string => {
    const cfVal = cfEnv[key];
    if (typeof cfVal === "string" && cfVal.length > 0) return cfVal;
    const procVal = process.env[key];
    if (typeof procVal === "string" && procVal.length > 0) return procVal;
    return fallback;
  };

  return {
    GITHUB_OWNER: readString("GITHUB_OWNER", "gitruparel"),
    GITHUB_REPO: readString("GITHUB_REPO", "blog"),
    GITHUB_BRANCH: readString("GITHUB_BRANCH", "main"),
    GITHUB_TOKEN: readString("GITHUB_TOKEN") || undefined,
    ADMIN_PASSWORD_HASH: readString("ADMIN_PASSWORD_HASH") || undefined,
    SESSION_SECRET: readString("SESSION_SECRET") || undefined,
    GITHUB_WEBHOOK_SECRET: readString("GITHUB_WEBHOOK_SECRET") || undefined,
    SITE_URL: readString("SITE_URL", "https://swayamruparel.com/blog"),
    USE_LOCAL_CONTENT: readString("USE_LOCAL_CONTENT") === "1",
    BLOG_CACHE: cfEnv.BLOG_CACHE as KVLike | undefined,
    DB: cfEnv.DB as D1Like | undefined,
  };
}
