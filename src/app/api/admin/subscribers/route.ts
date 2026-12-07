import { NextResponse } from "next/server";
import { isAuthenticatedRequest } from "@/lib/admin-session";
import { getRuntimeEnv } from "@/lib/env";
import { getPostBySlug } from "@/lib/posts";
import {
  deleteSubscriberById,
  enqueuePostNotifications,
  getRecentDeliveryStats,
  getSubscriberCounts,
  listSubscribersForAdmin,
  setSubscriberStatusById,
} from "@/lib/subscribers";

export async function GET() {
  const env = await getRuntimeEnv();
  if (!(await isAuthenticatedRequest(env))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [counts, subscribers, deliveries] = await Promise.all([
      getSubscriberCounts(env.DB),
      listSubscribersForAdmin(env.DB),
      getRecentDeliveryStats(env.DB),
    ]);

    return NextResponse.json({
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
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load subscribers." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const env = await getRuntimeEnv();
  if (!(await isAuthenticatedRequest(env))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!env.DB) {
    return NextResponse.json({ error: "D1 database (DB) is not bound." }, { status: 500 });
  }

  const body = (await request.json()) as {
    action?: "notify_post" | "set_status";
    slug?: string;
    forceResend?: boolean;
    id?: string;
    status?: "active" | "unsubscribed";
  };

  if (body.action === "notify_post") {
    const slug = (body.slug ?? "").trim();
    if (!slug) {
      return NextResponse.json({ error: "slug is required" }, { status: 400 });
    }
    const post = await getPostBySlug(slug);
    if (!post) {
      return NextResponse.json({ error: `Post "${slug}" not found.` }, { status: 404 });
    }
    const result = await enqueuePostNotifications(env, post, {
      forceResend: Boolean(body.forceResend),
    });
    return NextResponse.json(result, { status: result.ok ? 200 : 500 });
  }

  if (body.action === "set_status") {
    if (!body.id || (body.status !== "active" && body.status !== "unsubscribed")) {
      return NextResponse.json({ error: "Valid id and status are required." }, { status: 400 });
    }
    await setSubscriberStatusById(env.DB, body.id, body.status);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}

export async function DELETE(request: Request) {
  const env = await getRuntimeEnv();
  if (!(await isAuthenticatedRequest(env))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!env.DB) {
    return NextResponse.json({ error: "D1 database (DB) is not bound." }, { status: 500 });
  }

  const body = (await request.json()) as { id?: string };
  if (!body.id) {
    return NextResponse.json({ error: "Subscriber id is required." }, { status: 400 });
  }

  await deleteSubscriberById(env.DB, body.id);
  return NextResponse.json({ ok: true });
}
