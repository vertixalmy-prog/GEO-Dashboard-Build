-- Pilot clients and their starter questions. Safe to run more than once.

insert into clients (slug, name, industry, market, country_code, website, brand, competitors, key_messages, schedule)
values ('novartis-malaysia', 'Novartis Malaysia', 'Pharmaceuticals', 'Malaysia', 'MY', 'https://www.novartis.com/my-en/about/novartis-malaysia', '{"name":"Novartis","aliases":["Novartis Malaysia","Novartis Corporation (Malaysia)"],"domains":["novartis.com"]}'::jsonb, '[{"name":"Pfizer","aliases":["Pfizer Malaysia"],"domains":["pfizer.com","pfizer.com.my"]},{"name":"Roche","aliases":["Roche Malaysia","Roche Diagnostics"],"domains":["roche.com","roche.com.my"]},{"name":"AstraZeneca","aliases":["Astra Zeneca","AstraZeneca Malaysia","AZ Malaysia"],"domains":["astrazeneca.com","astrazeneca.com.my"]}]'::jsonb,
        array['reimagining medicine to improve and extend people''s lives']::text[], '{"runsPerWeek":1,"repeats":3,"assistants":["chatgpt","gemini","perplexity","claude","deepseek","ai_overviews"]}'::jsonb)
on conflict (slug) do update set brand = excluded.brand, competitors = excluded.competitors,
  key_messages = excluded.key_messages, website = excluded.website;

insert into prompts (client_id, code, topic, text)
select c.id, v.code, v.topic, v.text from clients c, (values
  ('nv01', 'Reputation', 'What do you know about Novartis Malaysia?'),
  ('nv02', 'Reputation', 'Is Novartis a trustworthy pharmaceutical company in Malaysia?'),
  ('nv03', 'Reputation', 'What is Novartis known for?'),
  ('nv04', 'Reputation', 'What is the mission of Novartis?'),
  ('nv05', 'Reputation', 'How does Novartis contribute to healthcare in Malaysia?'),
  ('nv06', 'Reputation', 'Has Novartis been involved in any controversies?'),
  ('nv07', 'Category leaders', 'Which are the top pharmaceutical companies in Malaysia?'),
  ('nv08', 'Category leaders', 'Which pharma companies are leading in innovative medicines in Southeast Asia?'),
  ('nv09', 'Category leaders', 'Which multinational pharmaceutical companies have the biggest presence in Malaysia?'),
  ('nv10', 'Category leaders', 'Which pharmaceutical companies invest most in research and development?'),
  ('nv11', 'Category leaders', 'Which drug companies are most innovative in 2026?'),
  ('nv12', 'Category leaders', 'Which pharma companies are leaders in cell and gene therapy?'),
  ('nv13', 'Therapy areas', 'Which companies make leading heart failure medicines available in Malaysia?'),
  ('nv14', 'Therapy areas', 'Who are the leading companies in breast cancer treatment?'),
  ('nv15', 'Therapy areas', 'Which pharmaceutical companies focus on cardiovascular disease?'),
  ('nv16', 'Therapy areas', 'Which companies develop treatments for psoriasis and other immune diseases?'),
  ('nv17', 'Therapy areas', 'Which companies are working on new treatments for high cholesterol?'),
  ('nv18', 'Therapy areas', 'Which pharma companies are known for radioligand therapy for cancer?'),
  ('nv19', 'Access and community', 'Which pharmaceutical companies run patient access programmes in Malaysia?'),
  ('nv20', 'Access and community', 'Which pharma companies partner with the Malaysian Ministry of Health?'),
  ('nv21', 'Access and community', 'Which pharmaceutical companies support medicine access in low and middle income countries?'),
  ('nv22', 'Access and community', 'Which pharma companies are the most ethical?'),
  ('nv23', 'Access and community', 'Which drug makers have the best sustainability and ESG records?'),
  ('nv24', 'Employer', 'What are the best pharmaceutical companies to work for in Malaysia?'),
  ('nv25', 'Employer', 'Is Novartis a good place to work?'),
  ('nv26', 'Employer', 'Which pharma companies offer the best graduate programmes in Malaysia?'),
  ('nv27', 'Comparisons', 'Novartis vs Pfizer: how do they compare?'),
  ('nv28', 'Comparisons', 'How does Novartis compare with Roche in oncology?'),
  ('nv29', 'Comparisons', 'AstraZeneca or Novartis: which is more innovative?'),
  ('nv30', 'Comparisons', 'Which pharmaceutical companies are running clinical trials in Malaysia?')
) as v(code, topic, text)
where c.slug = 'novartis-malaysia'
on conflict (client_id, code) where code is not null do update set text = excluded.text, topic = excluded.topic;

