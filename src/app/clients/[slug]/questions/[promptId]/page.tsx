import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment, type ReactNode } from "react";
import { SampleBanner } from "@/components/ui";
import { ASSISTANT_ORDER, ASSISTANTS } from "@/lib/assistants";
import { getDashboard, listClients } from "@/lib/data";
import { fmtDate, fmtPct, ordinal } from "@/lib/format";
import { brandPattern } from "@/lib/scoring/score";
import type { Brand, ScoredAnswer } from "@/lib/types";

export function generateStaticParams() {
  return listClients().flatMap((c) => c.prompts.map((p) => ({ slug: c.slug, promptId: p.id })));
}

/** Highlight brand names in an answer. Client in blue, competitors in grey. */
function highlight(text: string, client: Brand, competitors: Brand[]): ReactNode[] {
  const all = [client, ...competitors];
  const sources = all.map((b) => brandPattern(b).source);
  const re = new RegExp(sources.join("|"), "giu");
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    out.push(text.slice(last, m.index));
    const isClient = brandPattern(client).test(m[0]);
    out.push(
      <mark key={m.index} className={`rounded px-0.5 ${isClient ? "bg-[#cce3fd] font-semibold" : "bg-[#eeeeee]"}`}>
        {m[0]}
      </mark>,
    );
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}

function AnswerCard({ a, clientName, client, competitors }: { a: ScoredAnswer; clientName: string; client: Brand; competitors: Brand[] }) {
  const me = a.mentions.find((m) => m.brand === clientName);
  return (
    <div className="rounded-lg border border-grid p-3 text-sm bg-surface">
      <div className="flex justify-between muted text-xs mb-2">
        <span>Repeat {a.repeat}</span>
        <span>
          {a.error ? "Failed" : me?.mentioned ? `${clientName} named ${ordinal(me.position!)} · ${me.sentiment}` : `${clientName} not mentioned`}
        </span>
      </div>
      {a.error ? <p>{a.error}</p> : <p className="leading-relaxed">{highlight(a.text, client, competitors)}</p>}
      {a.citations.length > 0 && (
        <div className="mt-2 text-xs muted">
          Sources: {a.sourceDomains.join(", ")}
        </div>
      )}
    </div>
  );
}

export default async function QuestionPage({ params }: PageProps<"/clients/[slug]/questions/[promptId]">) {
  const { slug, promptId } = await params;
  const d = getDashboard(slug);
  const prompt = d?.client.prompts.find((p) => p.id === promptId);
  if (!d || !prompt) notFound();
  const { client } = d;
  const run = d.runs[d.runs.length - 1];
  const prevRun = d.runs.length > 1 ? d.runs[d.runs.length - 2] : null;
  const stats = d.latest.byPrompt.find((p) => p.promptId === promptId)!;
  const prevStats = d.previous?.byPrompt.find((p) => p.promptId === promptId);
  const answers = run.answers.filter((a) => a.promptId === promptId);

  return (
    <div className="space-y-6">
      {run.isSample && <SampleBanner />}
      <div>
        <Link href={`/clients/${client.slug}`} className="text-sm text-brand">← {client.name} dashboard</Link>
        <h1 className="text-2xl font-semibold mt-1">&ldquo;{prompt.text}&rdquo;</h1>
        <p className="muted text-sm mt-1">
          {prompt.topic} · run on {fmtDate(run.startedAt)} · {client.brand.name} mentioned in {fmtPct(stats.clientMentionRate)} of answers
          {prevStats && ` (last run: ${fmtPct(prevStats.clientMentionRate)})`}
          {stats.leader && ` · ${stats.leader.brand} mentioned in ${fmtPct(stats.leader.mentionRate)}`}
        </p>
      </div>

      {ASSISTANT_ORDER.filter((id) => answers.some((a) => a.assistant === id)).map((id) => {
        const mine = answers.filter((a) => a.assistant === id).sort((x, y) => x.repeat - y.repeat);
        const prev = prevRun?.answers.filter((a) => a.promptId === promptId && a.assistant === id).sort((x, y) => x.repeat - y.repeat) ?? [];
        return (
          <section key={id} className="card">
            <h2 className="font-semibold">{ASSISTANTS[id].label}</h2>
            <p className="muted text-xs mb-3">{ASSISTANTS[id].method}</p>
            <div className="grid gap-3 md:grid-cols-3">
              {mine.map((a) => (
                <AnswerCard key={a.repeat} a={a} clientName={client.brand.name} client={client.brand} competitors={client.competitors} />
              ))}
            </div>
            {prev.length > 0 && (
              <details className="mt-3">
                <summary className="text-sm text-brand cursor-pointer">Show answers from the previous run ({fmtDate(prevRun!.startedAt)})</summary>
                <div className="grid gap-3 md:grid-cols-3 mt-3">
                  {prev.map((a) => (
                    <Fragment key={a.repeat}>
                      <AnswerCard a={a} clientName={client.brand.name} client={client.brand} competitors={client.competitors} />
                    </Fragment>
                  ))}
                </div>
              </details>
            )}
          </section>
        );
      })}
    </div>
  );
}
