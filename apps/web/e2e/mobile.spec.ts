import { expect, test, type Page } from "@playwright/test";
import { newUser, openLobby, pair } from "./helpers";

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test("smartphone: navigation, layouts and touch controls", async ({ browser }) => {
  const A = await newUser(browser, "Alice");
  const B = await newUser(browser, "Bob");
  await pair(A.page, B.page);
  const a = A.page;
  for (const path of ["/", "/play", "/world", "/compete", "/duo", "/me"]) {
    await a.goto(path);
    await expect(a.getByRole("navigation", { name: "Navigation principale" }).last()).toBeVisible();
    await noHorizontalScroll(a);
  }
  await openLobby(a, "color-clash", "En direct à deux");
  await B.page.goto("/");
  await B.page.getByRole("link", { name: /t'invite à Color Clash/ }).click();
  await a.getByRole("button", { name: "Je suis prêt·e" }).click();
  await B.page.getByRole("button", { name: "Je suis prêt·e" }).click();
  await expect(a.getByRole("button", { name: "Abandonner" })).toBeVisible({ timeout: 15_000 });
  await noHorizontalScroll(a);
  await a.waitForTimeout(3500);
  await a.getByRole("button", { name: /bas/i }).first().tap();
  await a.getByRole("button", { name: "Abandonner" }).tap();
  await a.getByRole("dialog").getByRole("button", { name: "Abandonner" }).tap();
  await expect(B.page.getByText("Victoire !")).toBeVisible();
});
