/**
 * Editor keys in a code block, as in VS Code: Tab and Shift+Tab indent and outdent, Enter keeps
 * the indentation (one level deeper after an opening bracket or Python's colon), Backspace in the
 * indentation goes back one level.
 *
 * Pure: it only says what to change. Each change is as small as possible (an indent of ten lines
 * is ten insertions, not one big replacement), so other people typing in the same block keep
 * their text.
 */
export const INDENT = "    ";

export interface Edit {
  from: number;
  to: number;
  insert: string;
}

export interface KeyResult {
  /** Applied in this order: the last position first, so earlier offsets stay valid. */
  edits: Edit[];
  selectionStart: number;
  selectionEnd: number;
}

export interface KeyInput {
  key: string;
  shift: boolean;
  value: string;
  start: number;
  end: number;
  /** The block's language, for Python's colon. */
  language: string | null;
}

const lineStart = (value: string, at: number) => value.lastIndexOf("\n", at - 1) + 1;

/** Where each line touched by the selection begins. */
function touchedLines(value: string, start: number, end: number): number[] {
  // A selection that ends right at the start of a line does not touch that line.
  const last = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const lines = [at(start)];
  for (let i = lines[0]!; ;) {
    const next = value.indexOf("\n", i);
    if (next === -1 || next >= last) return lines;
    i = next + 1;
    lines.push(i);
  }
  function at(position: number) {
    return position === 0 ? 0 : lineStart(value, position);
  }
}

/** How many characters of one level of indentation a line starting at `from` begins with. */
function outdentLength(value: string, from: number): number {
  if (value[from] === "\t") return 1;
  let n = 0;
  while (n < INDENT.length && value[from + n] === " ") n += 1;
  return n;
}

function indent(input: KeyInput): KeyResult {
  const { value, start, end } = input;
  if (!value.slice(start, end).includes("\n")) {
    // At the caret: spaces up to the next tab stop.
    const column = start - (start === 0 ? 0 : lineStart(value, start));
    const spaces = " ".repeat(INDENT.length - (column % INDENT.length));
    const caret = start + spaces.length;
    return {
      edits: [{ from: start, to: end, insert: spaces }],
      selectionStart: caret,
      selectionEnd: caret,
    };
  }
  const lines = touchedLines(value, start, end).filter(
    (from) => from < value.length && value[from] !== "\n",
  );
  const before = (position: number) => lines.filter((from) => from < position).length;
  return {
    edits: [...lines].reverse().map((from) => ({ from, to: from, insert: INDENT })),
    selectionStart: start + before(start) * INDENT.length,
    selectionEnd: end + before(end) * INDENT.length,
  };
}

function outdent(input: KeyInput): KeyResult | null {
  const { value, start, end } = input;
  const removals = touchedLines(value, start, end)
    .map((from) => ({ from, length: outdentLength(value, from) }))
    .filter((r) => r.length > 0);
  if (removals.length === 0) return null;
  const moved = (position: number) =>
    position -
    removals.reduce((sum, r) => sum + Math.max(0, Math.min(r.length, position - r.from)), 0);
  return {
    edits: [...removals]
      .reverse()
      .map((r) => ({ from: r.from, to: r.from + r.length, insert: "" })),
    selectionStart: moved(start),
    selectionEnd: moved(end),
  };
}

const PAIRS: Record<string, string> = { "{": "}", "[": "]", "(": ")" };

function newline(input: KeyInput): KeyResult {
  const { value, start, end, language } = input;
  const from = start === 0 ? 0 : lineStart(value, start);
  const before = value.slice(from, start);
  const current = /^[ \t]*/.exec(before)![0];
  const trimmed = before.trimEnd();
  const opener = trimmed.slice(-1);
  const python = /^(python|python3|py)$/i.test(language?.trim() ?? "");
  const deeper =
    opener in PAIRS || (python && opener === ":" && !trimmed.trimStart().startsWith("#"));
  let insert = `\n${current}${deeper ? INDENT : ""}`;
  const caret = start + insert.length;
  // Enter between a pair of brackets puts the closing one on its own line.
  if (opener in PAIRS && before.endsWith(opener) && value[end] === PAIRS[opener]) {
    insert += `\n${current}`;
  }
  return { edits: [{ from: start, to: end, insert }], selectionStart: caret, selectionEnd: caret };
}

function backspace(input: KeyInput): KeyResult | null {
  const { value, start, end } = input;
  if (start !== end || start === 0) return null;
  const from = lineStart(value, start);
  const before = value.slice(from, start);
  if (before.length < 2 || !/^ +$/.test(before)) return null;
  const remove = before.length % INDENT.length || INDENT.length;
  const caret = start - remove;
  return {
    edits: [{ from: caret, to: start, insert: "" }],
    selectionStart: caret,
    selectionEnd: caret,
  };
}

/** What a key does in a code block, or null to leave it to the browser. */
export function codeKey(input: KeyInput): KeyResult | null {
  if (input.key === "Tab") return input.shift ? outdent(input) : indent(input);
  if (input.key === "Enter" && !input.shift) return newline(input);
  if (input.key === "Backspace") return backspace(input);
  return null;
}

/**
 * Makes the edits in the textarea as if they had been typed, so that the browser's undo knows
 * about them. `changed` is called for the browsers (and tests) where that is not possible.
 */
export function applyKey(
  textarea: HTMLTextAreaElement,
  result: KeyResult,
  changed: (value: string) => void,
): void {
  for (const edit of result.edits) {
    textarea.setSelectionRange(edit.from, edit.to);
    const typed =
      typeof document.execCommand === "function" &&
      document.execCommand(edit.insert === "" ? "delete" : "insertText", false, edit.insert);
    if (!typed) {
      textarea.setRangeText(edit.insert, edit.from, edit.to, "end");
      changed(textarea.value);
    }
  }
  textarea.setSelectionRange(result.selectionStart, result.selectionEnd);
}
