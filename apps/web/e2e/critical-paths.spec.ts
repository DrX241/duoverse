import { expect, test } from "@playwright/test";
import { newUser, openLobby, pair } from "./helpers";

/**
 * Critical paths of the MVP acceptance criteria, played by two distinct users
 * in two isolated browser contexts (= two devices).
 */
test.describe.configure({ mode: "serial" });

test("two users pair, play the four MVP games and share their world", async ({ browser }) => {
  const A = await newUser(browser, "Alice");
  const B = await newUser(browser, "Bob");
  const a = A.page;
  const b = B.page;

  // ── Criteria 1-3: accounts, pairing by code/link, shared duo space ──
  await pair(a, b);
  await b.goto("/duo");
  await expect(b.getByRole("heading", { name: /Alice & Bob/ })).toBeVisible();
  await expect(b.getByText("150", { exact: true })).toBeVisible();

  // ── Ordres secrets: asynchronous, secret orders, persistence after closing the app ──
  const hoUrl = await openLobby(a, "hidden-orders", "Jouer à votre rythme");
  await a.getByRole("button", { name: "Je suis prêt·e" }).click();
  await a.close(); // A "closes the app"

  await b.goto("/");
  await b.getByRole("link", { name: /t'invite à Ordres secrets/ }).click();
  await expect(b).toHaveURL(hoUrl);
  await b.getByRole("button", { name: "Je suis prêt·e" }).click();
  await expect(b.getByRole("button", { name: "Envoyer mes ordres secrets" })).toBeVisible();
  await b.getByRole("button", { name: "Envoyer mes ordres secrets" }).click();
  await expect(b.getByText(/ordres envoyés/i).first()).toBeVisible();

  // A comes back later: the game is still there, B has submitted, A plays.
  const a2 = await A.context.newPage();
  await a2.goto(hoUrl);
  await expect(a2.getByText(/Tour 1/).first()).toBeVisible();
  await a2.getByRole("button", { name: "Envoyer mes ordres secrets" }).click();
  // Round resolved for both, synchronized in realtime.
  await expect(b.getByText(/Tour 2/).first()).toBeVisible();
  await b.reload(); // reconnection restores the state
  await expect(b.getByText(/Tour 2/).first()).toBeVisible();
  await a2.getByRole("button", { name: "Abandonner" }).click();
  await a2.getByRole("dialog").getByRole("button", { name: "Abandonner" }).click();
  await expect(a2.getByText("Fin de partie")).toBeVisible();
  await expect(b.getByText("Victoire !")).toBeVisible();
  await expect(b.getByText(/étincelles/).first()).toBeVisible();

  // ── Choc des couleurs: realtime, both connected, countdown, live sync ──
  await openLobby(a2, "color-clash", "Jouer en direct");
  await b.goto("/");
  await b.getByRole("link", { name: /t'invite à Choc des couleurs/ }).click();
  await a2.getByRole("button", { name: "Je suis prêt·e" }).click();
  await b.getByRole("button", { name: "Je suis prêt·e" }).click();
  await expect(a2.getByText("La partie commence")).toBeVisible();
  await expect(a2.getByRole("button", { name: "Abandonner" })).toBeVisible({ timeout: 15_000 });
  await a2.waitForTimeout(3500); // in-game countdown
  await a2.keyboard.press("ArrowDown");
  await a2.waitForTimeout(1500);
  await b.getByRole("button", { name: "Abandonner" }).click();
  await b.getByRole("dialog").getByRole("button", { name: "Abandonner" }).click();
  await expect(a2.getByText("Victoire !")).toBeVisible();

  // ── Guide-moi: asymmetric roles, each player only sees what its role allows ──
  await openLobby(a2, "blind-and-guide", "Jouer en direct");
  await b.goto("/");
  await b.getByRole("link", { name: /t'invite à Guide-moi/ }).click();
  await b.getByRole("radio", { name: /Guide/ }).click();
  await a2.getByRole("button", { name: "Je suis prêt·e" }).click();
  await b.getByRole("button", { name: "Je suis prêt·e" }).click();
  await expect(a2.getByText(/Tu ne vois que ce qui t'entoure/)).toBeVisible({ timeout: 15_000 });
  await expect(b.getByText(/Tu vois tout, mais tu ne peux pas bouger/)).toBeVisible();
  await a2.getByRole("button", { name: "Abandonner" }).click();
  await a2.getByRole("dialog").getByRole("button", { name: "Abandonner" }).click();
  await expect(b.getByText(/Mission échouée/)).toBeVisible();

  // ── Enquête à deux: separate dossiers + shared board ──
  await openLobby(a2, "detective-agency", "Jouer à votre rythme");
  await a2.getByRole("button", { name: "Je suis prêt·e" }).click();
  await b.goto("/");
  await b.getByRole("link", { name: /t'invite à Enquête à deux/ }).click();
  await b.getByRole("button", { name: "Je suis prêt·e" }).click();
  await expect(b.getByText(/Phare de Kerbrume/i).first()).toBeVisible();
  const note = `Indice partagé ${Date.now()}`;
  await b.getByLabel("Ajouter une note pour ton duo").fill(note);
  await b.getByRole("button", { name: "Épingler la note" }).click();
  await expect(b.getByRole("list", { name: "Notes et documents partagés" }).getByText(note)).toBeVisible();
  await a2.reload();
  await expect(a2.getByRole("list", { name: "Notes et documents partagés" }).getByText(note)).toBeVisible();

  // ── Duo World: étincelles spent server-side, world synchronized between both accounts ──
  await a2.goto("/world");
  await b.goto("/world");
  await a2.getByRole("button", { name: "Placer" }).first().click();
  await a2.getByRole("gridcell", { name: /Terrain libre, case 6-5/ }).click();
  await expect(b.getByRole("gridcell", { name: /^Arbre, case 6-5/ })).toBeVisible();

  await A.context.close();
  await B.context.close();
});

test("a non-member cannot open a duo session", async ({ browser }) => {
  const A = await newUser(browser, "Alice");
  const B = await newUser(browser, "Bob");
  await pair(A.page, B.page);
  const url = await openLobby(A.page, "color-clash", "Jouer en direct");
  const E = await newUser(browser, "Eve");
  await E.page.goto(url);
  await expect(E.page.getByText(/ne participes pas/)).toBeVisible();
});
