/**
 * The languages a code block can be highlighted in. The value is what is stored in the block's
 * `language` property (`docs/DATA_MODEL.md`); nothing here ever rewrites a stored value.
 */
export interface CodeLanguage {
  id: string;
  label: string;
  /** The Prism grammar, or null for plain text. */
  grammar: string | null;
}

/** Python first, then alphabetical (the order of the dropdown). */
export const LANGUAGES: readonly CodeLanguage[] = [
  { id: "python", label: "Python", grammar: "python" },
  { id: "bash", label: "Bash", grammar: "bash" },
  { id: "c", label: "C", grammar: "c" },
  { id: "cpp", label: "C++", grammar: "cpp" },
  { id: "css", label: "CSS", grammar: "css" },
  { id: "html", label: "HTML", grammar: "markup" },
  { id: "java", label: "Java", grammar: "java" },
  { id: "javascript", label: "JavaScript", grammar: "javascript" },
  { id: "json", label: "JSON", grammar: "json" },
  { id: "text", label: "Plain text", grammar: null },
  { id: "rust", label: "Rust", grammar: "rust" },
  { id: "sql", label: "SQL", grammar: "sql" },
  { id: "typescript", label: "TypeScript", grammar: "typescript" },
];

const ALIASES: Record<string, string> = {
  py: "python",
  python3: "python",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  "c++": "cpp",
  h: "c",
  hpp: "cpp",
  xml: "html",
  markup: "html",
  js: "javascript",
  jsx: "javascript",
  ts: "typescript",
  rs: "rust",
  plain: "text",
  plaintext: "text",
  txt: "text",
};

/** The known language a stored value means, or null when it is not one of ours. */
export function findLanguage(stored: unknown): CodeLanguage | null {
  if (typeof stored !== "string") return null;
  const name = stored.trim().toLowerCase();
  const id = Object.hasOwn(ALIASES, name) ? ALIASES[name] : name;
  return LANGUAGES.find((l) => l.id === id) ?? null;
}

/** The grammar to highlight a stored value with; null means plain text. */
export function grammarFor(stored: unknown): string | null {
  return findLanguage(stored)?.grammar ?? null;
}
