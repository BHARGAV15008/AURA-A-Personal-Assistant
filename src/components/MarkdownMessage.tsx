'use client';

import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * Normalise typographic characters some models emit so dates, ranges and
 * punctuation stay consistent (e.g. "2026‑12‑20" -> "2026-12-20").
 */
function normaliseText(text: string): string {
  return text
    .replace(/[\u2010\u2011]/g, '-') // hyphen / non-breaking hyphen
    .replace(/[\u200B-\u200D\uFEFF]/g, '') // zero-width characters
    .replace(/\r\n?/g, '\n')
    .replace(/^([ \t]*)[•●▪◦]\s+/gm, '$1- ') // unicode bullets -> markdown list
    .trimEnd();
}

const components: Components = {
  p: ({ children }) => <p className="my-1.5 leading-relaxed first:mt-0 last:mb-0">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-white">{children}</strong>,
  em: ({ children }) => <em className="italic text-slate-300">{children}</em>,
  del: ({ children }) => <del className="text-slate-400 line-through">{children}</del>,
  h1: ({ children }) => <h1 className="mb-2 mt-3 text-base font-semibold text-white first:mt-0">{children}</h1>,
  h2: ({ children }) => <h2 className="mb-1.5 mt-3 text-[15px] font-semibold text-white first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="mb-1.5 mt-2.5 text-sm font-semibold text-white first:mt-0">{children}</h3>,
  h4: ({ children }) => <h4 className="mb-1 mt-2 text-sm font-medium text-slate-100 first:mt-0">{children}</h4>,
  ul: ({ children }) => (
    <ul className="my-1.5 list-disc space-y-1 pl-5 marker:text-indigo-400 first:mt-0 last:mb-0">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="my-1.5 list-decimal space-y-1 pl-5 marker:text-indigo-400 first:mt-0 last:mb-0">{children}</ol>
  ),
  li: ({ children }) => <li className="leading-relaxed [&>p]:my-0 [&>ul]:my-1 [&>ol]:my-1">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="my-2 border-l-2 border-indigo-500/60 pl-3 text-slate-300">{children}</blockquote>
  ),
  hr: () => <hr className="my-3 border-slate-700/70" />,
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-cyan-300 underline decoration-cyan-500/40 underline-offset-2 hover:text-cyan-200"
    >
      {children}
    </a>
  ),
  code: ({ className, children }) => {
    const isBlock = /language-/.test(className || '');
    if (isBlock) {
      return <code className={`${className || ''} font-mono text-[11.5px] leading-relaxed text-slate-200`}>{children}</code>;
    }
    return (
      <code className="rounded-md bg-slate-800/90 px-1.5 py-0.5 font-mono text-[12px] text-indigo-200">
        {children}
      </code>
    );
  },
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/90 p-3 text-slate-200">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto rounded-xl border border-slate-800">
      <table className="w-full border-collapse text-left text-xs">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-slate-800/70 text-slate-200">{children}</thead>,
  tbody: ({ children }) => <tbody className="divide-y divide-slate-800">{children}</tbody>,
  tr: ({ children }) => <tr className="border-b border-slate-800 last:border-0">{children}</tr>,
  th: ({ children }) => <th className="whitespace-nowrap px-3 py-1.5 font-semibold text-slate-200">{children}</th>,
  td: ({ children }) => <td className="px-3 py-1.5 align-top text-slate-300">{children}</td>,
  input: ({ checked, type }) =>
    type === 'checkbox' ? (
      <input
        type="checkbox"
        checked={Boolean(checked)}
        readOnly
        className="mr-1.5 h-3 w-3 rounded border-slate-600 bg-slate-900 align-middle accent-indigo-500"
      />
    ) : null,
};

export default function MarkdownMessage({ content }: { content: string }) {
  const text = normaliseText(content);
  if (!text) return null;
  return (
    <div className="min-w-0 break-words text-sm leading-relaxed text-slate-200 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components} skipHtml>
        {text}
      </ReactMarkdown>
    </div>
  );
}
