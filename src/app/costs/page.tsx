import Link from "next/link";
import { BillingSelect } from "@/components/BillingSelect";
import { SampleBanner } from "@/components/ui";
import { ASSISTANTS, SCORING_COST_PER_ANSWER_USD } from "@/lib/assistants";
import { estimateCost, USD_TO_MYR } from "@/lib/cost";
import { dataMode, listClients } from "@/lib/data";
import { fmtDate } from "@/lib/format";

const STATUS_LABEL: Record<string, string> = {
  queued: "Waiting",
  running: "Running",
  done: "Finished",
  partial: "Finished (some failed)",
  failed: "Failed",
  cancelled: "Cancelled",
};

export default async function CostsPage() {
  const clients = await listClients();
  const live = dataMode() === "live";
  const pulls = live ? await (await import("@/lib/live/runs")).listPulls() : [];
  const schedules = [
    { label: "Weekly", runsPerWeek: 1 },
    { label: "Twice a week", runsPerWeek: 2 },
    { label: "4–5 times a week", runsPerWeek: 4.5 },
  ];
  return (
    <div className="space-y-6">
      {!live && <SampleBanner />}
      <div>
        <h1 className="text-2xl font-semibold">Running costs</h1>
        <p className="muted mt-1">
          API costs grow with questions × assistants × repeats × runs. These are estimates from each vendor&apos;s published
          prices (checked 8 Dec 2026), at US$1 = RM{USD_TO_MYR}. Each pull records its own cost below, so it can be billed to the client.
        </p>
      </div>

      <section className="card overflow-x-auto">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <h2 className="text-lg font-semibold">Pulls to bill</h2>
          {live && pulls.length > 0 && (
            <a href="/api/billing" className="rounded border border-grid px-3 py-1.5 text-sm" download>
              Download as spreadsheet (CSV)
            </a>
          )}
        </div>
        {!live && <p className="muted">Pulls appear here once the app is connected to the database.</p>}
        {live && pulls.length === 0 && <p className="muted">No pulls yet. Start one from a client&apos;s dashboard.</p>}
        {pulls.length > 0 && (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left muted border-b border-grid">
                <th className="py-2 pr-3 font-normal">Date</th>
                <th className="py-2 px-2 font-normal">Client</th>
                <th className="py-2 px-2 font-normal">Reason / billing ref</th>
                <th className="py-2 px-2 font-normal">Requested by</th>
                <th className="py-2 px-2 font-normal">Status</th>
                <th className="py-2 px-2 font-normal text-right">Cost</th>
                <th className="py-2 px-2 font-normal">Billing</th>
              </tr>
            </thead>
            <tbody>
              {pulls.map((p) => (
                <tr key={p.runId} className="border-b border-grid align-top">
                  <td className="py-2 pr-3 whitespace-nowrap">{fmtDate(p.createdAt)}</td>
                  <td className="py-2 px-2">
                    <Link href={`/clients/${p.clientSlug}`} className="text-brand hover:underline">{p.client}</Link>
                  </td>
                  <td className="py-2 px-2">{p.reason ?? <span className="muted">Scheduled</span>}</td>
                  <td className="py-2 px-2 muted">{p.requestedBy ?? "—"}</td>
                  <td className="py-2 px-2">{STATUS_LABEL[p.status] ?? p.status}</td>
                  <td className="py-2 px-2 text-right num whitespace-nowrap">
                    {["queued", "running"].includes(p.status)
                      ? `about US$${(p.estimatedCostUsd ?? 0).toFixed(2)}`
                      : `US$${p.costUsd.toFixed(2)}`}
                    <div className="muted text-xs">RM{Math.round((["queued", "running"].includes(p.status) ? p.estimatedCostUsd ?? 0 : p.costUsd) * USD_TO_MYR)}</div>
                  </td>
                  <td className="py-2 px-2">
                    <BillingSelect runId={p.runId} value={p.billingStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="muted text-xs mt-3">
          Costs are worked out from each vendor&apos;s list price per answer, for answers that came back. Failed answers are not counted.
          Only the client lead or an admin can change the billing column.
        </p>
      </section>

      <section className="card overflow-x-auto">
        <h2 className="text-lg font-semibold mb-4">Per client: one pull, and if pulled regularly</h2>
        <table className="w-full text-sm num">
          <thead>
            <tr className="text-left muted border-b border-grid">
              <th className="py-2 pr-3 font-normal">Client</th>
              <th className="py-2 px-2 font-normal">Answers per pull</th>
              <th className="py-2 px-2 font-normal">Cost per pull</th>
              {schedules.map((s) => (
                <th key={s.label} className="py-2 px-2 font-normal">{s.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {clients.map((c) => {
              const base = { prompts: c.prompts.length, assistants: c.schedule.assistants, repeats: c.schedule.repeats };
              const one = estimateCost({ ...base, runsPerWeek: 1 });
              return (
                <tr key={c.slug} className="border-b border-grid">
                  <td className="py-2 pr-3">{c.name}</td>
                  <td className="py-2 px-2">{one.answersPerRun}</td>
                  <td className="py-2 px-2">US${one.costPerRunUsd.toFixed(2)}</td>
                  {schedules.map((s) => {
                    const e = estimateCost({ ...base, runsPerWeek: s.runsPerWeek });
                    return (
                      <td key={s.label} className="py-2 px-2">
                        US${e.monthlyUsd.toFixed(0)} <span className="muted">(RM{e.monthlyMyr})</span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted text-xs mt-3">
          Fixed extras not included above: hosting is on the free plans for the pilot (Vercel Hobby, Supabase Free). Moving to paid plans later adds about US$45 a month, shared across all clients. SerpApi bills by monthly plan; the per-answer figure assumes the Developer plan.
        </p>
      </section>

      <section className="card overflow-x-auto">
        <h2 className="text-lg font-semibold mb-4">Estimated cost per answer</h2>
        <table className="w-full text-sm num">
          <thead>
            <tr className="text-left muted border-b border-grid">
              <th className="py-2 pr-3 font-normal">Assistant</th>
              <th className="py-2 px-2 font-normal">Vendor</th>
              <th className="py-2 px-2 font-normal">Per answer</th>
            </tr>
          </thead>
          <tbody>
            {Object.values(ASSISTANTS).map((a) => (
              <tr key={a.id} className="border-b border-grid">
                <td className="py-2 pr-3">{a.label}</td>
                <td className="py-2 px-2 muted">{a.vendor}</td>
                <td className="py-2 px-2">US${a.estCostPerAnswerUsd.toFixed(3)}</td>
              </tr>
            ))}
            <tr>
              <td className="py-2 pr-3">Scoring each answer</td>
              <td className="py-2 px-2 muted">Anthropic API (Claude Haiku)</td>
              <td className="py-2 px-2">US${SCORING_COST_PER_ANSWER_USD.toFixed(3)}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  );
}
