// @ts-expect-error `.open-next/worker.js` is generated at build time by @opennextjs/cloudflare
import openNextHandler from "./.open-next/worker.js";
import { processEmailNotificationBatch } from "./src/lib/email-queue";
import type { EmailNotificationJob } from "./src/lib/types";

// Re-export OpenNext Durable Objects generated during `opennextjs-cloudflare build`
// @ts-expect-error `.open-next/worker.js` is generated at build time
export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./.open-next/worker.js";

const worker = {
  fetch: openNextHandler.fetch,
  async queue(
    batch: {
      messages: Array<{
        body: EmailNotificationJob;
        ack(): void;
        retry(): void;
      }>;
    },
    env: Record<string, unknown>
  ): Promise<void> {
    await processEmailNotificationBatch(batch, env);
  },
};

export default worker;
