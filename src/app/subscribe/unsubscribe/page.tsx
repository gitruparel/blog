import Link from "next/link";
import BlogFooter from "@/components/BlogFooter";
import BlogHeader from "@/components/BlogHeader";
import { getRuntimeEnv } from "@/lib/env";
import { unsubscribeByToken } from "@/lib/subscribers";

export const dynamic = "force-dynamic";

interface UnsubscribePageProps {
  searchParams: Promise<{ token?: string }>;
}

export default async function UnsubscribePage({ searchParams }: UnsubscribePageProps) {
  const { token = "" } = await searchParams;
  const env = await getRuntimeEnv();

  const result = env.DB
    ? await unsubscribeByToken(env.DB, token)
    : { ok: false };

  return (
    <>
      <BlogHeader fromSubpage />
      <main data-md="">
        {result.ok ? (
          <>
            <h1>Unsubscribed</h1>
            <p>
              {result.alreadyUnsubscribed
                ? "You were already unsubscribed from S. — Thoughts."
                : "You have been unsubscribed and will no longer receive email notifications."}
            </p>
            <p>
              You can still read anytime at <Link href="/">the blog</Link> or
              follow via <Link href="/feed/rss">RSS</Link>.
            </p>
          </>
        ) : (
          <>
            <h1>Unsubscribe link invalid</h1>
            <p>
              This unsubscribe link is invalid. Return to{" "}
              <Link href="/">the blog</Link>.
            </p>
          </>
        )}
      </main>
      <BlogFooter />
    </>
  );
}
