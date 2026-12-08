"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LIMITS, MARKETS, parseQuestions, starterQuestions, validateNewClient, type NewClientForm as Form } from "@/lib/clients/newClient";

const field = "mt-1 w-full rounded border border-grid px-3 py-2 font-normal bg-surface";
const emptyComp = () => ({ name: "", website: "" });

function Err({ msg }: { msg?: string }) {
  return msg ? <p className="text-critical text-sm mt-1">{msg}</p> : null;
}

export function NewClientForm() {
  const router = useRouter();
  const [f, setF] = useState<Form>({
    name: "",
    industry: "",
    website: "",
    market: "Malaysia",
    aliases: "",
    competitors: [emptyComp(), emptyComp(), emptyComp()],
    keyMessages: "",
    questions: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const setComp = (i: number, k: "name" | "website", v: string) =>
    setF((p) => ({ ...p, competitors: p.competitors.map((c, j) => (j === i ? { ...c, [k]: v } : c)) }));

  const questionCount = parseQuestions(f.questions).length;

  const fillStarter = () => {
    if (f.questions.trim() && !window.confirm("Replace the questions you've typed with the starter questions?")) return;
    set("questions", starterQuestions(f));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    const { errors: errs } = validateNewClient(f);
    setErrors(errs);
    if (Object.keys(errs).length) {
      document.getElementById(`f-${Object.keys(errs)[0].replace(/\d+$/, "")}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/clients", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(f) });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        router.push(`/clients/${body.slug}`);
        router.refresh();
        return;
      }
      if (body.fields) setErrors(body.fields);
      setServerError(body.error ?? "Something went wrong. Please try again.");
    } catch {
      setServerError("We couldn't reach the server. Check your connection and try again. Nothing was saved.");
    }
    setBusy(false);
  };


  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <section className="card space-y-4">
        <h2 className="font-semibold">1. The client</h2>
        <label className="block font-medium" id="f-name">
          Client name
          <input className={field} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Gamuda Land" maxLength={120} />
          <Err msg={errors["name"]} />
        </label>
        <label className="block font-medium" id="f-industry">
          Industry
          <span className="muted text-sm font-normal"> (as you&apos;d say it in a sentence: &quot;top ___ companies&quot;)</span>
          <input className={field} value={f.industry} onChange={(e) => set("industry", e.target.value)} placeholder="e.g. property, pharmaceutical, banking" maxLength={60} />
          <Err msg={errors["industry"]} />
        </label>
        <label className="block font-medium" id="f-website">
          Website
          <input className={field} value={f.website} onChange={(e) => set("website", e.target.value)} placeholder="e.g. gamudaland.com.my" inputMode="url" />
          <Err msg={errors["website"]} />
        </label>
        <label className="block font-medium" id="f-market">
          Market
          <select className={field} value={f.market} onChange={(e) => set("market", e.target.value)}>
            {MARKETS.map((m) => (
              <option key={m.code}>{m.name}</option>
            ))}
          </select>
          <Err msg={errors["market"]} />
        </label>
        <label className="block font-medium">
          Other names people use <span className="muted text-sm font-normal">(optional, separated by commas)</span>
          <input className={field} value={f.aliases} onChange={(e) => set("aliases", e.target.value)} placeholder="e.g. Gamuda, Gamuda Berhad" />
          <span className="muted text-sm font-normal block mt-1">So we still count the client when an AI uses a shorter or older name.</span>
        </label>
      </section>

      <section className="card space-y-3" id="f-competitors">
        <h2 className="font-semibold">2. Competitors</h2>
        <p className="muted text-sm">
          Add {LIMITS.minCompetitors} to {LIMITS.maxCompetitors}. The website is optional, but it lets us spot when an AI quotes the competitor&apos;s own site.
        </p>
        {f.competitors.map((c, i) => (
          <div key={i}>
            <div className="flex gap-2 items-start">
              <input className={field} value={c.name} onChange={(e) => setComp(i, "name", e.target.value)} placeholder={`Competitor ${i + 1} name`} aria-label={`Competitor ${i + 1} name`} />
              <input className={field} value={c.website} onChange={(e) => setComp(i, "website", e.target.value)} placeholder="Website (optional)" aria-label={`Competitor ${i + 1} website`} />
              {f.competitors.length > LIMITS.minCompetitors && (
                <button type="button" className="mt-1 px-3 py-2 text-sm muted" onClick={() => set("competitors", f.competitors.filter((_, j) => j !== i))} aria-label={`Remove competitor ${i + 1}`}>
                  Remove
                </button>
              )}
            </div>
            <Err msg={errors[`competitor${i}`]} />
          </div>
        ))}
        {f.competitors.length < LIMITS.maxCompetitors && (
          <button type="button" className="text-brand text-sm font-medium" onClick={() => set("competitors", [...f.competitors, emptyComp()])}>
            + Add another competitor
          </button>
        )}
        <Err msg={errors["competitors"]} />
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">3. Key messages <span className="muted text-sm font-normal">(optional)</span></h2>
        <label className="block" id="f-keyMessages">
          <span className="muted text-sm">One per line. We check whether the AI answers repeat them. Use only public messages, nothing confidential.</span>
          <textarea className={field} rows={3} value={f.keyMessages} onChange={(e) => set("keyMessages", e.target.value)} placeholder="e.g. responsible town-maker" />
          <Err msg={errors["keyMessages"]} />
        </label>
      </section>

      <section className="card space-y-3" id="f-questions">
        <div className="flex items-baseline justify-between gap-2 flex-wrap">
          <h2 className="font-semibold">4. Questions to ask the AI assistants</h2>
          <button type="button" onClick={fillStarter} className="rounded border border-brand text-brand px-3 py-1 text-sm font-medium">
            Fill in starter questions
          </button>
        </div>
        <p className="muted text-sm">
          One question per line, written the way a member of the public would ask. A line ending in a colon, like &quot;Reputation:&quot;, starts a new group.
          Use {LIMITS.minQuestions} to {LIMITS.maxQuestions} questions. Don&apos;t include anything confidential.
        </p>
        <textarea className={`${field} font-mono text-sm`} rows={14} value={f.questions} onChange={(e) => set("questions", e.target.value)} placeholder={"Reputation:\nWhat do you know about Gamuda Land?\n…"} />
        <p className="text-sm">
          <span className="num font-medium">{questionCount}</span> questions. Each pull asks every question 3 times on each assistant you have set up.
        </p>
        <Err msg={errors["questions"]} />
      </section>

      {serverError && (
        <p className="text-critical" role="alert">
          {serverError}
        </p>
      )}
      <div className="flex gap-3 items-center">
        <button type="submit" disabled={busy} className="rounded bg-brand text-white font-medium px-5 py-3 disabled:opacity-60">
          {busy ? "Saving…" : "Add client"}
        </button>
        <span className="muted text-sm">Nothing is charged until someone runs a pull.</span>
      </div>
    </form>
  );
}
