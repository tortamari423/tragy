import { useMemo, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

const KEYWORDS =
/\b(import|from|export|default|const|let|var|function|return|if|else|for|while|type|interface|extends|implements|new|await|async|class|enum|as|of|in|typeof|instanceof|null|undefined|true|false|this|void|never|readonly)\b/g;

/** Lightweight, dependency-free highlighter for TS/TSX/JSON/MD. */
function highlightLine(line: string, language: string): ReactNode {
  if (language === 'md') {
    if (line.startsWith('#')) return <span className="text-primary">{line}</span>;
    if (line.startsWith('- ')) return <span className="text-muted-foreground">{line}</span>;
    return <span>{line}</span>;
  }

  const nodes: ReactNode[] = [];
  let rest = line;
  let key = 0;

  const commentIndex = rest.indexOf('//');
  let comment: string | null = null;
  if (commentIndex >= 0 && !rest.slice(0, commentIndex).includes('"')) {
    comment = rest.slice(commentIndex);
    rest = rest.slice(0, commentIndex);
  }

  const pattern = /(["'`][^"'`]*["'`])|(\{|\}|\(|\)|\[|\])|(\b\d+(?:\.\d+)?\b)|(<\/?[A-Za-z][\w.]*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushPlain = (text: string) => {
    if (!text) return;
    const parts = text.split(KEYWORDS);
    parts.forEach((part) => {
      key += 1;
      if (part && part.match(KEYWORDS)) {
        nodes.push(
          <span key={key} className="text-chart-5">
            {part}
          </span>
        );
      } else {
        nodes.push(<span key={key}>{part}</span>);
      }
    });
  };

  while ((match = pattern.exec(rest)) !== null) {
    pushPlain(rest.slice(lastIndex, match.index));
    key += 1;
    const value = match[0];
    if (match[1]) {
      nodes.push(
        <span key={key} className="text-chart-4">
          {value}
        </span>
      );
    } else if (match[4]) {
      nodes.push(
        <span key={key} className="text-chart-2">
          {value}
        </span>
      );
    } else if (match[3]) {
      nodes.push(
        <span key={key} className="text-chart-3">
          {value}
        </span>
      );
    } else {
      nodes.push(
        <span key={key} className="text-tertiary">
          {value}
        </span>
      );
    }
    lastIndex = match.index + value.length;
  }
  pushPlain(rest.slice(lastIndex));

  if (comment) {
    key += 1;
    nodes.push(
      <span key={key} className="text-tertiary">
        {comment}
      </span>
    );
  }

  return nodes;
}

export function CodeBlock({ code, language }: {code: string;language: string;}) {
  const lines = code.replace(/\n$/, '').split('\n');
  return (
    <pre className="scrollbar-slim overflow-auto p-0 font-mono text-2xs leading-[18px]">
      <code>
        {lines.map((line, index) =>
        <span key={index} className="flex">
            <span className="num sticky left-0 w-10 shrink-0 select-none bg-base pr-3 text-right text-tertiary">
              {index + 1}
            </span>
            <span className="whitespace-pre pr-4">{highlightLine(line, language)}</span>
          </span>
        )}
      </code>
    </pre>);

}

type DiffRow = {kind: 'same' | 'add' | 'remove';text: string;oldLine?: number;newLine?: number;};

function diffLines(before: string, after: string): DiffRow[] {
  const a = before.replace(/\n$/, '').split('\n');
  const b = after.replace(/\n$/, '').split('\n');
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));

  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      rows.push({ kind: 'same', text: a[i], oldLine: i + 1, newLine: j + 1 });
      i += 1;
      j += 1;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      rows.push({ kind: 'remove', text: a[i], oldLine: i + 1 });
      i += 1;
    } else {
      rows.push({ kind: 'add', text: b[j], newLine: j + 1 });
      j += 1;
    }
  }
  while (i < a.length) {
    rows.push({ kind: 'remove', text: a[i], oldLine: i + 1 });
    i += 1;
  }
  while (j < b.length) {
    rows.push({ kind: 'add', text: b[j], newLine: j + 1 });
    j += 1;
  }
  return rows;
}

export function DiffBlock({
  before,
  after,
  language




}: {before: string;after: string;language: string;}) {
  const rows = useMemo(() => diffLines(before, after), [before, after]);
  const added = rows.filter((r) => r.kind === 'add').length;
  const removed = rows.filter((r) => r.kind === 'remove').length;

  return (
    <div>
      <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-3 py-1.5 text-2xs">
        <span className="num text-success">+{added}</span>
        <span className="num text-danger">−{removed}</span>
        <span className="text-tertiary">line diff against the version in project memory</span>
      </div>
      <pre className="scrollbar-slim overflow-auto font-mono text-2xs leading-[18px]">
        <code>
          {rows.map((row, index) =>
          <span
            key={index}
            className={cn(
              'flex',
              row.kind === 'add' && 'bg-success/10',
              row.kind === 'remove' && 'bg-danger/10'
            )}>
            
              <span className="num w-8 shrink-0 select-none pr-2 text-right text-tertiary">
                {row.oldLine ?? ''}
              </span>
              <span className="num w-8 shrink-0 select-none pr-2 text-right text-tertiary">
                {row.newLine ?? ''}
              </span>
              <span
              className={cn(
                'w-3.5 shrink-0 select-none',
                row.kind === 'add' ? 'text-success' : row.kind === 'remove' ? 'text-danger' : 'text-transparent'
              )}>
              
                {row.kind === 'add' ? '+' : row.kind === 'remove' ? '−' : ' '}
              </span>
              <span className="whitespace-pre pr-4">{highlightLine(row.text, language)}</span>
            </span>
          )}
        </code>
      </pre>
    </div>);

}