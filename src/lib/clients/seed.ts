import type { ClientConfig } from "../types";

// Pilot clients. Everything here comes from public websites only.
// Do not add confidential plans or unpublished messages to prompts.

const DEFAULT_SCHEDULE = {
  runsPerWeek: 1,
  repeats: 3,
  assistants: ["chatgpt", "gemini", "perplexity", "claude", "deepseek", "ai_overviews"] as const,
};

export const novartis: ClientConfig = {
  id: "c_novartis_my",
  slug: "novartis-malaysia",
  name: "Novartis Malaysia",
  industry: "Pharmaceuticals",
  market: "Malaysia",
  website: "https://www.novartis.com/my-en/about/novartis-malaysia",
  brand: { name: "Novartis", aliases: ["Novartis Malaysia", "Novartis Corporation (Malaysia)"], domains: ["novartis.com"] },
  competitors: [
    { name: "Pfizer", aliases: ["Pfizer Malaysia"], domains: ["pfizer.com", "pfizer.com.my"] },
    { name: "Roche", aliases: ["Roche Malaysia", "Roche Diagnostics"], domains: ["roche.com", "roche.com.my"] },
    { name: "AstraZeneca", aliases: ["Astra Zeneca", "AstraZeneca Malaysia", "AZ Malaysia"], domains: ["astrazeneca.com", "astrazeneca.com.my"] },
  ],
  keyMessages: ["reimagining medicine to improve and extend people's lives"],
  schedule: { ...DEFAULT_SCHEDULE, assistants: [...DEFAULT_SCHEDULE.assistants] },
  prompts: [
    // Brand reputation
    { id: "nv01", topic: "Reputation", text: "What do you know about Novartis Malaysia?" },
    { id: "nv02", topic: "Reputation", text: "Is Novartis a trustworthy pharmaceutical company in Malaysia?" },
    { id: "nv03", topic: "Reputation", text: "What is Novartis known for?" },
    { id: "nv04", topic: "Reputation", text: "What is the mission of Novartis?" },
    { id: "nv05", topic: "Reputation", text: "How does Novartis contribute to healthcare in Malaysia?" },
    { id: "nv06", topic: "Reputation", text: "Has Novartis been involved in any controversies?" },
    // Category leadership
    { id: "nv07", topic: "Category leaders", text: "Which are the top pharmaceutical companies in Malaysia?" },
    { id: "nv08", topic: "Category leaders", text: "Which pharma companies are leading in innovative medicines in Southeast Asia?" },
    { id: "nv09", topic: "Category leaders", text: "Which multinational pharmaceutical companies have the biggest presence in Malaysia?" },
    { id: "nv10", topic: "Category leaders", text: "Which pharmaceutical companies invest most in research and development?" },
    { id: "nv11", topic: "Category leaders", text: "Which drug companies are most innovative in 2026?" },
    { id: "nv12", topic: "Category leaders", text: "Which pharma companies are leaders in cell and gene therapy?" },
    // Therapy areas
    { id: "nv13", topic: "Therapy areas", text: "Which companies make leading heart failure medicines available in Malaysia?" },
    { id: "nv14", topic: "Therapy areas", text: "Who are the leading companies in breast cancer treatment?" },
    { id: "nv15", topic: "Therapy areas", text: "Which pharmaceutical companies focus on cardiovascular disease?" },
    { id: "nv16", topic: "Therapy areas", text: "Which companies develop treatments for psoriasis and other immune diseases?" },
    { id: "nv17", topic: "Therapy areas", text: "Which companies are working on new treatments for high cholesterol?" },
    { id: "nv18", topic: "Therapy areas", text: "Which pharma companies are known for radioligand therapy for cancer?" },
    // Access and community
    { id: "nv19", topic: "Access and community", text: "Which pharmaceutical companies run patient access programmes in Malaysia?" },
    { id: "nv20", topic: "Access and community", text: "Which pharma companies partner with the Malaysian Ministry of Health?" },
    { id: "nv21", topic: "Access and community", text: "Which pharmaceutical companies support medicine access in low and middle income countries?" },
    { id: "nv22", topic: "Access and community", text: "Which pharma companies are the most ethical?" },
    { id: "nv23", topic: "Access and community", text: "Which drug makers have the best sustainability and ESG records?" },
    // Employer brand
    { id: "nv24", topic: "Employer", text: "What are the best pharmaceutical companies to work for in Malaysia?" },
    { id: "nv25", topic: "Employer", text: "Is Novartis a good place to work?" },
    { id: "nv26", topic: "Employer", text: "Which pharma companies offer the best graduate programmes in Malaysia?" },
    // Head to head
    { id: "nv27", topic: "Comparisons", text: "Novartis vs Pfizer: how do they compare?" },
    { id: "nv28", topic: "Comparisons", text: "How does Novartis compare with Roche in oncology?" },
    { id: "nv29", topic: "Comparisons", text: "AstraZeneca or Novartis: which is more innovative?" },
    { id: "nv30", topic: "Comparisons", text: "Which pharmaceutical companies are running clinical trials in Malaysia?" },
  ],
};

