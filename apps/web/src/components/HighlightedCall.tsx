import { hasCall, tokenizeCall } from "../lib/highlight-call";

/**
 * One on-chain call set as code: function names in the accent colour and heavier, contracts in the ink colour,
 * arguments, numbers and the arrow each in their own tone (see the .syn rules in compare.css). A line that is only a
 * sentence, such as "no integration", is set as plain text so it is not mistaken for something that can be called.
 */
export function HighlightedCall({ source }: { source: string }) {
  const tokens = tokenizeCall(source);
  if (!hasCall(tokens)) {
    return <p className="cmp__code cmp__code--none">{source}</p>;
  }
  return (
    <pre className="cmp__code">
      <code>
        {tokens.map((token, index) =>
          token.kind === "space" ? (
            token.text
          ) : (
            <span key={index} className={`syn syn--${token.kind}`}>
              {token.text}
            </span>
          ),
        )}
      </code>
    </pre>
  );
}
