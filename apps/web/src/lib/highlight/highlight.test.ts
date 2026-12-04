import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LANGUAGES, findLanguage, grammarFor } from "./languages";
import { tokenize } from "./prism";

describe("the language list", () => {
  it("has Python first and then the others alphabetically", () => {
    const labels = LANGUAGES.map((l) => l.label);
    expect(labels[0]).toBe("Python");
    const rest = labels.slice(1);
    expect(rest).toEqual(
      [...rest].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })),
    );
    for (const wanted of [
      "JavaScript",
      "TypeScript",
      "Rust",
      "SQL",
      "JSON",
      "Bash",
      "Java",
      "C",
      "C++",
      "HTML",
      "CSS",
    ]) {
      expect(labels).toContain(wanted);
    }
  });

  it("maps stored values and aliases, in any case", () => {
    const cases: Array<[string, string]> = [
      ["python", "python"],
      ["PY", "python"],
      [" Python ", "python"],
      ["js", "javascript"],
      ["ts", "typescript"],
      ["rs", "rust"],
      ["sh", "bash"],
      ["shell", "bash"],
      ["c++", "cpp"],
      ["html", "markup"],
      ["xml", "markup"],
      ["sql", "sql"],
      ["json", "json"],
      ["java", "java"],
      ["c", "c"],
      ["css", "css"],
    ];
    for (const [stored, grammar] of cases) expect(grammarFor(stored), stored).toBe(grammar);
  });

  it("falls back to plain text for anything else", () => {
    for (const stored of ["", "cobol", "text", null, undefined, 7, {}, "toString", "__proto__"]) {
      expect(grammarFor(stored), String(stored)).toBeNull();
    }
    expect(findLanguage("cobol")).toBeNull();
    expect(findLanguage("text")?.label).toBe("Plain text");
  });
});

const PYTHON = [
  "@dataclass",
  "class Version:",
  '    """A saved copy',
  '    of a document."""',
  "    def title(self) -> str:",
  "        # a comment",
  '        return f"v{self.number + 1}: {len(self.label)}"',
  "",
  "print(3.14, None, True)",
].join("\n");

describe("tokenize", () => {
  /** Each piece once per type it carries (its own and its alias). */
  const typed = (code: string, grammar: string) =>
    tokenize(code, grammar).flatMap((p) =>
      (p.type ?? "")
        .split(" ")
        .filter(Boolean)
        .map((t) => [t, p.text]),
    );

  it("finds Python's keywords, strings, comments, names, numbers and decorators", () => {
    const found = typed(PYTHON, "python");
    const has = (type: string, text: string) =>
      expect(found, `${type} ${text}`).toContainEqual([type, text]);
    has("keyword", "class");
    has("keyword", "def");
    has("keyword", "return");
    has("boolean", "None");
    has("class-name", "Version");
    has("function", "title");
    has("comment", "# a comment");
    has("triple-quoted-string", '"""A saved copy\n    of a document."""');
    has("builtin", "str");
    has("builtin", "print");
    has("builtin", "len");
    has("number", "3.14");
    has("boolean", "True");
    expect(found.some(([type, text]) => type === "decorator" || text === "dataclass")).toBe(true);
  });

  it("highlights the code inside an f-string as code", () => {
    const found = tokenize('f"total: {count + 1} items"', "python");
    expect(found.some((p) => p.type?.startsWith("string") && p.text.includes("total"))).toBe(true);
    expect(found.some((p) => p.type?.startsWith("number") && p.text === "1")).toBe(true);
  });

  const SAMPLES: Record<string, string> = {
    python: PYTHON,
    bash: 'for f in *.rs; do echo "$f"; done # list',
    c: '#include <stdio.h>\nint main(void) { printf("hi\\n"); return 0; }',
    cpp: "template <class T> auto id(T v) -> T { return v; } // x",
    css: ".a:hover { color: #fff; margin: 4px }",
    markup: '<a href="x">y &amp; z</a><!-- c -->',
    java: "public class A { static int n = 10; }",
    javascript: "const f = async (x) => `v${x}`; // c",
    json: '{"a": [1, true, null], "b": "c"}',
    rust: 'fn main() { let x: u32 = 5; println!("{x}"); }',
    sql: "SELECT name FROM users WHERE id = 1 -- who",
    typescript: "interface A { n: number } const a: A = { n: 1 };",
  };

  it("has a grammar for every language offered, and never changes the text", () => {
    for (const language of LANGUAGES) {
      if (language.grammar === null) continue;
      const code = SAMPLES[language.grammar]!;
      const pieces = tokenize(code, language.grammar);
      expect(pieces.map((p) => p.text).join(""), language.label).toBe(code);
      expect(
        pieces.some((p) => p.type !== null),
        language.label,
      ).toBe(true);
    }
  });

  it("keeps every character of awkward input", () => {
    for (const code of [
      "",
      "\n",
      "\t\tx\r\n",
      '"""unterminated',
      "🙂 = 'é'  ",
      "<script>alert(1)</script>",
    ]) {
      for (const grammar of ["python", "markup", "javascript"]) {
        expect(
          tokenize(code, grammar)
            .map((p) => p.text)
            .join(""),
        ).toBe(code);
      }
    }
  });

  it("returns one plain piece for an unknown language", () => {
    expect(tokenize("def f(): pass", null)).toEqual([{ text: "def f(): pass", type: null }]);
    expect(tokenize("def f(): pass", "cobol")).toEqual([{ text: "def f(): pass", type: null }]);
    expect(tokenize("", "python")).toEqual([]);
  });
});

describe("the syntax colours", () => {
  const css = readFileSync(resolve(__dirname, "../../styles/tokens.css"), "utf8");
  const value = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i").exec(css)![1]!;
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };

  it("are all at least 4.5:1 on the code background", () => {
    const names = [...css.matchAll(/--(syntax-[a-z]+):/g)].map((m) => m[1]!);
    expect(names.length).toBeGreaterThanOrEqual(9);
    const background = luminance(value("surface"));
    for (const name of [...names, "text"]) {
      const ratio = (luminance(value(name)) + 0.05) / (background + 0.05);
      expect(ratio, name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("never use bold or italic, which would move the caret off the letters", () => {
    const rules = css.slice(css.indexOf(".token.punctuation"));
    expect(rules).not.toMatch(/font-(weight|style)/);
  });
});
