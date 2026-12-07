import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { EmailNotificationJob } from "./types";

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

export interface QueueLike<T = EmailNotificationJob> {
  send(message: T): Promise<void>;
  sendBatch(messages: Array<{ body: T }>): Promise<void>;
}

export interface RuntimeEnv {
  GITHUB_OWNER: string;
  GITHUB_REPO: string;
  GITHUB_BRANCH: string;
  GITHUB_TOKEN?: string;
  ADMIN_PASSWORD_HASH?: string;
  SESSION_SECRET?: string;
  GITHUB_WEBHOOK_SECRET?: string;
  BREVO_API_KEY?: string;
  BREVO_SENDER_EMAIL?: string;
  BREVO_SENDER_NAME: string;
  SITE_URL: string;
  USE_LOCAL_CONTENT: boolean;
  DB?: D1Like;
  EMAIL_QUEUE?: QueueLike;
}

export function buildRuntimeEnv(cfEnv: Record<string, unknown>): RuntimeEnv {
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
    BREVO_API_KEY: readString("BREVO_API_KEY") || undefined,
    BREVO_SENDER_EMAIL: readString("BREVO_SENDER_EMAIL", "swayam.ruparel@gmail.com") || undefined,
    BREVO_SENDER_NAME: readString("BREVO_SENDER_NAME", "Swayam Ruparel"),
    SITE_URL: readString("SITE_URL", "https://swayamruparel.com/blog"),
    USE_LOCAL_CONTENT: readString("USE_LOCAL_CONTENT") === "1",
    DB: cfEnv.DB as D1Like | undefined,
    EMAIL_QUEUE: cfEnv.EMAIL_QUEUE as QueueLike | undefined,
  };
}

export async function getRuntimeEnv(): Promise<RuntimeEnv> {
  let cfEnv: Record<string, unknown> = {};
  try {
    const ctx = await getCloudflareContext({ async: true });
    cfEnv = (ctx?.env ?? {}) as Record<string, unknown>;
  } catch {
    // Fallback outside Cloudflare Workers (e.g. unit tests or pure Node scripts)
  }

  return buildRuntimeEnv(cfEnv);
}
