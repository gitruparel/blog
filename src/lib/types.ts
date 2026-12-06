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
