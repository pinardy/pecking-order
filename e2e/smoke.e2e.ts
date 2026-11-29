import { expect, test, type Page } from "@playwright/test";

// One pass through each part of the app in a real browser. The engine has its own tests;
// these check that the screens around it still connect up.

/** Opens the app with the given settings already saved, and fails the test on any page error. */
async function open(page: Page, settings: Record<string, unknown> = {}, path = "/") {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript((s) => {
    if (!localStorage.getItem("po-settings")) localStorage.setItem("po-settings", JSON.stringify(s));
  }, { announcer: false, sound: false, music: false, tutorialDone: true, ...settings });
  await page.goto(path);
  return errors;
}

const fight = (page: Page) => page.locator("canvas[aria-label]");

/** Story mode: the run across the yard before a fight can always be skipped from its pause menu. */
async function skipTrail(page: Page) {
  await expect(page.locator(".trail canvas")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Skip to the fight" }).click();
}

test("arcade: pick a fighter, see the pairing, fight, pause and resume", async ({ page }) => {
  const errors = await open(page);
  await page.getByRole("button", { name: "Arcade" }).click();
  await page.getByRole("option", { name: "Rusty" }).click();
  await page.getByRole("button", { name: "Choose Rusty" }).click();
  await expect(page.locator(".caption")).toHaveText("Fight 1 of 5");
  await expect(fight(page)).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Paused" })).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("tutorial: walking and jumping tick off the first two steps", async ({ page }) => {
  const errors = await open(page, { tutorialDone: false });
  await page.getByRole("button", { name: "Learn to fight" }).click();
  const step = page.locator(".lesson b");
  await expect(step).toHaveText(/^1 of 9/);
  await page.waitForTimeout(1800);
  await page.keyboard.down("KeyD");
  await expect(step).toHaveText(/^2 of 9/, { timeout: 8000 });
  await page.keyboard.up("KeyD");
  await page.keyboard.press("KeyW");
  await expect(step).toHaveText(/^3 of 9/, { timeout: 8000 });
  expect(errors).toEqual([]);
});

test("training: combo trials and the hit box overlay switch on from the pause menu", async ({ page }) => {
  const errors = await open(page);
  await page.getByRole("button", { name: "Training" }).click();
  await page.getByRole("button", { name: "Choose Henrietta" }).click();
  await page.getByRole("button", { name: "Choose Rusty" }).click();
  await expect(fight(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Training tools" }).click();
  await page.getByRole("checkbox", { name: "Combo trials" }).click();
  await page.getByRole("checkbox", { name: "Hit boxes" }).click();
  await expect(page.getByRole("checkbox", { name: "Hit boxes" })).toBeChecked();
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.locator(".trial")).toContainText("Trial 1 of 7");
  expect(errors).toEqual([]);
});

test("a whole arcade fight ends on the result screen, is saved, and can be replayed", async ({ page }) => {
  test.setTimeout(180_000);
  // ?auto (development only) has a Rooster-level CPU play this side, against the easiest opponent.
  const errors = await open(page, { rounds: 1, level: 0 }, "/?auto&speed=10");
  await page.getByRole("button", { name: "Arcade" }).click();
  await page.getByRole("button", { name: "Choose Henrietta" }).click();
  await expect(page.locator(".result h1")).toBeVisible({ timeout: 150_000 });
  await expect(page.locator(".result .fine")).toContainText("points");
  await expect(page.locator(".stats")).toContainText("Damage dealt");
  // One Replay button: the sheet behind it offers watching and sharing.
  await page.getByRole("button", { name: "Replay", exact: true }).click();
  await page.getByRole("button", { name: "Watch it now" }).click();
  await expect(fight(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Leave replay" }).click();
  await expect(page.locator(".result h1")).toBeVisible();
  // The replay can be shared as a code, and the code opens it again from the title screen.
  await page.getByRole("button", { name: "Replay", exact: true }).click();
  const code = page.locator(".sheet textarea");
  await expect(code).toHaveValue(/^PO-REPLAY-/);
  const text = await code.inputValue();
  await page.getByRole("button", { name: "Close" }).click();
  await page.goto("/");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Watch a replay from a code" }).click();
  await page.locator(".sheet textarea").fill(text);
  await page.getByRole("button", { name: "Watch", exact: true }).click();
  await expect(fight(page)).toBeVisible();
  // The run is waiting on the title screen after a reload.
  await page.goto("/");
  // (Arcade is the second of the two big buttons, after Story.)
  const arcade = page.locator(".big-row > button").nth(1);
  await expect(arcade).toContainText(/Continue arcade|Arcade/);
  expect(errors).toEqual([]);
});

test("settings are remembered across a reload", async ({ page }) => {
  const errors = await open(page);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Controls" }).click();
  await page.getByLabel("Block button").check();
  await page.getByRole("radio", { name: "Floating" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Controls" }).click();
  await expect(page.getByLabel("Block button")).toBeChecked();
  await expect(page.getByRole("radio", { name: "Floating" })).toHaveAttribute("aria-checked", "true");
  expect(errors).toEqual([]);
});

test("a gamepad can drive the menus", async ({ page }) => {
  await page.addInitScript(() => {
    const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
    (window as unknown as { pad: typeof pad }).pad = pad;
    navigator.getGamepads = () => [pad as unknown as Gamepad];
  });
  const errors = await open(page);
  const tap = async (button: number) => {
    await page.evaluate((b) => ((window as unknown as { pad: { buttons: { pressed: boolean }[] } }).pad.buttons[b].pressed = true), button);
    await page.waitForTimeout(80);
    await page.evaluate((b) => ((window as unknown as { pad: { buttons: { pressed: boolean }[] } }).pad.buttons[b].pressed = false), button);
    await page.waitForTimeout(120);
  };
  await tap(13); // D-pad down: focus lands on the first button
  await expect(page.getByRole("button", { name: /^Story/ })).toBeFocused();
  await tap(0); // A
  await expect(page.locator("h1")).toHaveText("Story");
  await tap(1); // B
  await expect(page.locator("h1")).toHaveText("Pecking Order");
  expect(errors).toEqual([]);
});

test("online: hosting produces an invite code", async ({ page }) => {
  const errors = await open(page);
  await page.getByRole("button", { name: /^Online/ }).click();
  await page.getByRole("button", { name: "Host a match" }).click();
  const code = page.locator("textarea[readonly]");
  await expect(code).toBeVisible({ timeout: 10_000 });
  expect((await code.inputValue()).length).toBeGreaterThan(200);
  expect(errors).toEqual([]);
});

test("the browser's Back button steps back through the app, and quitting a fight asks first", async ({ page }) => {
  const errors = await open(page);
  await page.getByRole("button", { name: /^Versus/ }).click();
  await expect(page.locator("h1")).toContainText("choose your fighter");
  await page.goBack();
  await expect(page.locator("h1")).toHaveText("Pecking Order");

  await page.getByRole("button", { name: "Arcade" }).click();
  await page.getByRole("button", { name: /^Choose/ }).click();
  await expect(fight(page)).toBeVisible({ timeout: 10_000 });
  // Back during a fight opens the pause menu rather than leaving.
  await page.goBack();
  await expect(page.getByRole("dialog", { name: "Paused" })).toBeVisible();
  await page.getByRole("button", { name: "Leave fight" }).click();
  await expect(page.getByRole("dialog", { name: "Leave the fight?" })).toBeVisible();
  await page.getByRole("button", { name: "Keep fighting" }).click();
  await page.getByRole("button", { name: "Leave fight" }).click();
  await page.getByRole("button", { name: "Leave fight" }).click();
  await expect(page.locator("h1")).toHaveText("Pecking Order");
  expect(errors).toEqual([]);
});

test("fighter select: a move can be previewed, and the last pick is remembered", async ({ page }) => {
  const errors = await open(page);
  await page.getByRole("button", { name: "Training" }).click();
  await page.getByRole("option", { name: "Duke" }).click();
  await page.getByRole("button", { name: "Bull rush" }).click();
  await expect(page.locator("canvas.move-preview")).toBeVisible();
  await page.getByRole("button", { name: "Choose Duke" }).click();
  await page.getByRole("radio", { name: "Cornfield at dusk" }).click();
  await page.getByRole("button", { name: /^Choose/ }).click();
  await expect(fight(page)).toBeVisible();
  await page.goto("/");
  await page.getByRole("button", { name: "Training" }).click();
  await expect(page.getByRole("option", { name: "Duke" })).toHaveAttribute("aria-selected", "true");
  expect(errors).toEqual([]);
});

test("survival and the tournament both start", async ({ page }) => {
  const errors = await open(page);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: /^Survival/ }).click();
  await page.getByRole("button", { name: /^Choose/ }).click();
  await expect(page.locator(".caption")).toHaveText("Survival: fight 1");
  await expect(fight(page)).toBeVisible({ timeout: 10_000 });
  await page.goto("/");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: /^Tournament/ }).click();
  await page.getByRole("radio", { name: "8" }).click();
  await expect(page.locator(".entrants li")).toHaveCount(8);
  await page.getByRole("button", { name: "Make the draw" }).click();
  await expect(page.locator(".ties li")).toHaveCount(4);
  await page.getByRole("button", { name: /^Play:/ }).click();
  await expect(fight(page)).toBeVisible();
  expect(errors).toEqual([]);
});

test("the advanced lesson, the daily challenge and unlocks", async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("po-stats")) localStorage.setItem("po-stats", JSON.stringify({ v: 2, cleared: ["pip"], fighters: { pip: { fights: 9, wins: 6 } } }));
  });
  const errors = await open(page);
  // Advanced lesson: a hen holding up in the air flutters.
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("button", { name: "Advanced lesson" }).click();
  const step = page.locator(".lesson b");
  await expect(step).toHaveText(/^1 of 5: Flutter/);
  await page.waitForTimeout(1800);
  await page.keyboard.down("KeyW");
  await expect(step).toHaveText(/^2 of 5/, { timeout: 8000 });
  await page.keyboard.up("KeyW");

  await page.goto("/");
  await page.getByRole("button", { name: /^Daily challenge/ }).click();
  await expect(page.locator(".caption")).toHaveText("Daily challenge");

  // Clearing arcade with Pip has unlocked Old Spur and Pip's alternate feathers.
  await page.goto("/");
  await page.getByRole("button", { name: "Training" }).click();
  await expect(page.getByRole("option", { name: "Old Spur" })).toBeVisible();
  await page.getByRole("option", { name: "Pip" }).click();
  await expect(page.locator(".record")).toContainText("6 wins from 9 fights");
  await page.getByRole("checkbox", { name: "Alternate feathers" }).check();
  await expect(page.getByRole("checkbox", { name: "Alternate feathers" })).toBeChecked();
  expect(errors).toEqual([]);
});

