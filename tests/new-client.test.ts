import { describe, expect, it } from "vitest";
import { normaliseUrl, parseQuestions, slugify, starterQuestions, validateNewClient, type NewClientForm } from "@/lib/clients/newClient";

const good = (): NewClientForm => ({
  name: "  Gamuda   Land ",
  industry: "property",
  website: "www.gamudaland.com.my/blog",
  market: "Malaysia",
  aliases: "Gamuda, Gamuda Land, ",
  competitors: [
    { name: "Sime Darby Property", website: "simedarbyproperty.com" },
    { name: "IOI Properties", website: "" },
    { name: "SP Setia", website: "https://www.spsetia.com" },
    { name: "", website: "" },
  ],
  keyMessages: "responsible town-maker\n\n",
  questions: "",
});

describe("new client form", () => {
  it("makes web addresses and slugs", () => {
    expect(slugify("Gamuda Land")).toBe("gamuda-land");
    expect(slugify("Café & Co.")).toBe("cafe-co");
    expect(slugify("New")).toBe("new-client");
    expect(slugify("!")).toBe("client-new");
    expect(normaliseUrl("gamudaland.com.my")).toBe("https://gamudaland.com.my/");
    expect(normaliseUrl("http://x.com/a")).toBe("https://x.com/a");
    expect(normaliseUrl("not a site")).toBeNull();
    expect(normaliseUrl("localhost")).toBeNull();
  });

  it("reads questions with topic lines, bullets and duplicates", () => {
    const q = parseQuestions("Reputation:\n- What is Gamuda Land?\n1. What is Gamuda Land?\n\nLeaders:\nWho builds the best towns?\nGamuda vs IOI: how do they compare?");
    expect(q).toEqual([
      { topic: "Reputation", text: "What is Gamuda Land?" },
      { topic: "Leaders", text: "Who builds the best towns?" },
      { topic: "Leaders", text: "Gamuda vs IOI: how do they compare?" },
    ]);
  });

  it("explains every missing field", () => {
    const { errors, client } = validateNewClient({ ...good(), name: "", website: "nope", competitors: [], questions: "a?" });
    expect(client).toBeNull();
    expect(Object.keys(errors).sort()).toEqual(["competitors", "name", "questions", "website"]);
  });

  it("rejects the client as its own competitor and duplicates", () => {
    const f = good();
    f.competitors = [{ name: "Gamuda Land", website: "" }, { name: "SP Setia", website: "" }, { name: "sp setia", website: "" }];
    const { errors } = validateNewClient({ ...f, questions: starterQuestions(f) });
    expect(errors.competitor0).toMatch(/client itself/);
    expect(errors.competitor2).toMatch(/already listed/);
    expect(errors.competitors).toBeDefined();
  });

  it("accepts a good form with starter questions", () => {
    const f = good();
    f.questions = starterQuestions(f);
    const { errors, client } = validateNewClient(f);
    expect(errors).toEqual({});
    expect(client!.name).toBe("Gamuda Land");
    expect(client!.slug).toBe("gamuda-land");
    expect(client!.brand).toEqual({ name: "Gamuda Land", aliases: ["Gamuda"], domains: ["gamudaland.com.my"] });
    expect(client!.competitors.map((c) => c.domains)).toEqual([["simedarbyproperty.com"], [], ["spsetia.com"]]);
    expect(client!.keyMessages).toEqual(["responsible town-maker"]);
    expect(client!.questions.length).toBe(19);
    expect(client!.questions.every((q) => q.topic !== "General")).toBe(true);
    expect(client!.questions.some((q) => q.text === "Gamuda Land vs SP Setia: how do they compare?")).toBe(true);
  });
});
