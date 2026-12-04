import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DocumentSession } from "@/lib/doc/useDocumentSession";
import type { Block, VersionSummary } from "@/types/generated";
import { DocumentEditor } from "./DocumentEditor";

const CODE = "def add(a, b):\n    return a + b  # sum";

const block = (overrides: Partial<Block> = {}): Block => ({
  block_id: "code00000001",
  type: "CODE",
  content: CODE,
  properties: { language: "python" },
  order: 1,
  ...overrides,
});

function session(overrides: Partial<DocumentSession> = {}): DocumentSession {
  return {
    status: "live",
    blocks: [block()],
    activeSockets: 2,
    peers: [],
    cursors: [],
    setCursor: vi.fn(),
    saved: null,
    notice: null,
    versionEvent: null,
    insertText: vi.fn(),
    deleteText: vi.fn(),
    createBlockAfter: vi.fn(() => "new000000001"),
    deleteBlock: vi.fn(),
    setType: vi.fn(),
    setProps: vi.fn(),
    ...overrides,
  };
}

const editor = (s: DocumentSession, role: "EDITOR" | "VIEWER" = "EDITOR") => (
  <DocumentEditor title="Code" icon="📄" role={role} session={s} />
);
const layer = () => document.querySelector("[data-code-highlight]") as HTMLElement;
const box = () => screen.getByLabelText("code block") as HTMLTextAreaElement;
const spans = (type: string) =>
  [...layer().querySelectorAll(`span.token.${type}`)].map((e) => e.textContent);

async function highlighted(s: DocumentSession, role?: "EDITOR" | "VIEWER") {
  const view = render(editor(s, role));
  await waitFor(() => expect(layer().querySelector("span.token")).not.toBeNull());
  return view;
}

afterEach(() => vi.unstubAllGlobals());