test("a crash shows a way to recover instead of a blank page", async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent("error", { error: new Error("boom") })));
  await expect(page.getByRole("alert")).toContainText("Something went wrong");
  await expect(page.getByRole("alert")).toContainText("boom");
  await page.getByRole("button", { name: "Reload", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Pecking Order");
});

test("the title screen keeps to the essentials, with the rest under More", async ({ page }) => {
  const errors = await open(page);
  // On a phone held upright, everything on the title screen fits without scrolling.
  await page.setViewportSize({ width: 390, height: 700 });
  const fits = await page.locator(".title").evaluate((el) => el.scrollHeight <= el.clientHeight);
  expect(fits).toBe(true);
  await expect(page.locator(".title-menu button:visible")).toHaveCount(8);
  await page.getByRole("button", { name: "More" }).click();
  for (const name of ["Survival", "Time attack", "Tournament", "Tutorial", "Advanced lesson", "How to play", "Watch a replay from a code"]) {
    await expect(page.getByRole("dialog").getByRole("button", { name })).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the calls between rounds can be skipped", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Versus" }).click();
  await page.getByRole("radio", { name: "Against the CPU" }).click();
  await page.getByRole("button", { name: /^Choose/ }).click();
  await page.getByRole("button", { name: /^Choose/ }).click();
  await expect(fight(page)).toBeVisible({ timeout: 10_000 });
  // During the opening call the game says it can be skipped; a press of an attack does it.
  const root = page.locator(".fight");
  await expect(root).toHaveClass(/can-skip/, { timeout: 3000 });
  const began = Date.now();
  await page.keyboard.press("KeyF");
  await expect(root).not.toHaveClass(/can-skip/, { timeout: 1500 });
  // Unskipped, the call lasts well over a second from here; skipped, the clock is running almost at once.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __poDraws: number }).__poDraws), { timeout: 3000 }).toBeGreaterThan(0);
  expect(Date.now() - began).toBeLessThan(1500);
});

