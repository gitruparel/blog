import { sendPostNotificationEmail } from "./brevo";
import { buildRuntimeEnv } from "./env";
import type { EmailNotificationJob } from "./types";

export interface QueueMessageLike<T> {
  body: T;
  ack(): void;
  retry(): void;
}

export interface QueueBatchLike<T> {
  messages: Array<QueueMessageLike<T>>;
}

export async function processEmailNotificationBatch(
  batch: QueueBatchLike<EmailNotificationJob>,
  cfEnv: Record<string, unknown>
): Promise<void> {
  const env = buildRuntimeEnv(cfEnv);

  for (const message of batch.messages) {
    const job = message.body;
    if (!job || job.type !== "post_notification") {
      message.ack();
      continue;
    }

    try {
      if (env.DB) {
        const delivery = await env.DB
          .prepare("SELECT status FROM email_deliveries WHERE id = ?1")
          .bind(job.deliveryId)
          .first<{ status: string }>();

        if (delivery?.status === "sent") {
          message.ack();
          continue;
        }

        const sub = await env.DB
          .prepare("SELECT status FROM subscribers WHERE id = ?1")
          .bind(job.subscriber.id)
          .first<{ status: string }>();

        if (sub && sub.status !== "active") {
          await env.DB
            .prepare("UPDATE email_deliveries SET status = 'skipped', last_error = ?1 WHERE id = ?2")
            .bind(`Subscriber status is ${sub.status}`, job.deliveryId)
            .run();
          message.ack();
          continue;
        }
      }

      const result = await sendPostNotificationEmail(env, job);
      const now = new Date().toISOString();

      if (env.DB) {
        await env.DB
          .prepare(
            `UPDATE email_deliveries
             SET status = 'sent',
                 attempts = attempts + 1,
                 brevo_message_id = ?1,
                 last_error = NULL,
                 sent_at = ?2
             WHERE id = ?3`
          )
          .bind(result.messageId ?? null, now, job.deliveryId)
          .run();
      }

      message.ack();
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : "Failed to send email";
      if (env.DB) {
        await env.DB
          .prepare(
            `UPDATE email_deliveries
             SET status = 'failed',
                 attempts = attempts + 1,
                 last_error = ?1
             WHERE id = ?2`
          )
          .bind(errorMsg.slice(0, 500), job.deliveryId)
          .run();
      }
      message.retry();
    }
  }
}
