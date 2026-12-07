"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { PostSummary } from "@/lib/types";

interface AdminDashboardProps {
  initialAuthenticated: boolean;
  initialPosts?: PostSummary[];
  initialD1Stats?: D1StatsResponse | null;
  initialError?: string | null;
}

interface PreviewResponse {
  title: string;
  slug: string;
  date: string;
  tags: string[];
  contentMarkdown: string;
  strippedImages: string[];
  strippedComments: number;
  convertedWikilinks: number;
  html: string;
}

interface D1StatsResponse {
  d1: {
    available: boolean;
    count: number;
    lastUpdated: string | null;
    error?: string;
  };
  githubCount: number;
}

export default function AdminDashboard({
  initialAuthenticated,
  initialPosts = [],
  initialD1Stats = null,
  initialError = null,
}: AdminDashboardProps) {
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const [posts, setPosts] = useState<PostSummary[]>(initialPosts);
  const [searchQuery, setSearchQuery] = useState("");
  const [d1Stats, setD1Stats] = useState<D1StatsResponse | null>(initialD1Stats);

  const [filename, setFilename] = useState("");
  const [rawMarkdown, setRawMarkdown] = useState("");
  const [titleOverride, setTitleOverride] = useState("");
  const [slugOverride, setSlugOverride] = useState("");
  const [dateOverride, setDateOverride] = useState("");
  const [tagsInput, setTagsInput] = useState("");

  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [showPreview, setShowPreview] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncingD1, setSyncingD1] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);

  const loadDashboardData = useCallback(async () => {
    try {
      const [postsRes, d1Res] = await Promise.all([
        fetch("/blog/api/admin/posts"),
        fetch("/blog/api/admin/d1-sync"),
      ]);
      if (postsRes.ok) {
        const data = (await postsRes.json()) as { posts: PostSummary[] };
        setPosts(data.posts);
      } else {
        const err = (await postsRes.json().catch(() => ({}))) as { error?: string };
        setErrorMessage(err.error ?? `Failed to load posts (${postsRes.status}).`);
      }
      if (d1Res.ok) {
        const stats = (await d1Res.json()) as D1StatsResponse;
        setD1Stats(stats);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to load admin data.");
    }
  }, []);

  useEffect(() => {
    if (!authenticated || initialPosts.length > 0) return;
    let cancelled = false;

    Promise.all([
      fetch("/blog/api/admin/posts"),
      fetch("/blog/api/admin/d1-sync"),
    ])
      .then(async ([postsRes, d1Res]) => {
        if (cancelled) return;
        if (postsRes.ok) {
          const data = (await postsRes.json()) as { posts: PostSummary[] };
          if (!cancelled) setPosts(data.posts);
        } else {
          const err = (await postsRes.json().catch(() => ({}))) as { error?: string };
          if (!cancelled) {
            setErrorMessage(err.error ?? `Failed to load posts (${postsRes.status}).`);
          }
        }
        if (d1Res.ok) {
          const stats = (await d1Res.json()) as D1StatsResponse;
          if (!cancelled) setD1Stats(stats);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : "Failed to load admin data.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authenticated, initialPosts.length]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return posts;
    return posts.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [posts, searchQuery]);

  const runPreview = useCallback(
    async (
      markdownText: string,
      opts?: {
        file?: string;
        title?: string;
        slug?: string;
        date?: string;
        tags?: string;
        populateFields?: boolean;
      }
    ) => {
      if (!markdownText.trim()) {
        setPreview(null);
        return;
      }

      const tagsList = (opts?.tags ?? tagsInput)
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await fetch("/blog/api/admin/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawMarkdown: markdownText,
          filename: opts?.file ?? filename,
          titleOverride: opts?.title ?? titleOverride,
          slugOverride: opts?.slug ?? slugOverride,
          dateOverride: opts?.date ?? dateOverride,
          tagsOverride: tagsList,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as PreviewResponse;
        setPreview(data);
        if (opts?.populateFields) {
          setTitleOverride(data.title);
          setSlugOverride(data.slug);
          setDateOverride(data.date.slice(0, 16));
          setTagsInput(data.tags.join(", "));
        }
      }
    },
    [dateOverride, filename, slugOverride, tagsInput, titleOverride]
  );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthLoading(true);
    try {
      const res = await fetch("/blog/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        setAuthError(err.error ?? "Login failed.");
        return;
      }
      setPassword("");
      setAuthenticated(true);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/blog/api/admin/logout", { method: "POST" });
    setAuthenticated(false);
    setPosts([]);
  };

  const handleResetEditor = () => {
    setFilename("");
    setRawMarkdown("");
    setTitleOverride("");
    setSlugOverride("");
    setDateOverride("");
    setTagsInput("");
    setPreview(null);
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const loadFile = async (file: File) => {
    const text = await file.text();
    setFilename(file.name);
    setRawMarkdown(text);
    setTitleOverride("");
    setSlugOverride("");
    setDateOverride("");
    setTagsInput("");
    setStatusMessage(null);
    setErrorMessage(null);
    await runPreview(text, {
      file: file.name,
      title: "",
      slug: "",
      date: "",
      tags: "",
      populateFields: true,
    });
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await loadFile(file);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const tags = tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await fetch("/blog/api/admin/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawMarkdown,
          filename,
          titleOverride,
          slugOverride,
          dateOverride,
          tagsOverride: tags,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        storage?: string;
        post?: { slug: string; title: string };
        d1?: { ok: boolean; message: string };
      };

      if (!res.ok || !data.ok) {
        setErrorMessage(data.error ?? "Failed to publish post.");
        return;
      }

      const d1Note = data.d1?.ok ? "D1 backup synced" : `D1 note: ${data.d1?.message ?? "skipped"}`;
      setStatusMessage(
        `Published "${data.post?.title}" (/blog/${data.post?.slug}) via ${data.storage}. ${d1Note}.`
      );
      await loadDashboardData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Publish error.");
    } finally {
      setSaving(false);
    }
  };

  const handleEditExisting = async (slug: string) => {
    setStatusMessage(null);
    setErrorMessage(null);
    const res = await fetch(`/blog/api/admin/posts/${encodeURIComponent(slug)}`);
    if (!res.ok) {
      setErrorMessage(`Could not load "${slug}".`);
      return;
    }
    const data = (await res.json()) as {
      post: {
        slug: string;
        title: string;
        date: string;
        tags: string[];
        rawMarkdown: string;
      };
    };
    setFilename(`${slug}.md`);
    setRawMarkdown(data.post.rawMarkdown);
    setTitleOverride(data.post.title);
    setSlugOverride(data.post.slug);
    setDateOverride(data.post.date.slice(0, 16));
    setTagsInput(data.post.tags.join(", "));
    await runPreview(data.post.rawMarkdown, {
      file: `${slug}.md`,
      title: data.post.title,
      slug: data.post.slug,
      date: data.post.date,
      tags: data.post.tags.join(", "),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDelete = async (slug: string) => {
    if (!window.confirm(`Delete "${slug}" from GitHub and D1?`)) return;
    const res = await fetch(`/blog/api/admin/posts/${encodeURIComponent(slug)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setStatusMessage(`Deleted "${slug}".`);
      await loadDashboardData();
    } else {
      setErrorMessage(`Failed to delete "${slug}".`);
    }
  };

  const handleSyncAllD1 = async () => {
    setSyncingD1(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const res = await fetch("/blog/api/admin/d1-sync", { method: "POST" });
      const data = (await res.json()) as { ok: boolean; message: string };
      if (data.ok) {
        setStatusMessage(data.message);
        await loadDashboardData();
      } else {
        setErrorMessage(data.message || "D1 sync failed.");
      }
    } finally {
      setSyncingD1(false);
    }
  };

  if (!authenticated) {
    return (
      <div className="admin-shell admin-login-wrap">
        <div className="admin-card admin-login-card">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "1.25rem",
            }}
          >
            <Image
              src="/blog/logo.png"
              alt="Swayam Ruparel"
              width={403}
              height={433}
              style={{ height: "26px", width: "auto" }}
            />
            <Link href="/" className="admin-btn admin-btn-secondary admin-btn-sm">
              ← Back to blog
            </Link>
          </div>
          <h1 style={{ fontSize: "20px", fontWeight: 700, margin: "0 0 0.35rem" }}>
            Blog Admin
          </h1>
          <p style={{ fontSize: "14px", color: "#57534e", margin: "0 0 1.25rem" }}>
            Sign in with your passphrase to upload Obsidian Markdown notes.
          </p>
          <form
            onSubmit={handleLogin}
            style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}
          >
            <label className="admin-field">
              Passphrase
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter passphrase"
                className="admin-input"
                autoComplete="current-password"
                required
                autoFocus
              />
            </label>
            {authError && (
              <p style={{ color: "#b91c1c", fontSize: "13px", margin: 0 }}>{authError}</p>
            )}
            <button type="submit" disabled={authLoading} className="admin-btn">
              {authLoading ? "Signing in..." : "Sign in"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <div className="admin-header-brand">
          <Link href="/" aria-label="Back to live blog">
            <Image
              src="/blog/logo.png"
              alt="Swayam Ruparel"
              width={403}
              height={433}
              style={{ height: "28px", width: "auto", display: "block" }}
            />
          </Link>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <span style={{ fontWeight: 700, fontSize: "17px" }}>Blog Studio</span>
              <span className="admin-pill">{posts.length} posts</span>
            </div>
            <div style={{ fontSize: "12px", color: "#78716c" }}>
              GitHub primary • Cloudflare D1 backup
            </div>
          </div>
        </div>

        <div className="admin-header-actions">
          <button
            type="button"
            onClick={handleResetEditor}
            className="admin-btn admin-btn-secondary admin-btn-sm"
          >
            New Post
          </button>
          <Link href="/" className="admin-btn admin-btn-secondary admin-btn-sm">
            View Live Blog
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="admin-btn admin-btn-secondary admin-btn-sm"
          >
            Sign out
          </button>
        </div>
      </header>

      {statusMessage && (
        <div className="admin-banner admin-banner-success">{statusMessage}</div>
      )}

      {errorMessage && (
        <div className="admin-banner admin-banner-error">{errorMessage}</div>
      )}

      <div
        className={`admin-workspace ${
          showPreview && preview ? "admin-workspace-split" : ""
        }`}
      >
        {/* Upload & Editor */}
        <form onSubmit={handlePublish} className="admin-card">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`admin-dropzone ${isDragging ? "is-dragging" : ""}`}
          >
            <p className="admin-dropzone-title">
              {filename
                ? `Loaded: ${filename}`
                : "Drop an Obsidian .md file here, or pick one from your device"}
            </p>
            <label className="admin-btn admin-btn-secondary admin-btn-sm">
              Choose .md File
              <input
                type="file"
                className="admin-file-input"
                accept=".md,.markdown,text/markdown,text/plain"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void loadFile(file);
                }}
              />
            </label>
          </div>

          <div className="admin-meta-grid">
            <label className="admin-field">
              Title
              <input
                type="text"
                className="admin-input"
                value={titleOverride}
                onChange={(e) => setTitleOverride(e.target.value)}
                placeholder="Auto-inferred from H1 or filename"
              />
            </label>
            <label className="admin-field">
              Slug
              <input
                type="text"
                className="admin-input"
                value={slugOverride}
                onChange={(e) => setSlugOverride(e.target.value)}
                placeholder="auto-generated-slug"
              />
            </label>
            <label className="admin-field">
              Publish Date (UTC)
              <input
                type="datetime-local"
                className="admin-input"
                value={dateOverride}
                onChange={(e) => setDateOverride(e.target.value)}
              />
            </label>
            <label className="admin-field">
              Tags (comma-separated)
              <input
                type="text"
                className="admin-input"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="Essays, Systems"
              />
            </label>
          </div>

          <label className="admin-field" style={{ marginBottom: "0.95rem" }}>
            Obsidian Markdown
            <textarea
              className="admin-textarea"
              value={rawMarkdown}
              onChange={(e) => setRawMarkdown(e.target.value)}
              placeholder="Paste or upload Obsidian markdown here..."
              required
            />
          </label>

          {preview && (preview.strippedImages.length > 0 || preview.strippedComments > 0) && (
            <div className="admin-banner admin-banner-warn">
              {preview.strippedImages.length > 0 && (
                <div>
                  <strong>Text-only rule:</strong> Stripped {preview.strippedImages.length} image
                  reference(s): {preview.strippedImages.join(", ")}
                </div>
              )}
              {preview.strippedComments > 0 && (
                <div>Stripped {preview.strippedComments} Obsidian %%comment%% block(s).</div>
              )}
            </div>
          )}

          <div className="admin-actions-row">
            <button type="submit" disabled={saving} className="admin-btn">
              {saving ? "Publishing..." : "Publish to GitHub"}
            </button>
            <button
              type="button"
              className="admin-btn admin-btn-secondary"
              onClick={() => void runPreview(rawMarkdown)}
            >
              Refresh Preview
            </button>
            <button
              type="button"
              className="admin-btn admin-btn-secondary"
              onClick={() => setShowPreview((prev) => !prev)}
            >
              {showPreview ? "Hide Preview" : "Show Preview"}
            </button>
          </div>
        </form>

        {/* Live Manuel Moreale Preview */}
        {showPreview && preview && (
          <div className="admin-card admin-preview-card">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.5rem",
                paddingBottom: "0.75rem",
                marginBottom: "1rem",
                borderBottom: "1px solid #f0eeea",
                fontSize: "12px",
                color: "#78716c",
              }}
            >
              <span style={{ fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                Live Preview
              </span>
              <span style={{ overflowWrap: "anywhere" }}>/blog/{preview.slug}</span>
            </div>
            <main data-md="">
              <h1>{preview.title}</h1>
              <div dangerouslySetInnerHTML={{ __html: preview.html }} />
            </main>
          </div>
        )}
      </div>

      {/* Cloudflare D1 Backup Status */}
      <div className="admin-card admin-d1-row">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.2rem" }}>
            <h2 style={{ fontSize: "16px", fontWeight: 700, margin: 0 }}>Cloudflare D1 Backup</h2>
            {d1Stats?.d1.available && (
              <span
                className={`admin-pill ${
                  d1Stats.d1.count === d1Stats.githubCount ? "" : "admin-pill-accent"
                }`}
              >
                {d1Stats.d1.count === d1Stats.githubCount ? "In Sync" : "Needs Sync"}
              </span>
            )}
          </div>
          <p style={{ fontSize: "13px", color: "#57534e", margin: 0 }}>
            {d1Stats
              ? d1Stats.d1.available
                ? `D1 rows: ${d1Stats.d1.count} / GitHub posts: ${d1Stats.githubCount}${
                    d1Stats.d1.lastUpdated ? ` • Last sync: ${d1Stats.d1.lastUpdated.slice(0, 19)}Z` : ""
                  }`
                : `D1 unavailable in this environment (${d1Stats.d1.error ?? "not bound"}) • GitHub posts: ${d1Stats.githubCount}`
              : "Checking D1 status..."}
          </p>
        </div>
        <button
          type="button"
          onClick={handleSyncAllD1}
          disabled={syncingD1}
          className="admin-btn admin-btn-secondary"
        >
          {syncingD1 ? "Syncing..." : "Sync All to D1"}
        </button>
      </div>

      {/* Posts List */}
      <div className="admin-card">
        <div className="admin-posts-header">
          <h2 style={{ fontSize: "16px", fontWeight: 700, margin: 0 }}>
            Published Posts ({filteredPosts.length})
          </h2>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search posts..."
            className="admin-input admin-search-input"
            aria-label="Search posts"
          />
        </div>

        <div>
          {filteredPosts.map((post) => (
            <div key={post.slug} className="admin-post-row">
              <div className="admin-post-info">
                <Link href={`/${post.slug}`} prefetch={false} className="admin-post-title">
                  {post.title}
                </Link>
                <div className="admin-post-meta">
                  <span>{post.date.slice(0, 10)}</span>
                  <span>•</span>
                  <span>/blog/{post.slug}</span>
                  <span className="admin-pill">{post.source}</span>
                </div>
              </div>
              <div className="admin-post-actions">
                <button
                  type="button"
                  onClick={() => void handleEditExisting(post.slug)}
                  className="admin-btn admin-btn-secondary admin-btn-sm"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(post.slug)}
                  className="admin-btn admin-btn-danger admin-btn-sm"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
