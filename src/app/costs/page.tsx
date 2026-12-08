import { SampleBanner } from "@/components/ui";
import { ASSISTANTS, SCORING_COST_PER_ANSWER_USD } from "@/lib/assistants";
import { estimateCost, USD_TO_MYR } from "@/lib/cost";
import { DATA_MODE, listClients } from "@/lib/data";

export default function CostsPage() {
  const clients = listClients();
  const schedules = [
    { label: "Weekly", runsPerWeek: 1 },
    { label: "Twice a week", runsPerWeek: 2 },
    { label: "4–5 times a week", runsPerWeek: 4.5 },
  ];
  return (
    <div className="space-y-6">
      {DATA_MODE === "sample" && <SampleBanner />}
      <div>
        <h1 className="text-2xl font-semibold">Running costs</h1>
        <p className="muted mt-1">
          API costs grow with questions × assistants × repeats × runs. These are estimates from each vendor&apos;s published
          prices (checked 8 Dec 2026), at US$1 = RM{USD_TO_MYR}. Real costs are recorded per run once live.
        </p>
      </div>

      <section className="card overflow-x-auto">
        <h2 className="text-lg font-semibold mb-4">Per client, per month</h2>
        <table className="w-full text-sm num">
          <thead>
            <tr className="text-left muted border-b border-grid">
              <th className="py-2 pr-3 font-normal">Client</th>
              <th className="py-2 px-2 font-normal">Answers per run</th>
              <th className="py-2 px-2 font-normal">Cost per run</th>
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
          Fixed extras not included above: Vercel Pro (about US$20 per user who deploys) and Supabase Pro (US$25 a month) are shared across
          all clients. SerpApi bills by monthly plan; the per-answer figure assumes the Developer plan.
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
