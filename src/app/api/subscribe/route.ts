import { NextResponse } from "next/server";
import { sendConfirmationEmail } from "@/lib/brevo";
import { getRuntimeEnv } from "@/lib/env";
import { createOrRefreshPendingSubscriber, isValidEmail } from "@/lib/subscribers";

export async function POST(request: Request) {
  const env = await getRuntimeEnv();

  let body: { email?: string; website?: string };
  try {
    body = (await request.json()) as { email?: string; website?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  // Honeypot trap for automated spam bots
  if (typeof body.website === "string" && body.website.trim().length > 0) {
    return NextResponse.json({
      ok: true,
      status: "pending",
      message: "Check your inbox to confirm your subscription.",
    });
  }

  const email = body.email ?? "";
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }

  if (!env.DB) {
    return NextResponse.json(
      { error: "Subscription database is not configured." },
      { status: 500 }
    );
  }

  try {
    const result = await createOrRefreshPendingSubscriber(env.DB, email);
    if (result.action === "already_active") {
      return NextResponse.json({
        ok: true,
        status: "already_subscribed",
        message: "You're already subscribed.",
      });
    }

    await sendConfirmationEmail(env, {
      email: result.subscriber.email,
      confirmToken: result.subscriber.confirm_token,
    });

    return NextResponse.json({
      ok: true,
      status: "pending",
      message:
        result.action === "resent_pending"
          ? "Confirmation email re-sent. Please check your inbox."
          : "Check your inbox to confirm your subscription.",
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not send confirmation email right now.",
      },
      { status: 500 }
    );
  }
}
