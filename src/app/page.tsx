import Link from "next/link";
import { SampleBanner } from "@/components/ui";
import { DATA_MODE, getDashboard, listClients } from "@/lib/data";
import { fmtDate, fmtPct, ordinal, signed } from "@/lib/format";

export default function Home() {
  const clients = listClients();
  return (
    <div>
      {DATA_MODE === "sample" && <SampleBanner />}
      <h1 className="text-2xl font-semibold">Clients</h1>
      <p className="muted mt-1 mb-6">Pick a client to see how AI assistants talk about them and what to fix.</p>
      <div className="grid gap-4 md:grid-cols-2">
        {clients.map((c) => {
          const d = getDashboard(c.slug)!;
          const me = d.latest.brands.find((b) => b.isClient)!;
          const rank = [...d.latest.brands].sort((a, b) => b.shareOfModel - a.shareOfModel).findIndex((b) => b.isClient) + 1;
          const prev = d.previous?.brands.find((b) => b.isClient);
          const delta = prev ? me.shareOfModel - prev.shareOfModel : null;
          const urgent = d.alerts.filter((a) => a.severity === "critical" || a.severity === "serious").length;
          return (
            <Link key={c.slug} href={`/clients/${c.slug}`} className="card block hover:border-brand focus:border-brand outline-none">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold">{c.name}</h2>
                <span className="muted text-sm">{c.industry}</span>
              </div>
              <div className="mt-3 flex items-baseline gap-3">
                <span className="text-3xl font-semibold num">{fmtPct(me.shareOfModel, 1)}</span>
                <span className="muted text-sm">share of model, {ordinal(rank)} of {d.latest.brands.length}</span>
              </div>
              {delta !== null && (
                <div className={`text-sm num ${delta >= 0 ? "text-good-ink" : "text-critical"}`}>
                  {delta >= 0 ? "▲" : "▼"} {signed(delta)} points since the last run
                </div>
              )}
              <div className="mt-3 text-sm">
                {urgent > 0 ? (
                  <span>⚠️ {urgent} change{urgent > 1 ? "s" : ""} to look at</span>
                ) : (
                  <span>No big changes</span>
                )}
                <span className="muted"> · last run {fmtDate(d.latest.startedAt)}</span>
              </div>
              <div className="mt-4 text-brand text-sm font-medium">Open dashboard →</div>
            </Link>
          );
        })}
      </div>
      <p className="muted text-sm mt-8">
        Adding new clients from this screen comes in a later update. For now, ask the GEO admin to add one.
      </p>
    </div>
  );
}
