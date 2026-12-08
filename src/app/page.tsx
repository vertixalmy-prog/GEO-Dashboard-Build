import Link from "next/link";
import { SampleBanner } from "@/components/ui";
import { dataMode, listClientCards } from "@/lib/data";
import { fmtDate, fmtPct, ordinal, signed } from "@/lib/format";

export default async function Home() {
  const cards = await listClientCards();
  let canAdd = false;
  if (dataMode() === "live") {
    const { isAdminUser } = await import("@/lib/live/clients");
    canAdd = await isAdminUser();
  }
  return (
    <div>
      {dataMode() === "sample" && <SampleBanner />}
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Clients</h1>
        {canAdd && (
          <Link href="/clients/new" className="rounded bg-brand text-white font-medium px-4 py-2 text-sm">
            + Add a client
          </Link>
        )}
      </div>
      <p className="muted mt-1 mb-6">Pick a client to see how AI assistants talk about them and what to fix.</p>
      {cards.length === 0 && (
        <div className="card">
          <h2 className="font-semibold">You don&apos;t have any clients yet</h2>
          <p className="mt-1">
            {canAdd
              ? "Press \"Add a client\" to set up your first one."
              : "You only see clients you have been added to. Ask the GEO admin or the client lead to add you, then reload this page."}
          </p>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {cards.map(({ client: c, latest, previous, urgentAlerts: urgent }) => {
          if (!latest) {
            return (
              <Link key={c.slug} href={`/clients/${c.slug}`} className="card block hover:border-brand focus:border-brand outline-none">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-lg font-semibold">{c.name}</h2>
                  <span className="muted text-sm">{c.industry}</span>
                </div>
                <p className="mt-3">No pulls yet.</p>
                <div className="mt-4 text-brand text-sm font-medium">Open and run the first pull →</div>
              </Link>
            );
          }
          const me = latest.brands.find((b) => b.isClient)!;
          const rank = [...latest.brands].sort((a, b) => b.shareOfModel - a.shareOfModel).findIndex((b) => b.isClient) + 1;
          const prev = previous?.brands.find((b) => b.isClient);
          const delta = prev ? me.shareOfModel - prev.shareOfModel : null;
          return (
            <Link key={c.slug} href={`/clients/${c.slug}`} className="card block hover:border-brand focus:border-brand outline-none">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold">{c.name}</h2>
                <span className="muted text-sm">{c.industry}</span>
              </div>
              <div className="mt-3 flex items-baseline gap-3">
                <span className="text-3xl font-semibold num">{fmtPct(me.shareOfModel, 1)}</span>
                <span className="muted text-sm">share of model, {ordinal(rank)} of {latest.brands.length}</span>
              </div>
              {delta !== null && (
                <div className={`text-sm num ${delta >= 0 ? "text-good-ink" : "text-critical"}`}>
                  {delta >= 0 ? "▲" : "▼"} {signed(delta)} points since the last pull
                </div>
              )}
              <div className="mt-3 text-sm">
                {urgent > 0 ? (
                  <span>⚠️ {urgent} change{urgent > 1 ? "s" : ""} to look at</span>
                ) : (
                  <span>No big changes</span>
                )}
                <span className="muted"> · last pull {fmtDate(latest.startedAt)}</span>
              </div>
              <div className="mt-4 text-brand text-sm font-medium">Open dashboard →</div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
