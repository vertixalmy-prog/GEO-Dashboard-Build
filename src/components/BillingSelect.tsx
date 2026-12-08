"use client";

import { useState } from "react";

// Lets a client lead mark a pull as Billed / Unbilled / Not billable, straight from the table.
export function BillingSelect({ runId, value }: { runId: string; value: "unbilled" | "billed" | "not_billable" }) {
  const [current, setCurrent] = useState(value);
  const [state, setState] = useState<"idle" | "saving" | "saved" | string>("idle");

  const change = async (next: typeof value) => {
    const before = current;
    setCurrent(next);
    setState("saving");
    try {
      const res = await fetch("/api/billing", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ runId, billingStatus: next }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCurrent(before);
        setState(body.error ?? "Couldn't save. Try again.");
      } else setState("saved");
    } catch {
      setCurrent(before);
      setState("Couldn't reach the server. Try again.");
    }
  };

  return (
    <span className="inline-flex flex-col">
      <select
        aria-label="Billing status"
        value={current}
        onChange={(e) => change(e.target.value as typeof value)}
        disabled={state === "saving"}
        className="rounded border border-grid px-2 py-1 bg-surface"
      >
        <option value="unbilled">Not billed yet</option>
        <option value="billed">Billed</option>
        <option value="not_billable">Not billable</option>
      </select>
      {state === "saved" && <span className="text-xs text-good-ink">Saved</span>}
      {state !== "idle" && state !== "saving" && state !== "saved" && <span className="text-xs text-critical">{state}</span>}
    </span>
  );
}
