import Link from "next/link";
import { notFound } from "next/navigation";
import { heat, SentimentBars, ShareOfModelBars } from "@/components/charts";
import { FixesAndReadiness } from "@/components/FixesAndReadiness";
import { PrintButton } from "@/components/PrintButton";
import { AlertList, Kpi, SampleBanner, Section } from "@/components/ui";
import { ASSISTANTS } from "@/lib/assistants";
import { RunPanel } from "@/components/RunPanel";
import { dataMode, getDashboard } from "@/lib/data";
import { fmtDate, fmtPct, ordinal, signed } from "@/lib/format";

export default async function ClientDashboard({ params }: PageProps<"/clients/[slug]">) {
  const { slug } = await params;
  const d = await getDashboard(slug);
  if (!d) notFound();
  const { client, latest, previous, history } = d;
  const live = dataMode() === "live";

  if (!latest) {
    return (
      <div className="space-y-6">
        <div>
          <Link href="/" className="text-sm text-brand">← All clients</Link>
          <h1 className="text-2xl font-semibold mt-1">{client.name}</h1>
        </div>
        <section className="card space-y-3">
          <h2 className="text-lg font-semibold">No pulls yet</h2>
          <p>
            A pull asks the AI assistants all {client.prompts.length} questions for {client.name}, {client.schedule.repeats} times each,
            and turns the answers into this dashboard. It takes about 5 to 10 minutes.
          </p>
          <RunPanel slug={client.slug} live={live} activeRunId={d.activeRun?.id ?? null} big />
        </section>
      </div>
    );
  }

  const me = latest.brands.find((b) => b.isClient)!;
  const prevMe = previous?.brands.find((b) => b.isClient);
  const ranked = [...latest.brands].sort((a, b) => b.shareOfModel - a.shareOfModel);
  const rank = ranked.findIndex((b) => b.isClient) + 1;
  const leader = ranked[0];
  const totalMentions = me.sentiment.positive + me.sentiment.neutral + me.sentiment.negative;
  const positivePct = totalMentions ? (me.sentiment.positive / totalMentions) * 100 : 0;
  const repeats = client.schedule.repeats;
  const brands = latest.brands.map((b) => b.brand);

  const headline =
    rank === 1
      ? `${client.brand.name} leads: it has the biggest share of brand mentions in AI answers.`
      : `${client.brand.name} is ${ordinal(rank)} of ${ranked.length}. ${leader.brand} leads with ${fmtPct(leader.shareOfModel, 1)} of brand mentions.`;

  return (
    <div className="space-y-6">
      {latest.isSample && <SampleBanner />}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/" className="text-sm text-brand no-print">← All clients</Link>
          <h1 className="text-2xl font-semibold mt-1">{client.name}</h1>
          <p className="muted text-sm mt-1">
            Last run {fmtDate(latest.startedAt)} · {latest.answers} answers from {latest.byAssistant.length} AI assistants ·{" "}
            {client.prompts.length} questions, each asked {repeats} times
            {latest.errors > 0 && ` · ${latest.errors} answers failed and are left out`}
          </p>
        </div>
        <div className="flex gap-2 no-print">
          <PrintButton />
          <RunPanel slug={client.slug} live={live} activeRunId={d.activeRun?.id ?? null} />
        </div>
      </div>

      <section className="card">
        <p className="text-lg">{headline}</p>
        <p className="muted text-sm mt-1">
          AI assistants mentioned {client.brand.name} in {fmtPct(me.mentionRate)} of answers (between{" "}
          {fmtPct(me.mentionRateSpread.min)} and {fmtPct(me.mentionRateSpread.max)} across the {repeats} repeats). Answers change
          from run to run, so we show the range, not one lucky answer.
        </p>
      </section>

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Kpi
          label="Share of model"
          value={fmtPct(me.shareOfModel, 1)}
          sub="Share of all brand mentions"
          delta={prevMe ? { text: `${signed(me.shareOfModel - prevMe.shareOfModel)} pts vs last run`, good: me.shareOfModel >= prevMe.shareOfModel } : undefined}
        />
        <Kpi
          label="Mentioned in"
          value={fmtPct(me.mentionRate)}
          sub="of all answers"
          delta={prevMe ? { text: `${signed(me.mentionRate - prevMe.mentionRate)} pts vs last run`, good: me.mentionRate >= prevMe.mentionRate } : undefined}
        />
        <Kpi
          label="Average position"
          value={me.avgPosition ? ordinal(Math.round(me.avgPosition)) : "—"}
          sub={me.avgPosition ? `${me.avgPosition} on average, when mentioned (1st = named first)` : "Not mentioned"}
        />
        <Kpi label="Positive tone" value={fmtPct(positivePct)} sub="of mentions are positive" />
      </div>

      <Section title="What changed" subtitle={previous ? `Compared with the run on ${fmtDate(previous.startedAt)}.` : "This is the first run, so there is nothing to compare yet."}>
        <AlertList alerts={d.alerts} clientSlug={client.slug} />
      </Section>

      <FixesAndReadiness slug={client.slug} answerFixes={d.fixes} website={client.website} />

      <Section title="Share of model against competitors" subtitle="Who AI assistants name most often when people ask these questions.">
        <ShareOfModelBars brands={latest.brands} />
      </Section>

      <Section title="By AI assistant" subtitle="How often each assistant mentions each brand. Darker means more often.">
        <div className="overflow-x-auto">
          <table className="w-full text-sm num">
            <thead>
              <tr className="text-left muted border-b border-grid">
                <th className="py-2 pr-3 font-normal">Assistant</th>
                {brands.map((b) => (
                  <th key={b} className={`py-2 px-2 font-normal ${b === client.brand.name ? "text-ink font-semibold" : ""}`}>{b}</th>
                ))}
                <th className="py-2 px-2 font-normal">{client.brand.name} share of model</th>
              </tr>
            </thead>
            <tbody>
              {latest.byAssistant.map((a) => (
                <tr key={a.assistant} className="border-b border-grid">
                  <td className="py-2 pr-3">
                    {ASSISTANTS[a.assistant].label}
                    {a.errors > 0 && <span className="muted text-xs"> ({a.errors} failed)</span>}
                  </td>
                  {brands.map((b) => (
                    <td key={b} className="py-1 px-1">
                      <div className="rounded px-2 py-1 text-center" style={heat(a.mentionRate[b])} title={`${ASSISTANTS[a.assistant].label} mentions ${b} in ${fmtPct(a.mentionRate[b])} of answers`}>
                        {fmtPct(a.mentionRate[b])}
                      </div>
                    </td>
                  ))}
                  <td className="py-2 px-2 font-semibold">{fmtPct(a.clientShareOfModel, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Trend over time" subtitle="Share of model at each run.">
        <div className="overflow-x-auto">
          <table className="w-full text-sm num">
            <thead>
              <tr className="text-left muted border-b border-grid">
                <th className="py-2 pr-3 font-normal">Brand</th>
                {history.map((h) => (
                  <th key={h.runId} className="py-2 px-2 font-normal">{fmtDate(h.startedAt)}</th>
                ))}
                <th className="py-2 px-2 font-normal">Change since first run</th>
              </tr>
            </thead>
            <tbody>
              {brands.map((b) => {
                const vals = history.map((h) => h.brands.find((x) => x.brand === b)?.shareOfModel ?? 0);
                const change = vals[vals.length - 1] - vals[0];
                return (
                  <tr key={b} className={`border-b border-grid ${b === client.brand.name ? "font-semibold" : ""}`}>
                    <td className="py-2 pr-3">{b}</td>
                    {vals.map((v, i) => (
                      <td key={i} className="py-2 px-2">{fmtPct(v, 1)}</td>
                    ))}
                    <td className={`py-2 px-2 ${change > 0 ? "text-good-ink" : change < 0 ? "text-critical" : ""}`}>
                      {signed(change)} pts
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Tone of mentions" subtitle="Whether answers describe each brand positively, neutrally or negatively.">
        <SentimentBars brands={latest.brands} />
      </Section>

      <Section title="Key messages" subtitle="How often answers that mention the client also carry its key message.">
        <ul className="space-y-2">
          {latest.keyMessages.map((k) => (
            <li key={k.message} className="flex items-baseline gap-3">
              <span className="text-2xl font-semibold num w-20">{fmtPct(k.rateWhenMentioned)}</span>
              <span>&ldquo;{k.message}&rdquo;</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Sources AI cites most" subtitle="The websites assistants point to. These are the places to earn coverage.">
        <div className="overflow-x-auto">
          <table className="w-full text-sm num">
            <thead>
              <tr className="text-left muted border-b border-grid">
                <th className="py-2 pr-3 font-normal">Website</th>
                <th className="py-2 px-2 font-normal">Type</th>
                <th className="py-2 px-2 font-normal">Cited in</th>
                <th className="py-2 px-2 font-normal">In answers that mention {client.brand.name}</th>
                <th className="py-2 px-2 font-normal">In answers with competitors only</th>
              </tr>
            </thead>
            <tbody>
              {latest.sources.slice(0, 12).map((s) => (
                <tr key={s.domain} className="border-b border-grid">
                  <td className="py-2 pr-3">{s.domain}</td>
                  <td className="py-2 px-2 muted">{s.kind}</td>
                  <td className="py-2 px-2">{fmtPct(s.citationRate)} of answers</td>
                  <td className="py-2 px-2">{s.withClient}</td>
                  <td className="py-2 px-2">{s.withCompetitorOnly}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="All questions" subtitle="Open a question to read every answer, side by side.">
        <div className="overflow-x-auto">
          <table className="w-full text-sm num">
            <thead>
              <tr className="text-left muted border-b border-grid">
                <th className="py-2 pr-3 font-normal">Question</th>
                <th className="py-2 px-2 font-normal">Topic</th>
                <th className="py-2 px-2 font-normal">{client.brand.name} mentioned</th>
                <th className="py-2 px-2 font-normal">Position</th>
                <th className="py-2 px-2 font-normal">Named more often</th>
                <th className="py-2 px-2 font-normal">Stable?</th>
              </tr>
            </thead>
            <tbody>
              {latest.byPrompt.map((p) => (
                <tr key={p.promptId} className="border-b border-grid">
                  <td className="py-2 pr-3">
                    <Link className="text-brand hover:underline" href={`/clients/${client.slug}/questions/${p.promptId}`}>{p.text}</Link>
                  </td>
                  <td className="py-2 px-2 muted">{p.topic}</td>
                  <td className="py-2 px-2">{fmtPct(p.clientMentionRate)}</td>
                  <td className="py-2 px-2">{p.clientAvgPosition ? ordinal(Math.round(p.clientAvgPosition)) : "—"}</td>
                  <td className="py-2 px-2">{p.leader ? `${p.leader.brand} (${fmtPct(p.leader.mentionRate)})` : "—"}</td>
                  <td className="py-2 px-2">{p.consistency === "steady" ? "Yes" : "Mixed"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Cost and method" subtitle="What this client costs to track, and how the answers are collected.">
        <p className="text-sm">
          Each run asks {client.prompts.length} questions × {client.schedule.assistants.length} assistants × {repeats} repeats ={" "}
          <strong>{d.cost.answersPerRun} answers</strong>, costing about <strong>US${d.cost.costPerRunUsd.toFixed(2)}</strong>. At{" "}
          {client.schedule.runsPerWeek} run{client.schedule.runsPerWeek > 1 ? "s" : ""} a week, that is about{" "}
          <strong>US${d.cost.monthlyUsd.toFixed(0)} (RM{d.cost.monthlyMyr}) a month</strong>.{" "}
          <Link href="/costs" className="text-brand underline">See all clients</Link>.
        </p>
        <ul className="mt-3 space-y-1 text-sm">
          {client.schedule.assistants.map((id) => (
            <li key={id}>
              <strong>{ASSISTANTS[id].label}:</strong> <span className="muted">{ASSISTANTS[id].method}</span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
