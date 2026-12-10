import { expect, test } from "@playwright/test";

test.describe("Public landing, quote calculator, and auth pages", () => {
  test("landing page renders and quote calculator fetches live pooled quote", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const quoteSection = page.locator("#quote");
    await quoteSection.scrollIntoViewIfNeeded();
    await expect(page.getByText("Market Rate (FTL)")).toBeVisible();
    await expect(page.getByText("BackHaulX Pooled")).toBeVisible();

    const recalcBtn = page.getByRole("button", { name: /Recalculate Pooled Quote/i });
    const [quoteRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/v1/consignments/quote") && r.request().method() === "POST"),
      recalcBtn.click(),
    ]);
    expect(quoteRes.status()).toBe(200);
    const quoteBody = await quoteRes.json();
    expect(quoteBody.market_rate_inr).toBeGreaterThan(quoteBody.pooled_rate_inr);
    expect(pageErrors).toEqual([]);
  });

  test("login and register pages render role tabs without runtime errors", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/login");
    await expect(page.getByRole("heading", { name: /Send goods/i })).toBeVisible();
    await page.getByRole("tab", { name: /I drive a truck/i }).click();
    await expect(page.getByRole("heading", { name: /Drive and earn/i })).toBeVisible();

    await page.goto("/login?as=staff");
    await expect(page.getByRole("heading", { name: /Staff sign in/i })).toBeVisible();

    await page.goto("/register");
    await expect(page.getByRole("heading", { name: /Create your account/i })).toBeVisible();
    expect(pageErrors).toEqual([]);
  });
});
