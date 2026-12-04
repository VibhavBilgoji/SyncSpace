"use client";

import { useEffect, useState } from "react";
import { LANGUAGES, findLanguage } from "@/lib/highlight/languages";

/** The bar above a code block: its language and a button that copies the text. */
export function CodeHeader({
  language,
  content,
  readOnly,
  onLanguage,
}: {
  language: string | null;
  content: string;
  readOnly: boolean;
  onLanguage: (language: string) => void;
}) {
  const known = findLanguage(language);
  // A value this list does not know (typed by another client) is kept and shown as it is.
  const unknown = language !== null && known === null ? language : null;
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
    } catch {
      // No clipboard (permissions, insecure origin): nothing to do, nothing to break.
    }
  }

  return (
    <div className="flex items-center justify-between gap-2 rounded-t-card border border-border bg-elevated px-2 py-1">
      <select
        aria-label="Code language"
        value={unknown ?? known?.id ?? "text"}
        disabled={readOnly}
        onChange={(event) => onLanguage(event.target.value)}
        className="rounded-control border border-border bg-surface px-2 py-0.5 text-ui-sm text-text disabled:cursor-not-allowed disabled:text-text-muted"
      >
        {unknown !== null && <option value={unknown}>{unknown} (plain)</option>}
        {LANGUAGES.map((l) => (
          <option key={l.id} value={l.id}>
            {l.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => void copy()}
        className="rounded-control px-2 py-0.5 text-ui-sm text-text-muted hover:bg-hover hover:text-text"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
