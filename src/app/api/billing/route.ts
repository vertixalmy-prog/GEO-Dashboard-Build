import type { NextRequest } from "next/server";
import { csvCell } from "@/lib/csv";
import { dataMode } from "@/lib/data";

// GET   /api/billing          every pull you can see, as a CSV file for finance
// PATCH /api/billing {runId, billingStatus, billingNote}  client leads mark a pull as billed

const STATUSES = ["unbilled", "billed", "not_billable"] as const;

export async function GET() {
  if (dataMode() === "sample") return Response.json({ error: "Sample mode has no pulls to export." }, { status: 400 });
  const { listPulls } = await import("@/lib/live/runs");
  const rows = await listPulls(5000);
  const header = [
    "Pull date (UTC)", "Client", "Reason / billing ref", "Requested by", "Status", "Answers collected", "Failed",
    "Estimated cost (USD)", "Actual cost (USD)", "Billing status", "Billing note", "Pull ID",
  ];
  const lines = rows.map((r) =>
    [
      r.createdAt.slice(0, 16).replace("T", " "), r.client, r.reason, r.requestedBy, r.status, r.answers, r.failed,
      r.estimatedCostUsd?.toFixed(2), r.costUsd.toFixed(2), r.billingStatus, r.billingNote, r.runId,
    ].map(csvCell).join(","),
  );
  const body = "﻿" + [header.join(","), ...lines].join("\r\n");
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="geo-pulls-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}

export async function PATCH(req: NextRequest) {
  if (dataMode() === "sample") return Response.json({ error: "Sample mode." }, { status: 400 });
  let body: { runId?: unknown; billingStatus?: unknown; billingNote?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "The request was not understood." }, { status: 400 });
  }
  const runId = String(body.runId ?? "");
  const status = String(body.billingStatus ?? "") as (typeof STATUSES)[number];
  if (!/^[0-9a-f-]{36}$/i.test(runId) || !STATUSES.includes(status)) {
    return Response.json({ error: "Choose Unbilled, Billed or Not billable." }, { status: 400 });
  }
  const note = body.billingNote == null ? null : String(body.billingNote).trim().slice(0, 200) || null;
  const { userClient } = await import("@/lib/supabase/server");
  const sb = await userClient();
  // Row-level security only lets client leads and admins change this; others update nothing.
  const { data, error } = await sb
    .from("runs")
    .update({ billing_status: status, billing_note: note })
    .eq("id", runId)
    .select("id");
  if (error) {
    console.error("billing update failed", error);
    return Response.json({ error: "We couldn't save that. Please try again." }, { status: 500 });
  }
  if (!data?.length) {
    return Response.json({ error: "Only the client lead or an admin can change billing for this pull." }, { status: 403 });
  }
  const {
    data: { user },
  } = await sb.auth.getUser();
  const { adminClient } = await import("@/lib/supabase/server");
  await adminClient().from("audit_log").insert({ user_id: user?.id, action: "run.billing", detail: { run_id: runId, status, note } });
  return Response.json({ ok: true });
}
