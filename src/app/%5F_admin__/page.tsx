import type { Metadata } from "next";
import AdminDashboard from "@/components/AdminDashboard";
import { isAuthenticatedRequest } from "@/lib/admin-session";
import { getD1Stats } from "@/lib/d1-backup";
import { getRuntimeEnv } from "@/lib/env";
import { getAllPostSummaries } from "@/lib/posts";
import type { PostSummary } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const env = await getRuntimeEnv();
  const authenticated = await isAuthenticatedRequest(env);

  let initialPosts: PostSummary[] = [];
  let initialD1Stats: {
    d1: { available: boolean; count: number; lastUpdated: string | null; error?: string };
    githubCount: number;
  } | null = null;
  let initialError: string | null = null;

  if (authenticated) {
    try {
      const [posts, d1] = await Promise.all([
        getAllPostSummaries(),
        getD1Stats(env.DB),
      ]);
      initialPosts = posts;
      initialD1Stats = { d1, githubCount: posts.length };
    } catch (error) {
      initialError =
        error instanceof Error ? error.message : "Failed to load posts from GitHub.";
    }
  }

  return (
    <AdminDashboard
      initialAuthenticated={authenticated}
      initialPosts={initialPosts}
      initialD1Stats={initialD1Stats}
      initialError={initialError}
    />
  );
}
