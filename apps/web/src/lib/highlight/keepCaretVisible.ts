import { measureRange } from "@/lib/textMeasure";

const MARGIN = 24;

/**
 * A code block's textarea is as wide as its longest line and never scrolls itself; the box around
 * it does. This puts the textarea back at its start (the browser may have scrolled it while it was
 * still narrower than the new text) and scrolls the box so that the caret stays in view.
 */
export function keepCaretVisible(textarea: HTMLTextAreaElement, scroller: HTMLElement): void {
  textarea.scrollLeft = 0;
  textarea.scrollTop = 0;
  if (document.activeElement !== textarea) return;
  const head =
    textarea.selectionDirection === "backward" ? textarea.selectionStart : textarea.selectionEnd;
  const x = textarea.offsetLeft + measureRange(textarea, head, head).caret.left;
  if (x > scroller.scrollLeft + scroller.clientWidth - MARGIN) {
    scroller.scrollLeft = x - scroller.clientWidth + MARGIN;
  } else if (x < scroller.scrollLeft + MARGIN) {
    scroller.scrollLeft = Math.max(0, x - MARGIN);
  }
}
