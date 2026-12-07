export interface PostSummary {
  slug: string;
  title: string;
  date: string; // ISO 8601 string
  tags: string[];
  source: "blogger" | "obsidian";
  legacyPath?: string;
  sha?: string;
}

export interface BlogPost extends PostSummary {
  contentMarkdown: string;
  rawMarkdown: string;
}

export interface RenderedBlogPost extends BlogPost {
  html: string;
}

export interface NormalizedObsidianResult {
  title: string;
  slug: string;
  date: string;
  tags: string[];
  contentMarkdown: string;
  rawMarkdown: string;
  strippedImages: string[];
  strippedComments: number;
  convertedWikilinks: number;
}

export interface BackupStatus {
  ok: boolean;
  reason?: "unconfigured" | "error";
  message: string;
  syncedCount?: number;
}

export type SubscriberStatus = "pending" | "active" | "unsubscribed";

export interface SubscriberRecord {
  id: string;
  email: string;
  status: SubscriberStatus;
  confirm_token: string;
  unsubscribe_token: string;
  created_at: string;
  confirmed_at: string | null;
  unsubscribed_at: string | null;
  updated_at: string;
}

export interface SubscriberCounts {
  active: number;
  pending: number;
  unsubscribed: number;
  total: number;
}

export interface EmailNotificationJob {
  type: "post_notification";
  deliveryId: string;
  post: {
    slug: string;
    title: string;
    date: string;
    excerpt: string;
  };
  subscriber: {
    id: string;
    email: string;
    unsubscribeToken: string;
  };
}
