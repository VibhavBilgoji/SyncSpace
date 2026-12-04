import { expect, test, type Page } from "@playwright/test";
import { addMember, ownerWorkspace, signUp } from "./helpers";

// Syntax highlighting in code blocks: what one person types or picks, the others see coloured; the
// coloured copy sits exactly under the textarea; long lines scroll instead of wrapping.
const box = (page: Page) => page.getByLabel("code block");
const layer = (page: Page) => page.locator("[data-code-highlight]");
const scroller = (page: Page) => page.locator("[data-code-scroll]");
const picker = (page: Page) => page.getByLabel("Code language");

/** The textarea and the coloured copy must be the same box with the same text metrics. */
async function aligned(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const pre = document.querySelector<HTMLElement>("[data-code-highlight]")!;
        const area = pre.parentElement!.querySelector("textarea")!;
        const a = pre.getBoundingClientRect();
        const b = area.getBoundingClientRect();
        const off = ["x", "y", "width", "height"].filter(
          (k) => Math.abs((a as never)[k] - (b as never)[k]) > 0.5,
        );
        const style = (e: Element) => {
          const s = getComputedStyle(e);
          return [s.fontFamily, s.fontSize, s.lineHeight, s.letterSpacing, s.tabSize, s.paddingTop,
            s.paddingLeft, s.whiteSpace, s.fontWeight].join("|");
        };
        // The textarea never scrolls by itself: that would shift its text off the colours.
        return { off, sameStyle: style(pre) === style(area), inner: area.scrollLeft + area.scrollTop };
      }),
    )
    .toEqual({ off: [], sameStyle: true, inner: 0 });
}

