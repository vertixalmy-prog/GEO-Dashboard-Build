import type { Alert } from "@/lib/scoring/alerts";
import type { ReactNode } from "react";

export function SampleBanner() {
  return (
    <div role="note" className="mb-6 rounded-lg border border-[#fbb315] bg-[#fff8e6] px-4 py-3 text-sm">
      {process.env.DEMO_MODE === "1" ? (
        <>
          <strong>Demo with sample data.</strong> The numbers are made up to show how the dashboard works. No AI is asked and
          nothing is charged. Do not quote these numbers as real results.
        </>
      ) : (
        <>
          <strong>Sample data.</strong> These numbers are made up so you can try the dashboard. Real AI answers appear
          once the API keys are added. Do not send sample numbers to a client.
        </>
      )}
    </div>
  );
}

export function Section({ title, subtitle, children, id }: { title: string; subtitle?: string; children: ReactNode; id?: string }) {
  return (
    <section className="card" id={id}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {subtitle && <p className="muted text-sm mt-1 mb-4">{subtitle}</p>}
      {!subtitle && <div className="mb-4" />}
      {children}
    </section>
  );
}

export function Kpi({ label, value, sub, delta }: { label: string; value: string; sub?: string; delta?: { text: string; good: boolean | null } }) {
  return (
    <div className="card">
      <div className="muted text-sm">{label}</div>
      <div className="text-3xl font-semibold num mt-1">{value}</div>
      {delta && (
        <div className={`text-sm num mt-1 ${delta.good === null ? "muted" : delta.good ? "text-good-ink" : "text-critical"}`}>
          {delta.good === null ? "" : delta.good ? "▲ " : "▼ "}
          {delta.text}
        </div>
      )}
      {sub && <div className="muted text-xs mt-1">{sub}</div>}
    </div>
  );
}

const SEVERITY: Record<Alert["severity"], { icon: string; label: string; color: string }> = {
  critical: { icon: "⛔", label: "Act now", color: "var(--critical)" },
  serious: { icon: "⚠️", label: "Important", color: "var(--serious)" },
  warning: { icon: "👀", label: "Keep an eye on it", color: "var(--warning)" },
  good: { icon: "✅", label: "Good news", color: "var(--good)" },
};

export function AlertList({ alerts, clientSlug }: { alerts: Alert[]; clientSlug: string }) {
  if (alerts.length === 0) return <p className="text-sm">No big changes since the last run.</p>;
  return (
    <ul className="space-y-3">
      {alerts.map((a, i) => {
        const s = SEVERITY[a.severity];
        return (
          <li key={i} className="border-l-4 pl-3 py-1" style={{ borderColor: s.color }}>
            <div className="text-xs font-semibold uppercase tracking-wide muted">
              <span aria-hidden>{s.icon}</span> {s.label}
            </div>
            <div className="font-medium">{a.title}</div>
            <div className="text-sm muted">{a.detail}</div>
            {a.promptIds.length > 0 && (
              <div className="text-sm mt-1">
                See the answers:{" "}
                {a.promptIds.slice(0, 5).map((id, j) => (
                  <a key={id} className="text-brand underline mr-2" href={`/clients/${clientSlug}/questions/${id}`}>
                    question {j + 1}
                  </a>
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
