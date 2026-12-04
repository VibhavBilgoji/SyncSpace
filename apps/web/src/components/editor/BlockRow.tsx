"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { applyKey, codeKey } from "@/lib/highlight/codeKeys";
import { keepCaretVisible } from "@/lib/highlight/keepCaretVisible";
import { diffText, shiftOffset } from "@/lib/textDiff";
import type { CursorPosition, RemoteCursor } from "@/lib/doc/useDocumentSession";
import type { Block, BlockType } from "@/types/generated";
import { CODE_METRICS, CodeHighlight } from "./CodeHighlight";
import { CodeHeader } from "./CodeHeader";
import { RemoteCursors } from "./RemoteCursors";
import { SlashMenu, filterSlashItems, type SlashItem } from "./SlashMenu";

export interface BlockActions {
  insertText(blockId: string, index: number, chunk: string): void;
  deleteText(blockId: string, index: number, length: number): void;
  /** Returns the new block's id so the caller can focus it. */
  createBlockAfter(afterId: string | null, type: BlockType, content: string): string | null;
  deleteBlock(blockId: string): void;
  setType(blockId: string, type: BlockType): void;
  setProps(blockId: string, props: Record<string, unknown>): void;
}

const textClass: Record<BlockType, string> = {
  PARAGRAPH: "text-body-md",
  HEADING_1: "text-display-xl",
  HEADING_2: "text-heading-lg",
  // Transparent text over the highlighted copy: the textarea shows the caret and the selection.
  CODE: `${CODE_METRICS} h-full text-transparent caret-text selection:bg-indigo/40 selection:text-transparent`,
  CHECKLIST: "text-body-md",
  CALLOUT: "text-body-md bg-elevated border-l-4 border-indigo rounded-control px-3 py-2",
};

interface Props {
  block: Block;
  previousId: string | null;
  readOnly: boolean;
  /** True for exactly one block: the one that should hold the caret after a structural edit. */
  focusRequested: boolean;
  onFocused: () => void;
  onFocusBlock: (id: string) => void;
  actions: BlockActions;
  /** Other people's carets and selections in this block. */
  cursors: RemoteCursor[];
  /** This person's caret or selection moved here, or left every block (null). */
  onCursor: (cursor: CursorPosition | null) => void;
}

