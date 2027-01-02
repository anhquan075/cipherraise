import { EyeOff, Send } from "lucide-react";
import { FactStrip } from "../components/FactStrip";
import { MemberCode } from "../components/MemberCode";
import { usePageMeta } from "../lib/use-page-meta";

export function Member() {
  usePageMeta("Member code", "Make the code that a creator puts on the private list of a raise. The secret behind it stays in your browser.");
  return (
    <div className="section-pad-tight">
      <div className="container stack-lg member-page">
        <header className="stack-sm">
          <h1>Member code</h1>
          <p className="lead">Some raises take only the people on a private list.</p>
          <FactStrip label="How the code is used" items={[
            [Send, "Send the code to the creator before the raise starts"],
            [EyeOff, "Later you prove you are listed, not who you are"],
          ]} />
        </header>
        <section className="wb-section" aria-label="Your member code"><MemberCode /></section>
      </div>
    </div>
  );
}
