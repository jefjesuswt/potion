// Texto del agente con markdown (MarkdownText de Compose): bloques de código con
// cabecera «code»/lenguaje y «Copy», código en línea, negrita y listas. Los
// enlaces `card:` salen como chip (chat.md estado 5), también dentro de código
// en línea; en bloque cercado, literales.
import { useState, type ReactElement, type ReactNode } from "react";
import { Icon } from "../kit/Icon.tsx";
import { RichText } from "./CardChips.tsx";
import { scanCardLinks, type CardRef } from "./chatModel.ts";
import { parseBlocks, type Inline } from "./markdown.ts";

function CodeBlock({ lang, text }: { lang: string; text: string }): ReactElement {
  const [copied, setCopied] = useState(false);
  return (
    <div className="md-code" data-testid="code_block">
      <div className="md-code__head">
        <span>{lang || "code"}</span>
        <button
          type="button"
          className="md-code__copy"
          data-testid="code_copy"
          onClick={() => {
            void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => undefined);
            window.setTimeout(() => setCopied(false), 1500);
          }}
        >
          <Icon name={copied ? "check" : "copy"} size={15} />
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="md-code__body">
        <code>{text}</code>
      </pre>
    </div>
  );
}

function inlines(list: Inline[], cards: CardRef[]): ReactNode[] {
  return list.map((n, i) => {
    switch (n.kind) {
      case "text":
        return <RichText key={i} text={n.text} cards={cards} />;
      case "bold":
        return <strong key={i}>{inlines(n.children, cards)}</strong>;
      case "em":
        return <em key={i}>{inlines(n.children, cards)}</em>;
      case "link":
        return (
          <a key={i} className="md-link" href={n.href} target="_blank" rel="noreferrer noopener">
            {inlines(n.children, cards)}
          </a>
        );
      case "code": {
        const parts = scanCardLinks(n.text, cards);
        if (parts.length === 1 && parts[0]!.kind === "card") return <RichText key={i} text={n.text} cards={cards} />;
        return (
          <code key={i} className="md-inline-code">
            {n.text}
          </code>
        );
      }
    }
  });
}

export function Markdown({ text, cards }: { text: string; cards: CardRef[] }): ReactElement {
  return (
    <div className="md">
      {parseBlocks(text).map((b, i) => {
        switch (b.kind) {
          case "code":
            return <CodeBlock key={i} lang={b.lang} text={b.text} />;
          case "heading":
            return (
              <p key={i} className={`md-h md-h${Math.min(b.level, 3)}`}>
                {inlines(b.inline, cards)}
              </p>
            );
          case "list": {
            const L = b.ordered ? "ol" : "ul";
            return (
              <L key={i} className="md-list">
                {b.items.map((it, n) => (
                  <li key={n}>{inlines(it, cards)}</li>
                ))}
              </L>
            );
          }
          case "quote":
            return (
              <blockquote key={i} className="md-quote">
                {inlines(b.inline, cards)}
              </blockquote>
            );
          default:
            return <p key={i}>{inlines(b.inline, cards)}</p>;
        }
      })}
    </div>
  );
}
