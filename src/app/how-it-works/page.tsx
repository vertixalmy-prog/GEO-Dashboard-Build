export default function HowItWorks() {
  return (
    <article className="card max-w-3xl space-y-4 leading-relaxed">
      <h1 className="text-2xl font-semibold">How it works</h1>
      <p>
        People now ask AI assistants like ChatGPT and Gemini which company to trust or buy from. This tool asks those assistants the
        same questions a member of the public would, and records what they say about our clients and their competitors.
      </p>
      <h2 className="text-lg font-semibold">What we measure</h2>
      <ul className="list-disc pl-6 space-y-1">
        <li><strong>Share of model:</strong> of all the times AI named one of the tracked brands, the share that went to each brand.</li>
        <li><strong>Mentioned in:</strong> the share of answers that name the client at all.</li>
        <li><strong>Position:</strong> whether the client is named first, second, third and so on.</li>
        <li><strong>Tone:</strong> whether the answer describes the brand positively, neutrally or negatively.</li>
        <li><strong>Key messages:</strong> whether the answer repeats the client&apos;s own key message.</li>
        <li><strong>Sources:</strong> the websites the assistant cites. These are the places to earn coverage.</li>
      </ul>
      <h2 className="text-lg font-semibold">Why we ask each question more than once</h2>
      <p>
        AI answers change every time. We ask each question 3 times per assistant and show the range, so a report never rests on one
        lucky (or unlucky) answer.
      </p>
      <h2 className="text-lg font-semibold">How we collect answers</h2>
      <p>
        Only through each company&apos;s official API, within their terms. We never use bots to drive the chat websites. Google AI
        Overviews has no API, so we use SerpApi, a licensed service that returns Google results. Each client page lists the method
        for every assistant.
      </p>
      <h2 className="text-lg font-semibold">What we never put in questions</h2>
      <p>No confidential client plans and no unpublished messages. Questions use public information only.</p>
    </article>
  );
}
