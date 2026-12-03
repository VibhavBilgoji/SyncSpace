import { expect, test, type Page } from "@playwright/test";
import { ownerWithDocument } from "./helpers";

// The demo runs two windows side by side (960 px) and on small laptops (1366 px): nothing may
// scroll sideways, and the five board columns must all be on screen.
const noSidewaysScroll = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() => {
        const wide = [...document.querySelectorAll("div")].filter(
          (el) => getComputedStyle(el).overflowX === "auto" && el.scrollWidth > el.clientWidth + 2,
        );
        const root = document.documentElement;
        return wide.length + (root.scrollWidth > root.clientWidth ? 1 : 0);
      }),
    )
    .toBe(0);

for (const width of [960, 1366]) {
  test(`board and document fit a ${width} px window`, async ({ browser }) => {
    const { owner, slug, docUrl } = await ownerWithDocument(browser, "A rather long document title");
    const page = owner.page;
    await page.setViewportSize({ width, height: 800 });

    await page.goto(docUrl);
    const block = page.getByLabel("paragraph block").first();
    await block.click();
    await block.pressSequentially(
      "A sentence long enough to wrap onto several lines when the history panel takes its share of the window away from the text column.",
    );
    await page.getByRole("button", { name: "Version History" }).click();
    await expect(page.getByRole("heading", { name: "Version History" })).toBeVisible();
    await noSidewaysScroll(page);
    // The block grew with the narrower column: none of its text is hidden.
    await expect
      .poll(() => block.evaluate((el) => el.scrollHeight - el.clientHeight))
      .toBeLessThanOrEqual(1);

    await page.goto(`/w/${slug}/boards`);
    await page.getByRole("button", { name: "Create board" }).first().click();
    await page.getByRole("dialog").getByLabel("Name").fill("Sprint");
    await page.getByRole("dialog").getByRole("button", { name: "Create board" }).click();
    await page.waitForURL(/\/boards\/[0-9a-f]{24}$/);
    for (const column of ["Backlog", "To do", "In progress", "Review", "Done"]) {
      const box = await page.getByRole("region", { name: column }).boundingBox();
      expect(box, column).not.toBeNull();
      expect(box!.x + box!.width, column).toBeLessThanOrEqual(width);
    }
    await noSidewaysScroll(page);

    // On to the documents list; in the narrow window the sidebar is a drawer.
    if (width < 1100) await page.getByRole("button", { name: "Open navigation" }).click();
    await page.getByRole("link", { name: "All documents" }).click();
    await expect(page).toHaveURL(`/w/${slug}/docs`);
    await expect(page.getByRole("heading", { level: 1, name: "Documents" })).toBeVisible();
    if (width < 1100) {
      await expect(page.getByRole("navigation", { name: "Workspace" })).toHaveCount(0);
    }
    // No socket on the documents list, so no connection pill.
    await expect(page.getByText(/Connected \(WebSocket\)|Connecting\.\.\.|^Live$/)).toHaveCount(0);
    await owner.context.close();
  });
}
