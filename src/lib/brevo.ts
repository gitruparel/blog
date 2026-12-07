import type { RuntimeEnv } from "./env";
import type { EmailNotificationJob } from "./types";

const BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildPostExcerpt(contentMarkdown: string, maxLength = 220): string {
  const plain = contentMarkdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s*/gm, "")
    .replace(/[*_~==]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (plain.length <= maxLength) return plain;
  const sliced = plain.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > 120 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

function formatReadableDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

async function sendBrevoTransactionalEmail(
  env: RuntimeEnv,
  payload: {
    toEmail: string;
    subject: string;
    htmlContent: string;
    textContent: string;
    tags?: string[];
    headers?: Record<string, string>;
  }
): Promise<{ messageId?: string }> {
  if (!env.BREVO_API_KEY) {
    throw new Error("BREVO_API_KEY is not configured.");
  }
  if (!env.BREVO_SENDER_EMAIL) {
    throw new Error("BREVO_SENDER_EMAIL is not configured.");
  }

  const res = await fetch(BREVO_ENDPOINT, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "api-key": env.BREVO_API_KEY,
    },
    body: JSON.stringify({
      sender: {
        name: env.BREVO_SENDER_NAME,
        email: env.BREVO_SENDER_EMAIL,
      },
      replyTo: {
        name: env.BREVO_SENDER_NAME,
        email: "swayam.ruparel@gmail.com",
      },
      to: [{ email: payload.toEmail }],
      subject: payload.subject,
      htmlContent: payload.htmlContent,
      textContent: payload.textContent,
      ...(payload.tags ? { tags: payload.tags } : {}),
      ...(payload.headers ? { headers: payload.headers } : {}),
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Brevo API error (${res.status}): ${body.slice(0, 300)}`);
  }

  const data = (await res.json().catch(() => ({}))) as { messageId?: string };
  return { messageId: data.messageId };
}

export async function sendConfirmationEmail(
  env: RuntimeEnv,
  input: { email: string; confirmToken: string }
): Promise<{ messageId?: string }> {
  const baseUrl = env.SITE_URL.replace(/\/+$/, "");
  const confirmUrl = `${baseUrl}/subscribe/confirm?token=${encodeURIComponent(input.confirmToken)}`;

  const htmlContent = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Confirm your subscription</title>
  </head>
  <body style="margin:0;padding:36px 20px;background:#ffffff;color:#474747;font-family:Georgia,'Palatino Linotype',serif;font-size:16px;line-height:1.7;">
    <div style="max-width:540px;margin:0 auto;">
      <p style="margin:0 0 24px;font-size:14px;letter-spacing:0.06em;text-transform:uppercase;color:#888888;">
        S. &mdash; Thoughts
      </p>
      <h1 style="margin:0 0 16px;font-size:24px;line-height:1.35;color:#222222;">
        Confirm your subscription
      </h1>
      <p style="margin:0 0 20px;">
        Thanks for subscribing to Swayam Ruparel&rsquo;s blog. Click the button below to verify your email address so future essays and thoughts reach your inbox.
      </p>
      <p style="margin:0 0 24px;">
        <a href="${escapeHtml(confirmUrl)}" style="display:inline-block;padding:10px 18px;background:#1c1917;color:#ffffff;text-decoration:none;border-radius:5px;font-family:system-ui,-apple-system,sans-serif;font-size:14px;font-weight:600;">
          Confirm subscription &rarr;
        </a>
      </p>
      <p style="margin:0 0 18px;font-family:system-ui,-apple-system,sans-serif;font-size:12px;color:#78716c;word-break:break-all;">
        Or open this link directly: <a href="${escapeHtml(confirmUrl)}" style="color:#474747;">${escapeHtml(confirmUrl)}</a>
      </p>
      <p style="margin:0;font-size:13px;color:#888888;">
        If you didn&rsquo;t request this, you can safely ignore this email.
      </p>
    </div>
  </body>
</html>`;

  const textContent = [
    "S. — Thoughts",
    "",
    "Confirm your subscription",
    "",
    "Open the link below to confirm your email and receive new posts from Swayam Ruparel:",
    confirmUrl,
    "",
    "If you didn't request this, you can safely ignore this email.",
  ].join("\n");

  return sendBrevoTransactionalEmail(env, {
    toEmail: input.email,
    subject: "Confirm your subscription to S. — Thoughts",
    htmlContent,
    textContent,
    tags: ["blog-confirmation"],
  });
}

export async function sendPostNotificationEmail(
  env: RuntimeEnv,
  job: EmailNotificationJob
): Promise<{ messageId?: string }> {
  const baseUrl = env.SITE_URL.replace(/\/+$/, "");
  const postUrl = `${baseUrl}/${encodeURIComponent(job.post.slug)}`;
  const displayUrl = postUrl.replace(/^https?:\/\//, "");
  const unsubscribeUrl = `${baseUrl}/subscribe/unsubscribe?token=${encodeURIComponent(
    job.subscriber.unsubscribeToken
  )}`;
  const oneClickApiUrl = `${baseUrl}/api/unsubscribe?token=${encodeURIComponent(
    job.subscriber.unsubscribeToken
  )}`;
  const formattedDate = formatReadableDate(job.post.date);

  const htmlContent = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(job.post.title)}</title>
  </head>
  <body style="margin:0;padding:36px 20px;background:#ffffff;color:#474747;font-family:Georgia,'Palatino Linotype',serif;font-size:16px;line-height:1.75;">
    <div style="max-width:560px;margin:0 auto;">
      <p style="margin:0 0 8px;font-size:14px;letter-spacing:0.06em;text-transform:uppercase;color:#888888;">
        S. &mdash; Thoughts
      </p>
      <p style="margin:0 0 10px;font-family:system-ui,-apple-system,sans-serif;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#8f2d14;font-weight:600;">
        New post
      </p>
      <h1 style="margin:0 0 8px;font-size:26px;line-height:1.35;color:#222222;">
        ${escapeHtml(job.post.title)}
      </h1>
      <p style="margin:0 0 22px;font-size:14px;color:#888888;font-style:italic;">
        A new thought by Swayam &middot; ${escapeHtml(formattedDate)}
      </p>
      <p style="margin:0 0 24px;">
        ${escapeHtml(job.post.excerpt)}
      </p>
      <p style="margin:0 0 6px;">
        <a href="${escapeHtml(postUrl)}" style="color:#1c1917;font-weight:700;text-decoration:none;border-bottom:2px solid #ffee50;">
          Read the full post &rarr;
        </a>
      </p>
      <p style="margin:0 0 32px;font-family:system-ui,-apple-system,sans-serif;font-size:12px;color:#888888;">
        ${escapeHtml(displayUrl)}
      </p>
      <hr style="border:0;border-top:1px solid #eeeeee;margin:0 0 18px;" />
      <p style="margin:0;font-family:system-ui,-apple-system,sans-serif;font-size:12px;color:#888888;line-height:1.6;">
        You received this because you subscribed to S. &mdash; Thoughts.<br />
        <a href="${escapeHtml(unsubscribeUrl)}" style="color:#666666;text-decoration:underline;">Unsubscribe</a>
      </p>
    </div>
  </body>
</html>`;

  const textContent = [
    "S. — Thoughts",
    "New post",
    "",
    job.post.title,
    `A new thought by Swayam · ${formattedDate}`,
    "",
    job.post.excerpt,
    "",
    `Read the full post → ${postUrl}`,
    "",
    "---",
    "You received this because you subscribed to S. — Thoughts.",
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join("\n");

  return sendBrevoTransactionalEmail(env, {
    toEmail: job.subscriber.email,
    subject: `New post: ${job.post.title}`,
    htmlContent,
    textContent,
    tags: ["blog-post-notification"],
    headers: {
      "List-Unsubscribe": `<${oneClickApiUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  });
}
