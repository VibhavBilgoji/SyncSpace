"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { grammarFor } from "@/lib/highlight/languages";

type Highlighter = typeof import("@/lib/highlight/prism");

let loading: Promise<Highlighter> | undefined;
let loaded: Highlighter | null = null;

/** The highlighter, loaded once for the whole page; null until it has arrived. */
function useHighlighter(): Highlighter | null {
  const [highlighter, setHighlighter] = useState<Highlighter | null>(loaded);
  useEffect(() => {
    if (highlighter) return;
    let cancelled = false;
    loading ??= import("@/lib/highlight/prism").then((module) => (loaded = module));
    loading.then(
      (module) => !cancelled && setHighlighter(module),
      // Plain text is a fine answer; the next code block tries again.
      () => (loading = undefined),
    );
    return () => {
      cancelled = true;
    };
  }, [highlighter]);
  return highlighter;
}

/** Longer blocks stay plain, so typing in them never stutters. */
export const MAX_HIGHLIGHTED = 20_000;

/**
 * What the layer under the code block's textarea and the textarea itself must share exactly, or
 * the caret would not sit on the letters: font, size, line height, padding, tabs and wrapping.
 */
export const CODE_METRICS =
  "col-start-1 row-start-1 m-0 min-w-0 whitespace-pre px-3 py-2 font-mono text-mono-code [tab-size:4] [font-variant-ligatures:none]";

/**
 * The coloured copy of a code block's text, drawn behind the textarea that holds the real text.
 * Display only: it reads `code` and never changes it.
 */
export function CodeHighlight({ code, language }: { code: string; language: unknown }) {
  const highlighter = useHighlighter();
  const grammar = code.length > MAX_HIGHLIGHTED ? null : grammarFor(language);
  const pieces = useMemo(
    () => highlighter?.tokenize(code, grammar) ?? [{ text: code, type: null }],
    [highlighter, code, grammar],
  );
  return (
    <pre
      aria-hidden="true"
      data-code-highlight=""
      className={cn(CODE_METRICS, "pointer-events-none text-text")}
    >
      {pieces.map((piece, i) =>
        piece.type === null ? (
          piece.text
        ) : (
          <span key={i} className={`token ${piece.type}`}>
            {piece.text}
          </span>
        ),
      )}
      {/* Gives a last empty line (and an empty block) its height. */}
      {"​"}
    </pre>
  );
}