export const gamudaLand: ClientConfig = {
  id: "c_gamuda_land",
  slug: "gamuda-land",
  name: "Gamuda Land",
  industry: "Property development",
  market: "Malaysia",
  website: "https://www.gamudaland.com.my/blog/who-is-gamuda-land",
  brand: { name: "Gamuda Land", aliases: ["Gamuda"], domains: ["gamudaland.com.my", "gamuda.com.my"] },
  competitors: [
    { name: "Sime Darby Property", aliases: ["Sime Darby"], domains: ["simedarbyproperty.com"] },
    { name: "IOI Properties", aliases: ["IOI Property", "IOI Properties Group"], domains: ["ioiproperties.com.my"] },
    { name: "S P Setia", aliases: ["SP Setia", "Setia"], domains: ["spsetia.com"] },
    { name: "Eco World", aliases: ["EcoWorld", "Eco World Development"], domains: ["ecoworld.my"] },
  ],
  keyMessages: ["responsible town-maker"],
  schedule: { ...DEFAULT_SCHEDULE, assistants: [...DEFAULT_SCHEDULE.assistants] },
  prompts: [
    // Brand reputation
    { id: "gl01", topic: "Reputation", text: "What do you know about Gamuda Land?" },
    { id: "gl02", topic: "Reputation", text: "Is Gamuda Land a reliable property developer?" },
    { id: "gl03", topic: "Reputation", text: "What is Gamuda Land known for?" },
    { id: "gl04", topic: "Reputation", text: "What are Gamuda Land's best-known townships?" },
    { id: "gl05", topic: "Reputation", text: "What do buyers say about Gamuda Land's build quality?" },
    { id: "gl06", topic: "Reputation", text: "Has Gamuda Land had any problems with late delivery or defects?" },
    // Category leadership
    { id: "gl07", topic: "Category leaders", text: "Who are the top property developers in Malaysia?" },
    { id: "gl08", topic: "Category leaders", text: "Which Malaysian developers build the best townships?" },
    { id: "gl09", topic: "Category leaders", text: "Which property developers in Malaysia are most sustainable?" },
    { id: "gl10", topic: "Category leaders", text: "Which developers win the most property awards in Malaysia?" },
    { id: "gl11", topic: "Category leaders", text: "Which Malaysian developers are known for smart, connected townships?" },
    { id: "gl12", topic: "Category leaders", text: "Which developers are the most trusted by Malaysian home buyers?" },
    // Buying advice
    { id: "gl13", topic: "Buying advice", text: "Best township to buy a family home in Klang Valley?" },
    { id: "gl14", topic: "Buying advice", text: "Where should a first-time buyer look for a landed home near Kuala Lumpur?" },
    { id: "gl15", topic: "Buying advice", text: "Which new launches in Selangor are worth buying in 2026?" },
    { id: "gl16", topic: "Buying advice", text: "Which developers offer good value homes for young families in Malaysia?" },
    { id: "gl17", topic: "Buying advice", text: "Which property developers in Malaysia have the best after-sales service?" },
    { id: "gl18", topic: "Buying advice", text: "Which townships near Kuala Lumpur have the best green spaces and parks?" },
    { id: "gl19", topic: "Buying advice", text: "Is it a good time to buy property in Malaysia?" },
    // Places
    { id: "gl20", topic: "Places", text: "What is Gamuda Cove like as a place to live?" },
    { id: "gl21", topic: "Places", text: "Is Twentyfive.7 in Kota Kemuning a good place to live?" },
    { id: "gl22", topic: "Places", text: "Best places to live in Semenyih or Kota Kemuning?" },
    { id: "gl23", topic: "Places", text: "Which developers are building in Johor near the Rapid Transit System Link?" },
    // Sustainability and community
    { id: "gl24", topic: "Sustainability and community", text: "Which Malaysian developers are leaders in green building and ESG?" },
    { id: "gl25", topic: "Sustainability and community", text: "What does responsible town-making mean in property development?" },
    { id: "gl26", topic: "Sustainability and community", text: "Which developers in Malaysia invest in community and placemaking?" },
    // Head to head
    { id: "gl27", topic: "Comparisons", text: "Gamuda Land vs Sime Darby Property: which is better?" },
    { id: "gl28", topic: "Comparisons", text: "How does Gamuda Land compare with S P Setia?" },
    { id: "gl29", topic: "Comparisons", text: "Eco World or Gamuda Land: which developer has better townships?" },
    { id: "gl30", topic: "Comparisons", text: "IOI Properties vs Gamuda Land for long-term property value?" },
  ],
};

export const PILOT_CLIENTS: ClientConfig[] = [novartis, gamudaLand];
