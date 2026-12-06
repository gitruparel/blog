CREATE TABLE IF NOT EXISTS blog_posts (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  published_at TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  raw_markdown TEXT NOT NULL,
  content_markdown TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'obsidian',
  legacy_path TEXT,
  github_sha TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_blog_posts_published_at ON blog_posts (published_at DESC);