/** One block: an auto-growing textarea whose edits are diffed into the document operations. */
export function BlockRow({
  block,
  previousId,
  readOnly,
  focusRequested,
  onFocused,
  onFocusBlock,
  actions,
  cursors,
  onCursor,
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const isCode = block.type === "CODE";
  const language = typeof block.properties.language === "string" ? block.properties.language : null;
  // Escape, then Tab, leaves a code block: Tab must never trap someone using the keyboard.
  const leaving = useRef(false);
  const shown = useRef(block.content);
  const [menu, setMenu] = useState<{ query: string; active: number } | null>(null);

  // Remote changes: show the new text and keep the caret where the user was typing.
  useLayoutEffect(() => {
    const textarea = ref.current;
    if (!textarea) return;
    if (textarea.value !== block.content) {
      const diff = diffText(shown.current, block.content);
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      textarea.value = block.content;
      if (diff && document.activeElement === textarea) {
        textarea.setSelectionRange(shiftOffset(start, diff), shiftOffset(end, diff));
      }
    }
    shown.current = block.content;
    if (block.type === "CODE") {
      // The highlighted copy gives a code block its size; the textarea fills it.
      textarea.style.height = "";
      if (scroller.current) keepCaretVisible(textarea, scroller.current);
    } else {
      textarea.style.height = "auto";
      textarea.style.height = `${textarea.scrollHeight}px`;
    }
  }, [block.content, block.type]);

  // The text wraps differently when the column changes width (the history panel, a narrower
  // window): grow the block again, or the end of its text would be cut off.
  useLayoutEffect(() => {
    const textarea = ref.current;
    if (!textarea || typeof ResizeObserver === "undefined") return;
    let width = textarea.clientWidth;
    const observer = new ResizeObserver(() => {
      // Code does not wrap, so a new width never changes its height.
      if (textarea.wrap === "off" || textarea.clientWidth === width) return;
      width = textarea.clientWidth;
      textarea.style.height = "auto";
      textarea.style.height = `${textarea.scrollHeight}px`;
    });
    observer.observe(textarea);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (focusRequested) {
      ref.current?.focus();
      onFocused();
    }
  }, [focusRequested, onFocused]);

  const items = menu ? filterSlashItems(menu.query) : [];

  /** Tells the others where the caret or selection is. The head is the end the user moves. */
  function report(textarea: HTMLTextAreaElement) {
    if (isCode && scroller.current) keepCaretVisible(textarea, scroller.current);
    const backward = textarea.selectionDirection === "backward";
    onCursor({
      blockId: block.block_id,
      anchor: backward ? textarea.selectionEnd : textarea.selectionStart,
      head: backward ? textarea.selectionStart : textarea.selectionEnd,
    });
  }

  function onChange(value: string) {
    const diff = diffText(shown.current, value);
    if (!diff || readOnly) return;
    if (diff.deleteCount > 0) actions.deleteText(block.block_id, diff.index, diff.deleteCount);
    if (diff.insert !== "") actions.insertText(block.block_id, diff.index, diff.insert);
    shown.current = value;
    // "/" typed at the start of an otherwise empty line opens the menu (frame 10).
    const match = /^\/(\w*)$/.exec(value);
    setMenu(match ? { query: match[1] ?? "", active: 0 } : null);
  }

  function pick(item: SlashItem) {
    // Remove the "/query" the user typed, then change the type.
    const length = block.content.length;
    if (length > 0) actions.deleteText(block.block_id, 0, length);
    shown.current = "";
    if (item.type !== block.type) actions.setType(block.block_id, item.type);
    setMenu(null);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (readOnly) return;
    if (menu) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const count = Math.max(items.length, 1);
        const step = event.key === "ArrowDown" ? 1 : count - 1;
        setMenu({ ...menu, active: (menu.active + step) % count });
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const item = items[menu.active];
        if (item) pick(item);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setMenu(null);
        return;
      }
    }
    const textarea = event.currentTarget;
    if (isCode) {
      if (event.key === "Escape") {
        leaving.current = true;
        return;
      }
      const mayLeave = leaving.current;
      if (event.key !== "Shift") leaving.current = false;
      const chord = event.ctrlKey || event.metaKey || event.altKey;
      if (!chord && !event.nativeEvent.isComposing && !(event.key === "Tab" && mayLeave)) {
        const result = codeKey({
          key: event.key,
          shift: event.shiftKey,
          value: textarea.value,
          start: textarea.selectionStart,
          end: textarea.selectionEnd,
          language,
        });
        // Tab stays in the block even when there is nothing left to outdent.
        if (result || event.key === "Tab") event.preventDefault();
        if (result) {
          applyKey(textarea, result, onChange);
          report(textarea);
          return;
        }
      }
    }
    if (event.key === "Enter" && !event.shiftKey && block.type !== "CODE") {
      event.preventDefault();
      // Split at the caret: what follows the selection moves to a new block below.
      const from = textarea.selectionStart;
      const tail = block.content.slice(textarea.selectionEnd);
      const removeLength = block.content.length - from;
      if (removeLength > 0) actions.deleteText(block.block_id, from, removeLength);
      const id = actions.createBlockAfter(
        block.block_id,
        block.type === "CHECKLIST" ? "CHECKLIST" : "PARAGRAPH",
        tail,
      );
      if (id) onFocusBlock(id);
      return;
    }
    if (event.key === "Backspace" && block.content === "" && previousId) {
      event.preventDefault();
      actions.deleteBlock(block.block_id);
      onFocusBlock(previousId);
    }
  }

  const checked = block.properties.checked === true;

  return (
    <div className="group relative flex items-start gap-2" data-block-id={block.block_id}>
      {!readOnly && (
        <button
          type="button"
          aria-label="Insert block below"
          onClick={() => {
            const id = actions.createBlockAfter(block.block_id, "PARAGRAPH", "");
            if (id) onFocusBlock(id);
          }}
          className="mt-1 w-5 shrink-0 text-text-muted opacity-0 group-hover:opacity-100 focus:opacity-100"
        >
          +
        </button>
      )}
      <div className="relative min-w-0 flex-1">
        {block.type === "CHECKLIST" && (
          <input
            type="checkbox"
            aria-label="Done"
            checked={checked}
            disabled={readOnly}
            onChange={() => actions.setProps(block.block_id, { checked: !checked })}
            className="absolute top-2 left-0"
          />
        )}
        {isCode && (
          <CodeHeader
            language={language}
            content={block.content}
            readOnly={readOnly}
            onLanguage={(next) => actions.setProps(block.block_id, { language: next })}
          />
        )}
        {/* The same elements for every type, so changing the type keeps the focus. For code, the
            outer box scrolls long lines and the inner grid lays the textarea over its copy. */}
        <div
          ref={scroller}
          data-code-scroll={isCode ? "" : undefined}
          className={
            isCode
              ? "overflow-x-auto rounded-b-card border border-t-0 border-border bg-surface"
              : "contents"
          }
        >
          <div className={isCode ? "relative grid w-max min-w-full pt-3" : "contents"}>
            {isCode && <CodeHighlight code={block.content} language={language} />}
            <textarea
              ref={ref}
              rows={1}
              defaultValue={block.content}
              readOnly={readOnly}
              aria-label={`${block.type.toLowerCase().replace("_", " ")} block`}
              placeholder={readOnly ? undefined : "Type / for commands"}
              onChange={(event) => {
                onChange(event.target.value);
                report(event.target);
              }}
              onKeyDown={onKeyDown}
              onKeyUp={(event) => report(event.currentTarget)}
              onSelect={(event) => report(event.currentTarget)}
              onFocus={(event) => report(event.currentTarget)}
              onClick={(event) => report(event.currentTarget)}
              title={
                isCode && !readOnly ? "Tab indents. Press Escape, then Tab, to leave." : undefined
              }
              onBlur={() => {
                leaving.current = false;
                setMenu(null);
                onCursor(null);
              }}
              spellCheck={!isCode}
              wrap={isCode ? "off" : "soft"}
              className={cn(
                "block w-full resize-none overflow-hidden bg-transparent text-text outline-none placeholder:text-text-faint",
                textClass[block.type],
                isCode && "z-10",
                block.type === "CHECKLIST" && "pl-6",
                block.type === "CHECKLIST" && checked && "text-text-muted line-through",
              )}
            />
            <RemoteCursors
              textarea={ref}
              content={block.content}
              type={block.type}
              cursors={cursors}
            />
          </div>
        </div>
        {menu && !readOnly && <SlashMenu items={items} active={menu.active} onPick={pick} />}
      </div>
    </div>
  );
}
