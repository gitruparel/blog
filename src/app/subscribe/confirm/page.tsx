import Link from "next/link";
import BlogFooter from "@/components/BlogFooter";
import BlogHeader from "@/components/BlogHeader";
import { getRuntimeEnv } from "@/lib/env";
import { confirmSubscriberByToken } from "@/lib/subscribers";

export const dynamic = "force-dynamic";

interface ConfirmPageProps {
  searchParams: Promise<{ token?: string }>;
}

export default async function SubscribeConfirmPage({ searchParams }: ConfirmPageProps) {
  const { token = "" } = await searchParams;
  const env = await getRuntimeEnv();

  const result = env.DB
    ? await confirmSubscriberByToken(env.DB, token)
    : { ok: false };

  return (
    <>
      <BlogHeader fromSubpage />
      <main data-md="">
        {result.ok ? (
          <>
            <h1>Subscription confirmed</h1>
            <p>
              {result.alreadyConfirmed
                ? "Your email subscription is already active."
                : "You're confirmed. You'll receive an email whenever a new thought is published."}
            </p>
            <p>
              You can <Link href="/">read the latest post</Link> or{" "}
              <Link href="/feed/rss">grab the RSS feed</Link>.
            </p>
          </>
        ) : (
          <>
            <h1>Confirmation link invalid</h1>
            <p>
              This confirmation link is invalid or has expired. You can subscribe
              again from <Link href="/">the blog</Link>.
            </p>
          </>
        )}
      </main>
      <BlogFooter />
    </>
  );
}
