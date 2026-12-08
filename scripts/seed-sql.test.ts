// Generates supabase/seed/pilot_clients.sql from src/lib/clients/seed.ts.
// Run: VITEST_SCRIPTS=1 npx vitest run
import { writeFileSync } from "node:fs";
import { test } from "vitest";
import { PILOT_CLIENTS } from "@/lib/clients/seed";

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const j = (v: unknown) => `${q(JSON.stringify(v))}::jsonb`;

test("write seed", () => {
  const out: string[] = ["-- Pilot clients and their starter questions. Safe to run more than once."];
  for (const c of PILOT_CLIENTS) {
    out.push(
      `insert into clients (slug, name, industry, market, country_code, website, brand, competitors, key_messages, schedule)
values (${q(c.slug)}, ${q(c.name)}, ${q(c.industry)}, ${q(c.market)}, 'MY', ${q(c.website)}, ${j(c.brand)}, ${j(c.competitors)},
        array[${c.keyMessages.map(q).join(", ")}]::text[], ${j(c.schedule)})
on conflict (slug) do update set brand = excluded.brand, competitors = excluded.competitors,
  key_messages = excluded.key_messages, website = excluded.website;`,
    );
    out.push(
      `insert into prompts (client_id, code, topic, text)
select c.id, v.code, v.topic, v.text from clients c, (values
${c.prompts.map((p) => `  (${q(p.id)}, ${q(p.topic)}, ${q(p.text)})`).join(",\n")}
) as v(code, topic, text)
where c.slug = ${q(c.slug)}
on conflict (client_id, code) where code is not null do update set text = excluded.text, topic = excluded.topic;`,
    );
  }
  writeFileSync("supabase/seed/pilot_clients.sql", out.join("\n\n") + "\n");
});