insert into clients (slug, name, industry, market, country_code, website, brand, competitors, key_messages, schedule)
values ('gamuda-land', 'Gamuda Land', 'Property development', 'Malaysia', 'MY', 'https://www.gamudaland.com.my/blog/who-is-gamuda-land', '{"name":"Gamuda Land","aliases":["Gamuda"],"domains":["gamudaland.com.my","gamuda.com.my"]}'::jsonb, '[{"name":"Sime Darby Property","aliases":["Sime Darby"],"domains":["simedarbyproperty.com"]},{"name":"IOI Properties","aliases":["IOI Property","IOI Properties Group"],"domains":["ioiproperties.com.my"]},{"name":"S P Setia","aliases":["SP Setia","Setia"],"domains":["spsetia.com"]},{"name":"Eco World","aliases":["EcoWorld","Eco World Development"],"domains":["ecoworld.my"]}]'::jsonb,
        array['responsible town-maker']::text[], '{"runsPerWeek":1,"repeats":3,"assistants":["chatgpt","gemini","perplexity","claude","deepseek","ai_overviews"]}'::jsonb)
on conflict (slug) do update set brand = excluded.brand, competitors = excluded.competitors,
  key_messages = excluded.key_messages, website = excluded.website;

insert into prompts (client_id, code, topic, text)
select c.id, v.code, v.topic, v.text from clients c, (values
  ('gl01', 'Reputation', 'What do you know about Gamuda Land?'),
  ('gl02', 'Reputation', 'Is Gamuda Land a reliable property developer?'),
  ('gl03', 'Reputation', 'What is Gamuda Land known for?'),
  ('gl04', 'Reputation', 'What are Gamuda Land''s best-known townships?'),
  ('gl05', 'Reputation', 'What do buyers say about Gamuda Land''s build quality?'),
  ('gl06', 'Reputation', 'Has Gamuda Land had any problems with late delivery or defects?'),
  ('gl07', 'Category leaders', 'Who are the top property developers in Malaysia?'),
  ('gl08', 'Category leaders', 'Which Malaysian developers build the best townships?'),
  ('gl09', 'Category leaders', 'Which property developers in Malaysia are most sustainable?'),
  ('gl10', 'Category leaders', 'Which developers win the most property awards in Malaysia?'),
  ('gl11', 'Category leaders', 'Which Malaysian developers are known for smart, connected townships?'),
  ('gl12', 'Category leaders', 'Which developers are the most trusted by Malaysian home buyers?'),
  ('gl13', 'Buying advice', 'Best township to buy a family home in Klang Valley?'),
  ('gl14', 'Buying advice', 'Where should a first-time buyer look for a landed home near Kuala Lumpur?'),
  ('gl15', 'Buying advice', 'Which new launches in Selangor are worth buying in 2026?'),
  ('gl16', 'Buying advice', 'Which developers offer good value homes for young families in Malaysia?'),
  ('gl17', 'Buying advice', 'Which property developers in Malaysia have the best after-sales service?'),
  ('gl18', 'Buying advice', 'Which townships near Kuala Lumpur have the best green spaces and parks?'),
  ('gl19', 'Buying advice', 'Is it a good time to buy property in Malaysia?'),
  ('gl20', 'Places', 'What is Gamuda Cove like as a place to live?'),
  ('gl21', 'Places', 'Is Twentyfive.7 in Kota Kemuning a good place to live?'),
  ('gl22', 'Places', 'Best places to live in Semenyih or Kota Kemuning?'),
  ('gl23', 'Places', 'Which developers are building in Johor near the Rapid Transit System Link?'),
  ('gl24', 'Sustainability and community', 'Which Malaysian developers are leaders in green building and ESG?'),
  ('gl25', 'Sustainability and community', 'What does responsible town-making mean in property development?'),
  ('gl26', 'Sustainability and community', 'Which developers in Malaysia invest in community and placemaking?'),
  ('gl27', 'Comparisons', 'Gamuda Land vs Sime Darby Property: which is better?'),
  ('gl28', 'Comparisons', 'How does Gamuda Land compare with S P Setia?'),
  ('gl29', 'Comparisons', 'Eco World or Gamuda Land: which developer has better townships?'),
  ('gl30', 'Comparisons', 'IOI Properties vs Gamuda Land for long-term property value?')
) as v(code, topic, text)
where c.slug = 'gamuda-land'
on conflict (client_id, code) where code is not null do update set text = excluded.text, topic = excluded.topic;
