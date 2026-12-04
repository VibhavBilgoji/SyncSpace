import { describe, expect, it, vi } from "vitest";
import { applyKey, codeKey, type KeyInput } from "./codeKeys";

/** Runs a key on text with `|` marking the caret (twice for a selection); returns the same form. */
function press(key: string, marked: string, options: Partial<KeyInput> = {}): string | null {
  const first = marked.indexOf("|");
  const last = marked.lastIndexOf("|");
  const value = marked.replace(/\|/g, "");
  const start = first;
  const end = last === first ? first : last - 1;
  const result = codeKey({ key, shift: false, value, start, end, language: "python", ...options });
  if (!result) return null;
  let text = value;
  for (const edit of result.edits)
    text = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
  const { selectionStart: a, selectionEnd: b } = result;
  return a === b
    ? `${text.slice(0, a)}|${text.slice(a)}`
    : `${text.slice(0, a)}|${text.slice(a, b)}|${text.slice(b)}`;
}

describe("Tab", () => {
  it("indents to the next tab stop at the caret", () => {
    expect(press("Tab", "|")).toBe("    |");
    expect(press("Tab", "ab|c")).toBe("ab  |c");
    expect(press("Tab", "    |x")).toBe("        |x");
    expect(press("Tab", "x\nab|")).toBe("x\nab  |");
  });

  it("replaces a selection within one line", () => {
    expect(press("Tab", "a |bc| d")).toBe("a   | d");
  });

  it("indents every line of a selection, skipping empty ones, and keeps it selected", () => {
    expect(press("Tab", "|a\n\nb\nc|")).toBe("|    a\n\n    b\n    c|");
    expect(press("Tab", "x|y\nz|w\nrest")).toBe("    x|y\n    z|w\nrest");
    // Ending at the start of a line does not indent that line.
    expect(press("Tab", "|a\n|b")).toBe("|    a\n|b");
  });
});

describe("Shift+Tab", () => {
  const back = (marked: string) => press("Tab", marked, { shift: true });

  it("outdents the current line by one level", () => {
    expect(back("        x|")).toBe("    x|");
    expect(back("  x|")).toBe("x|");
    expect(back("\tx|")).toBe("x|");
    expect(back("a\n    b|c")).toBe("a\nb|c");
    expect(back("  |    x")).toBe("|  x");
  });

  it("outdents every selected line", () => {
    expect(back("|    a\n        b\nc|")).toBe("|a\n    b\nc|");
  });

  it("does nothing when there is no indentation", () => {
    expect(back("abc|")).toBeNull();
  });
});

describe("Enter", () => {
  const enter = (marked: string, language = "python") => press("Enter", marked, { language });

  it("keeps the line's indentation", () => {
    expect(enter("    x = 1|")).toBe("    x = 1\n    |");
    expect(enter("x|y")).toBe("x\n|y");
  });

  it("goes one level deeper after a colon in Python only, and not after a comment", () => {
    expect(enter("def f():|")).toBe("def f():\n    |");
    expect(enter("    if x:|")).toBe("    if x:\n        |");
    expect(enter("# note:|")).toBe("# note:\n|");
    expect(enter("case 1:|", "javascript")).toBe("case 1:\n|");
  });

  it("goes deeper after an opening bracket, and opens a pair onto three lines", () => {
    expect(enter("f(|", "javascript")).toBe("f(\n    |");
    expect(enter("fn main() {|}", "rust")).toBe("fn main() {\n    |\n}");
    expect(enter("  a = [|]")).toBe("  a = [\n      |\n  ]");
  });

  it("leaves Shift+Enter to the browser", () => {
    expect(press("Enter", "x|", { shift: true })).toBeNull();
  });
});

describe("Backspace", () => {
  it("removes one level inside the indentation", () => {
    expect(press("Backspace", "        |x")).toBe("    |x");
    expect(press("Backspace", "      |x")).toBe("    |x");
  });

  it("is the browser's everywhere else", () => {
    for (const marked of ["|", "ab|", "    a|", " |", "|ab|"]) {
      expect(press("Backspace", marked), marked).toBeNull();
    }
  });
});

describe("applyKey", () => {
  it("edits the textarea and reports each change where typing cannot be simulated", () => {
    const textarea = document.createElement("textarea");
    document.body.append(textarea);
    textarea.value = "a\nb";
    const changed = vi.fn();
    const result = codeKey({
      key: "Tab",
      shift: false,
      value: "a\nb",
      start: 0,
      end: 3,
      language: null,
    })!;
    applyKey(textarea, result, changed);
    expect(textarea.value).toBe("    a\n    b");
    expect(changed.mock.calls.map((c) => c[0])).toEqual(["a\n    b", "    a\n    b"]);
    expect([textarea.selectionStart, textarea.selectionEnd]).toEqual([0, 11]);
    textarea.remove();
  });
});