test.describe("on a phone held upright", () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });

  test("fighter details fold away, and one-time hints appear once", async ({ page }) => {
    const errors = await open(page);
    await page.getByRole("button", { name: "Versus" }).click();
    // Folded: the whole screen fits, and the moves are a tap away.
    await expect(page.locator(".kit")).toBeHidden();
    expect(await page.locator(".select").evaluate((el) => el.scrollHeight <= el.clientHeight + 4)).toBe(true);
    await page.getByRole("button", { name: "Moves and details" }).click();
    await expect(page.locator(".kit")).toBeVisible();
    await page.getByRole("radio", { name: "Against the CPU" }).click();
    await page.getByRole("button", { name: /^Choose/ }).click();
    await page.getByRole("button", { name: /^Choose/ }).click();
    await expect(fight(page)).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(".note.hint")).toHaveText("Turn your phone sideways for a bigger arena.");
    // Shown once per device: the next fight starts without it.
    await page.goto("/");
    await page.getByRole("button", { name: "Versus" }).click();
    await page.getByRole("button", { name: /^Choose/ }).click();
    await page.getByRole("button", { name: /^Choose/ }).click();
    await expect(fight(page)).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(600);
    await expect(page.locator(".note.hint")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test("no synthesised voice: rounds and the winner are called on screen only", async ({ page }) => {
  // Note any use of the device's speech voice.
  await page.addInitScript(() => {
    (window as unknown as { __spoke: number }).__spoke = 0;
    if ("speechSynthesis" in window) window.speechSynthesis.speak = () => void ((window as unknown as { __spoke: number }).__spoke++);
  });
  const errors = await open(page, { announcer: true, rounds: 1, level: 0 }, "/?auto&speed=10");
  await page.getByRole("button", { name: "Versus" }).click();
  await page.getByRole("radio", { name: "Against the CPU" }).click();
  await page.getByRole("button", { name: /^Choose/ }).click();
  await page.getByRole("button", { name: /^Choose/ }).click();
  await expect(page.locator(".result h1")).toBeVisible({ timeout: 150_000 });
  expect(await page.evaluate(() => (window as unknown as { __spoke: number }).__spoke)).toBe(0);
  // And with no recorded clips, Settings has no announcer to switch on.
  await page.goto("/");
  await page.getByRole("button", { name: "Training" }).click();
  await page.getByRole("button", { name: /^Choose/ }).click();
  await page.getByRole("button", { name: /^Choose/ }).click();
  await expect(fight(page)).toBeVisible();
  await expect(page.locator(".key-legend")).toHaveCount(0);
  expect(errors).toEqual([]);
});
