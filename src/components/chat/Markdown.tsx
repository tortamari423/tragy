import type { ReactNode } from 'react';

/** Minimal inline formatter: **bold**, `code`, and _em_. */
function inline(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)/g).filter(Boolean);
  return parts.map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={key} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>);

    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={key}
          className="rounded border border-[var(--border-subtle)] bg-overlay px-1 py-[1px] font-mono text-2xs">
          
          {part.slice(1, -1)}
        </code>);

    }
    if (part.startsWith('_') && part.endsWith('_')) {
      return (
        <em key={key} className="italic">
          {part.slice(1, -1)}
        </em>);

    }
    return <span key={key}>{part}</span>;
  });
}

export function Markdown({ content }: {content: string;}) {
  const blocks = content.split('\n\n');
  return (
    <div className="space-y-2.5 text-base leading-6">
      {blocks.map((block, blockIndex) => {
        const lines = block.split('\n');
        const isList = lines.every((l) => /^\s*[-•]\s+/.test(l));
        const isOrdered = lines.every((l) => /^\s*\d+\.\s+/.test(l));

        if (isList) {
          return (
            <ul key={blockIndex} className="space-y-1">
              {lines.map((line, i) =>
              <li key={i} className="flex gap-2">
                  <span className="mt-[9px] size-1 shrink-0 rounded-full bg-tertiary" aria-hidden />
                  <span>{inline(line.replace(/^\s*[-•]\s+/, ''), `${blockIndex}-${i}`)}</span>
                </li>
              )}
            </ul>);

        }

        if (isOrdered) {
          return (
            <ol key={blockIndex} className="space-y-1">
              {lines.map((line, i) =>
              <li key={i} className="flex gap-2">
                  <span className="num mt-[1px] w-3.5 shrink-0 text-xs text-tertiary">{i + 1}.</span>
                  <span>{inline(line.replace(/^\s*\d+\.\s+/, ''), `${blockIndex}-${i}`)}</span>
                </li>
              )}
            </ol>);

        }

        return (
          <p key={blockIndex} className="whitespace-pre-wrap">
            {lines.map((line, i) =>
            <span key={i}>
                {inline(line, `${blockIndex}-${i}`)}
                {i < lines.length - 1 && <br />}
              </span>
            )}
          </p>);

      })}
    </div>);

}