import { useState } from "react";
import { Link } from "react-router";
import { Button } from "@jobpilot/ui";
import { Sparkles } from "lucide-react";
import { Header } from "../shared/ui";
const examples = [
  [
    "Where am I a strong match?",
    "Orbit lists seven skills backed by your resume. SQL is the one requirement without evidence.",
    "match",
  ],
  [
    "What should I highlight?",
    "Your library of 48 components shows the scale of your design systems work. Explain how you incorporated accessibility guidelines.",
    "analysis",
  ],
  [
    "What can I practice?",
    "Try walking through your onboarding research. What did you learn from those 12 customers?",
    "interview",
  ],
] as const;
export default function Copilot() {
  const [i, set] = useState(0);
  const [question, answer, path] = examples[i]!;
  return (
    <>
      <Header
        title="AI Copilot"
        subtitle="Scripted examples using the demo resume and Orbit role. No live AI."
      />
      <section className="panel stack chat">
        <div className="bubble">{question}</div>
        <div aria-live="polite" className="stack">
          <h2 className="row">
            <Sparkles />
            Example response
          </h2>
          <p>{answer}</p>
          <Link className="textlink" to={"/demo/" + path}>
            Review source
          </Link>
        </div>
        <div className="stack rule">
          <h3>Try another question</h3>
          {examples.map(
            ([q], n) =>
              n !== i && (
                <Button key={q} onClick={() => set(n)}>
                  {q}
                </Button>
              ),
          )}
        </div>
      </section>
    </>
  );
}
