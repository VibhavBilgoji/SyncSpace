/**
 * Prism with only the grammars the editor offers. This module is imported lazily, the first time a
 * code block is shown. It only reads text: it returns the same characters, cut into pieces.
 */
import "./prismManual";
import Prism from "prismjs";
// Order matters: a grammar that extends another comes after it.
import "prismjs/components/prism-markup";
import "prismjs/components/prism-css";
import "prismjs/components/prism-clike";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-typescript";
import "prismjs/components/prism-python";
import "prismjs/components/prism-rust";
import "prismjs/components/prism-sql";
import "prismjs/components/prism-json";
import "prismjs/components/prism-bash";
import "prismjs/components/prism-java";
import "prismjs/components/prism-c";
import "prismjs/components/prism-cpp";

// Prism still lists `print` and `exec` as keywords (Python 2). Called, they are builtins.
Prism.languages.insertBefore("python", "keyword", {
  "builtin-call": { pattern: /\b(?:print|exec)(?=[ \t]*\()/, alias: "builtin" },
});

export interface Piece {
  text: string;
  /** The innermost token type (and its alias), or null for plain text. */
  type: string | null;
}

type Stream = string | Prism.Token | Array<string | Prism.Token>;

function flatten(stream: Stream, type: string | null, out: Piece[]) {
  if (typeof stream === "string") {
    if (stream !== "") out.push({ text: stream, type });
    return;
  }
  if (Array.isArray(stream)) {
    for (const part of stream) flatten(part, type, out);
    return;
  }
  const alias = Array.isArray(stream.alias) ? stream.alias.join(" ") : stream.alias;
  flatten(stream.content as Stream, alias ? `${stream.type} ${alias}` : stream.type, out);
}

/** `code` as pieces whose texts join to exactly `code`. Unknown grammar: one plain piece. */
export function tokenize(code: string, grammar: string | null): Piece[] {
  const rules = grammar === null ? undefined : Prism.languages[grammar];
  if (!rules) return code === "" ? [] : [{ text: code, type: null }];
  const out: Piece[] = [];
  flatten(Prism.tokenize(code, rules), null, out);
  return out;
}
