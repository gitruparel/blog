import type { Metadata } from "next";
import AdminDashboard, { type SubscribersResponse } from "@/components/AdminDashboard";
import { isAuthenticatedRequest } from "@/lib/admin-session";
import { getD1Stats } from "@/lib/d1-backup";
import { getRuntimeEnv } from "@/lib/env";
import { getAllPostSummaries } from "@/lib/posts";
import {
  getRecentDeliveryStats,
  getSubscriberCounts,
  listSubscribersForAdmin,
} from "@/lib/subscribers";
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
  let initialSubscribers: SubscribersResponse | null = null;
  let initialError: string | null = null;

  if (authenticated) {
    try {
      const [posts, d1, counts, subscribers, deliveries] = await Promise.all([
        getAllPostSummaries(),
        getD1Stats(env.DB),
        getSubscriberCounts(env.DB),
        listSubscribersForAdmin(env.DB),
        getRecentDeliveryStats(env.DB),
      ]);
      initialPosts = posts;
      initialD1Stats = { d1, githubCount: posts.length };
      initialSubscribers = {
        available: Boolean(env.DB),
        counts,
        subscribers: subscribers.map((s) => ({
          id: s.id,
          email: s.email,
          status: s.status,
          created_at: s.created_at,
          confirmed_at: s.confirmed_at,
          unsubscribed_at: s.unsubscribed_at,
        })),
        deliveries,
      };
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
      initialSubscribers={initialSubscribers}
      initialError={initialError}
    />
  );
}