describe("a code block", () => {
  it("shows highlighted tokens under the textarea, which keeps the plain text", async () => {
    await highlighted(session());
    expect(spans("keyword")).toContain("def");
    expect(spans("keyword")).toContain("return");
    expect(spans("function")).toContain("add");
    expect(spans("comment")).toContain("# sum");
    expect(layer().textContent).toBe(`${CODE}​`);
    expect(layer()).toHaveAttribute("aria-hidden", "true");
    expect(box()).toHaveValue(CODE);
    expect(box()).toHaveAttribute("wrap", "off");
    expect(box()).toHaveAttribute("spellcheck", "false");
  });

  it("is display only: showing it and loading the grammar write nothing", async () => {
    const s = session();
    await highlighted(s);
    expect(s.insertText).not.toHaveBeenCalled();
    expect(s.deleteText).not.toHaveBeenCalled();
    expect(s.setProps).not.toHaveBeenCalled();
    expect(s.setType).not.toHaveBeenCalled();
  });

  it("changes the language through the block's properties", async () => {
    const s = session();
    const view = await highlighted(s);
    const picker = screen.getByLabelText("Code language");
    expect(picker).toHaveValue("python");
    fireEvent.change(picker, { target: { value: "sql" } });
    expect(s.setProps).toHaveBeenCalledExactlyOnceWith("code00000001", { language: "sql" });
    // The new value arrives as block properties, here or from another window.
    view.rerender(
      editor({ ...s, blocks: [block({ content: "SELECT 1", properties: { language: "sql" } })] }),
    );
    expect(screen.getByLabelText("Code language")).toHaveValue("sql");
    expect(spans("keyword")).toContain("SELECT");
  });

  it("shows an alias as its language, and keeps a value it does not know", async () => {
    const view = await highlighted(
      session({ blocks: [block({ properties: { language: "py" } })] }),
    );
    expect(screen.getByLabelText("Code language")).toHaveValue("python");
    const s = session({ blocks: [block({ properties: { language: "cobol" } })] });
    view.rerender(editor(s));
    expect(screen.getByLabelText("Code language")).toHaveValue("cobol");
    expect(layer().querySelector("span.token")).toBeNull();
    expect(s.setProps).not.toHaveBeenCalled();
  });

  it("is plain text without a language", () => {
    render(editor(session({ blocks: [block({ properties: {} })] })));
    expect(screen.getByLabelText("Code language")).toHaveValue("text");
    expect(layer().textContent).toBe(`${CODE}​`);
  });

  it("highlights for a viewer, with the language locked", async () => {
    const s = session();
    await highlighted(s, "VIEWER");
    expect(spans("keyword")).toContain("def");
    expect(screen.getByLabelText("Code language")).toBeDisabled();
    expect(box()).toHaveAttribute("readonly");
  });

  it("locks the language while previewing an old version", async () => {
    const version = {
      version_number: 1,
      change_type: "MANUAL",
      label: "v",
      created_at: "2026-11-17T10:00:00Z",
    } as unknown as VersionSummary;
    render(
      <DocumentEditor
        title="Code"
        icon="📄"
        role="EDITOR"
        session={session()}
        preview={{ version, blocks: [block()] }}
      />,
    );
    expect(screen.getByLabelText("Code language")).toBeDisabled();
  });

  it("keeps the caret while typing in the middle of a line, and sends one insert there", async () => {
    const s = session();
    const view = await highlighted(s);
    const typed = CODE.replace("add(a", "add(xa");
    const at = CODE.indexOf("(a") + 1;
    box().focus();
    fireEvent.change(box(), {
      target: { value: typed, selectionStart: at + 1, selectionEnd: at + 1 },
    });
    expect(s.insertText).toHaveBeenCalledExactlyOnceWith("code00000001", at, "x");
    expect(s.deleteText).not.toHaveBeenCalled();
    view.rerender(editor({ ...s, blocks: [block({ content: typed })] }));
    expect(box().selectionStart).toBe(at + 1);
    expect(box().selectionEnd).toBe(at + 1);
    expect(layer().textContent).toBe(`${typed}​`);
    expect(s.insertText).toHaveBeenCalledTimes(1);
  });

  it("moves the caret with a remote edit above it, as before", async () => {
    const s = session();
    const view = await highlighted(s);
    box().focus();
    box().setSelectionRange(10, 10);
    view.rerender(editor({ ...s, blocks: [block({ content: `# top\n${CODE}` })] }));
    expect(box().selectionStart).toBe(16);
    expect(s.insertText).not.toHaveBeenCalled();
  });

  it("keeps the focus and the same textarea when a paragraph becomes code", () => {
    const paragraph = block({ type: "PARAGRAPH", content: "", properties: {} });
    const s = session({ blocks: [paragraph] });
    const view = render(editor(s));
    const before = screen.getByLabelText("paragraph block");
    before.focus();
    view.rerender(editor({ ...s, blocks: [block({ content: "", properties: {} })] }));
    expect(box()).toBe(before);
    expect(box()).toHaveFocus();
  });

  it("copies the text and says so, and does nothing harmful without a clipboard", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const s = session();
    await highlighted(s, "VIEWER");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    });
    expect(writeText).toHaveBeenCalledWith(CODE);
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    writeText.mockRejectedValue(new Error("denied"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copied" }));
    });
    expect(s.insertText).not.toHaveBeenCalled();
  });

  describe("editor keys", () => {
    const one = (content: string) => session({ blocks: [block({ content })] });

    it("indents with Tab instead of leaving the block, as one small insert", () => {
      const s = one("x = 1");
      render(editor(s));
      box().focus();
      box().setSelectionRange(0, 0);
      expect(fireEvent.keyDown(box(), { key: "Tab" })).toBe(false);
      expect(s.insertText).toHaveBeenCalledExactlyOnceWith("code00000001", 0, "    ");
      expect(box()).toHaveValue("    x = 1");
      expect(box().selectionStart).toBe(4);
    });

    it("outdents with Shift+Tab, and keeps the focus when there is nothing to outdent", () => {
      const s = one("    x");
      render(editor(s));
      box().focus();
      box().setSelectionRange(5, 5);
      fireEvent.keyDown(box(), { key: "Tab", shiftKey: true });
      expect(s.deleteText).toHaveBeenCalledExactlyOnceWith("code00000001", 0, 4);
      expect(fireEvent.keyDown(box(), { key: "Tab", shiftKey: true })).toBe(false);
      expect(s.deleteText).toHaveBeenCalledTimes(1);
    });

    it("indents the new line after a Python colon", () => {
      const s = one("def f():");
      render(editor(s));
      box().focus();
      box().setSelectionRange(8, 8);
      fireEvent.keyDown(box(), { key: "Enter" });
      expect(s.insertText).toHaveBeenCalledExactlyOnceWith("code00000001", 8, "\n    ");
      expect(s.createBlockAfter).not.toHaveBeenCalled();
    });

    it("lets Escape then Tab leave the block, once", () => {
      const s = one("x");
      render(editor(s));
      box().focus();
      fireEvent.keyDown(box(), { key: "Escape" });
      fireEvent.keyDown(box(), { key: "Shift" });
      expect(fireEvent.keyDown(box(), { key: "Tab", shiftKey: true })).toBe(true); // not taken
      expect(s.insertText).not.toHaveBeenCalled();
      expect(fireEvent.keyDown(box(), { key: "Tab" })).toBe(false); // indents again
    });

    it("leaves Tab alone for viewers", () => {
      const s = one("x");
      render(editor(s, "VIEWER"));
      expect(fireEvent.keyDown(box(), { key: "Tab" })).toBe(true);
      expect(s.insertText).not.toHaveBeenCalled();
    });

    it("does not take Ctrl+Tab, or Tab in a paragraph", () => {
      const s = session({ blocks: [block({ type: "PARAGRAPH", content: "x", properties: {} })] });
      const view = render(editor(s));
      expect(fireEvent.keyDown(screen.getByLabelText("paragraph block"), { key: "Tab" })).toBe(
        true,
      );
      view.rerender(editor(one("x")));
      expect(fireEvent.keyDown(box(), { key: "Tab", ctrlKey: true })).toBe(true);
    });
  });

  it("adds no code header or highlight layer to other blocks", () => {
    render(editor(session({ blocks: [block({ type: "PARAGRAPH", properties: {} })] })));
    expect(screen.queryByLabelText("Code language")).not.toBeInTheDocument();
    expect(layer()).toBeNull();
    expect(screen.getByLabelText("paragraph block")).toHaveAttribute("wrap", "soft");
  });
});