test("two people write highlighted code together, and a viewer only reads it", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const { owner, workspaceId } = await ownerWorkspace(browser);
  const editor = await signUp(browser, "editor");
  const viewer = await signUp(browser, "viewer");
  await addMember(owner.context, workspaceId, editor.email, "EDITOR");
  await addMember(owner.context, workspaceId, viewer.email, "VIEWER");

  const a = owner.page;
  const b = editor.page;
  await a.getByRole("button", { name: "Create document" }).click();
  await a.getByLabel("Title").fill("Snippets");
  await a.getByRole("dialog").getByRole("button", { name: "Create document" }).click();
  await a.waitForURL(/\/docs\/[0-9a-f]{24}$/);
  const docUrl = a.url();

  // A paragraph becomes a code block through the slash menu, and keeps the focus.
  const paragraph = a.getByLabel("paragraph block").first();
  await paragraph.click();
  await paragraph.pressSequentially("/code");
  await paragraph.press("Enter");
  await expect(box(a)).toBeFocused();
  await picker(a).selectOption("python");
  await box(a).click();
  await box(a).pressSequentially("def greet(name):");
  await box(a).press("Enter");
  await box(a).pressSequentially('return f"hi {name}"  # wave');

  const code = 'def greet(name):\n    return f"hi {name}"  # wave';
  await expect(box(a)).toHaveValue(code);

  await b.goto(docUrl);
  await expect(box(b)).toHaveValue(code);
  await expect(picker(b)).toHaveValue("python");
  for (const page of [a, b]) {
    await expect(layer(page).locator(".token.keyword", { hasText: "def" })).toBeVisible();
    await expect(layer(page).locator(".token.function", { hasText: "greet" })).toBeVisible();
    await expect(layer(page).locator(".token.comment", { hasText: "# wave" })).toBeVisible();
    await aligned(page);
  }
  const color = (selector: string) =>
    layer(b).locator(selector).first().evaluate((e) => getComputedStyle(e).color);
  expect(await color(".token.keyword")).not.toBe(await color(".token.comment"));

  // Typing in the middle of a line keeps the caret there, and the others get exactly that edit.
  await box(a).press("Control+Home");
  for (let i = 0; i < 4; i += 1) await box(a).press("ArrowRight");
  await box(a).pressSequentially("xx");
  await expect(box(b)).toHaveValue(code.replace("def ", "def xx"));
  expect(await box(a).evaluate((e: HTMLTextAreaElement) => e.selectionStart)).toBe(6);
  await box(a).press("Control+z");
  await expect(box(a)).toBeFocused();

  // Editor keys, as in VS Code, in a real browser; the others get the same text.
  const keys = "if ready:\n    go()";
  await box(a).fill("");
  await box(a).click();
  await box(a).pressSequentially("if ready:");
  await box(a).press("Enter");
  await box(a).pressSequentially("go()");
  await expect(box(a)).toHaveValue(keys);
  await box(a).press("Control+a");
  await box(a).press("Tab");
  await expect(box(a)).toHaveValue("    if ready:\n        go()");
  await expect(box(a)).toBeFocused();
  await expect(box(b)).toHaveValue("    if ready:\n        go()");
  await box(a).press("Shift+Tab");
  await expect(box(a)).toHaveValue(keys);
  await box(a).press("Control+End");
  await box(a).press("Tab");
  await expect(box(a)).toHaveValue(`${keys}    `);
  // The browser's own undo knows about it.
  await box(a).press("Control+z");
  await expect(box(a)).toHaveValue(keys);
  await expect(box(b)).toHaveValue(keys);
  // Escape, then Tab, leaves the block: the keyboard is never trapped.
  await box(a).press("Escape");
  await box(a).press("Tab");
  await expect(box(a)).not.toBeFocused();
  await expect(box(a)).toHaveValue(keys);
  await box(a).click();

  // The language changes for everyone.
  await picker(a).selectOption("sql");
  await expect(picker(b)).toHaveValue("sql");
  await box(a).fill("SELECT name FROM users WHERE id = 1 -- who");
  await expect(layer(b).locator(".token.keyword", { hasText: "SELECT" })).toBeVisible();

  // A long line scrolls sideways instead of wrapping, and the caret stays in view.
  const long = `SELECT ${Array.from({ length: 40 }, (_, i) => `column_${i}`).join(", ")} FROM t`;
  await box(a).fill("");
  await box(a).click();
  await box(a).pressSequentially(long.slice(0, 120));
  await box(a).fill(long);
  await box(a).press("End");
  await expect.poll(() => scroller(a).evaluate((e) => e.scrollWidth - e.clientWidth)).toBeGreaterThan(200);
  await expect.poll(() => scroller(a).evaluate((e) => e.scrollLeft)).toBeGreaterThan(200);
  expect((await box(a).boundingBox())!.height).toBeLessThan(60);
  await aligned(a);
  expect(await a.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await box(a).press("Home");
  await expect.poll(() => scroller(a).evaluate((e) => e.scrollLeft)).toBeLessThan(5);

  // The other person's caret is drawn on the right character of the unwrapped line.
  for (let i = 0; i < 20; i += 1) await box(a).press("ArrowRight");
  const caret = b.locator("[data-remote-cursor] [data-cursor-caret]");
  const expected = () =>
    box(b).evaluate((area: HTMLTextAreaElement) => {
      const context = document.createElement("canvas").getContext("2d")!;
      const s = getComputedStyle(area);
      context.font = `${s.fontSize} ${s.fontFamily}`;
      return area.getBoundingClientRect().x + parseFloat(s.paddingLeft) + context.measureText(area.value.slice(0, 20)).width;
    });
  await expect
    .poll(async () => Math.abs(((await caret.boundingBox())?.x ?? -1000) - (await expected())))
    .toBeLessThan(3);

  // A viewer sees the colours, cannot pick a language, and nothing they do changes anything.
  const v = viewer.page;
  await v.goto(docUrl);
  await expect(box(v)).toHaveValue(long);
  await expect(layer(v).locator(".token.keyword", { hasText: "SELECT" })).toBeVisible();
  await expect(picker(v)).toBeDisabled();
  await expect(box(v)).toHaveAttribute("readonly", "");
  await box(v).click({ force: true });
  await v.keyboard.type("forged");
  await expect(box(a)).toHaveValue(long);

  // Reloading shows the stored language and text.
  await b.reload();
  await expect(picker(b)).toHaveValue("sql");
  await expect(box(b)).toHaveValue(long);

  for (const user of [owner, editor, viewer]) await user.context.close();
});
