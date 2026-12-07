"use client";

import React, { useState } from "react";

export default function SubscribeForm() {
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    try {
      const res = await fetch("/blog/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, website }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setFeedback({
          type: "err",
          text: data.error ?? "Could not subscribe right now. Please try again.",
        });
        return;
      }

      setFeedback({
        type: "ok",
        text: data.message ?? "Check your inbox to confirm your subscription.",
      });
      setEmail("");
    } catch {
      setFeedback({
        type: "err",
        text: "Network error. Please try again.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="subscribe-form" noValidate>
      <input
        type="text"
        name="website"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="subscribe-honeypot"
      />
      <div className="subscribe-row">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          aria-label="Email address for new post notifications"
          required
          className="subscribe-input"
        />
        <button type="submit" disabled={submitting} className="subscribe-btn">
          {submitting ? "Sending…" : "Subscribe"}
        </button>
      </div>
      {feedback && (
        <p className={`subscribe-feedback ${feedback.type === "err" ? "is-error" : ""}`}>
          {feedback.text}
        </p>
      )}
    </form>
  );
}
