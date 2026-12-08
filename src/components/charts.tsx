import type { BrandStats } from "@/lib/scoring/aggregate";
import { fmtPct } from "@/lib/format";

// Small, dependency-free charts. Every value is also written as text, so nothing
// depends on colour alone, and every chart has a table view underneath.

/** Horizontal bars: share of model per brand, with the min-max range across repeats. */
export function ShareOfModelBars({ brands }: { brands: BrandStats[] }) {
  const rows = [...brands].sort((a, b) => b.shareOfModel - a.shareOfModel);
  const max = Math.max(50, ...rows.map((r) => r.shareOfModelSpread.max));
  return (
    <figure>
      <div className="space-y-3" role="img" aria-label="Share of model by brand">
        {rows.map((b) => (
          <div key={b.brand} className="grid grid-cols-[160px_1fr_120px] items-center gap-3 group">
            <div className={`text-sm truncate ${b.isClient ? "font-semibold" : ""}`}>{b.brand}{b.isClient ? " (client)" : ""}</div>
            <div className="relative h-6" title={`${b.brand}: ${fmtPct(b.shareOfModel, 1)} share of model. Range across repeats ${fmtPct(b.shareOfModelSpread.min, 1)} to ${fmtPct(b.shareOfModelSpread.max, 1)}.`}>
              <div className="absolute inset-y-0 left-0 right-0 border-l border-grid" />
              <div
                className="absolute top-1 bottom-1 left-0 rounded-r"
                style={{ width: `${(b.shareOfModel / max) * 100}%`, background: b.isClient ? "var(--brand)" : "var(--other)" }}
              />
              {/* range whisker */}
              <div
                className="absolute top-1/2 h-[2px] -translate-y-1/2 bg-ink"
                style={{ left: `${(b.shareOfModelSpread.min / max) * 100}%`, width: `${Math.max(0.5, ((b.shareOfModelSpread.max - b.shareOfModelSpread.min) / max) * 100)}%` }}
              />
            </div>
            <div className="text-sm num">
              <span className="font-semibold">{fmtPct(b.shareOfModel, 1)}</span>{" "}
              <span className="muted text-xs">({b.shareOfModelSpread.min.toFixed(0)}–{b.shareOfModelSpread.max.toFixed(0)})</span>
            </div>
          </div>
        ))}
      </div>
      <figcaption className="muted text-xs mt-3">
        Bar = share of all brand mentions across every answer. Black line = lowest to highest across the repeat runs.
      </figcaption>
    </figure>
  );
}

/** Stacked bar of positive / neutral / negative mentions for each brand. */
export function SentimentBars({ brands }: { brands: BrandStats[] }) {
  return (
    <figure>
      <div className="flex gap-4 text-xs muted mb-3" aria-hidden>
        <Legend color="var(--pos)" label="Positive" />
        <Legend color="var(--neu)" label="Neutral" />
        <Legend color="var(--neg)" label="Negative" />
      </div>
      <div className="space-y-3">
        {brands.map((b) => {
          const total = b.sentiment.positive + b.sentiment.neutral + b.sentiment.negative;
          const p = (n: number) => (total ? (n / total) * 100 : 0);
          return (
            <div key={b.brand} className="grid grid-cols-[160px_1fr_150px] items-center gap-3">
              <div className={`text-sm truncate ${b.isClient ? "font-semibold" : ""}`}>{b.brand}</div>
              <div className="flex h-5 gap-[2px] rounded overflow-hidden" title={`${b.brand}: ${b.sentiment.positive} positive, ${b.sentiment.neutral} neutral, ${b.sentiment.negative} negative mentions`}>
                {total === 0 ? (
                  <div className="flex-1 bg-grid" />
                ) : (
                  <>
                    <div style={{ width: `${p(b.sentiment.positive)}%`, background: "var(--pos)" }} />
                    <div style={{ width: `${p(b.sentiment.neutral)}%`, background: "var(--neu)" }} />
                    <div style={{ width: `${p(b.sentiment.negative)}%`, background: "var(--neg)" }} />
                  </>
                )}
              </div>
              <div className="text-xs num">
                {fmtPct(p(b.sentiment.positive))} positive · {fmtPct(p(b.sentiment.negative))} negative
              </div>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="inline-block w-3 h-3 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}

/** Background shade for a 0-100 value, from a single-hue blue ramp. Text stays dark or white for contrast. */
export function heat(value: number): { background: string; color: string } {
  const steps = ["#f3f8fe", "#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac"];
  const i = Math.min(steps.length - 1, Math.floor((value / 100) * steps.length));
  return { background: steps[i], color: i >= 4 ? "#ffffff" : "#191919" };
}
