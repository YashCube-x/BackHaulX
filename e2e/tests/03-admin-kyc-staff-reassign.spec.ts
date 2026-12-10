import { expect, test } from "@playwright/test";

test.describe("Admin Control Tower operations (Staff, KYC, Reassign)", () => {
  test("admin creates staff account, rejects and verifies driver KYC, and releases/reassigns consignment", async ({
    page,
  }) => {
    const suffix = Date.now().toString().slice(-6);

    await page.goto("/login?as=staff");
    await page.getByPlaceholder("Phone or email").fill("admin@backhaulx.in");
    await page.getByPlaceholder("Password").fill("BackHaulX@2026");
    await page.getByRole("button", { name: /Sign in/i }).click();
    await page.waitForURL("**/admin");

    // 1. Create a HUB_STAFF account on /admin/staff
    await page.goto("/admin/staff");
    await page.getByPlaceholder("Full name").fill(`QA Hub Staff ${suffix}`);
    await page.getByPlaceholder("Phone (+91 ...)").fill(`+91 91234 ${suffix}`);
    await page.getByPlaceholder("Email").fill(`qa.hub.${suffix}@backhaulx.in`);
    await page.getByPlaceholder("Password (min 6)").fill("BackHaulX@2026");
    await page.getByLabel("Account role").selectOption("HUB_STAFF");
    await page.getByRole("button", { name: /Create account/i }).click();
    await expect(page.getByRole("status")).toContainText(`Created HUB_STAFF account`);

    // 2. Reject then re-verify driver KYC on /admin/driver-kyc
    await page.goto("/admin/driver-kyc");
    await expect(page.getByText("Rajesh Kumar").first()).toBeVisible();
    await page.getByRole("button", { name: /^Reject$/i }).first().click();
    await expect(page.getByRole("status")).toContainText("KYC updated to REJECTED");
    await page.getByRole("button", { name: /^Verify$/i }).first().click();
    await expect(page.getByRole("status")).toContainText("KYC updated to VERIFIED");

    // 3. Release a mutable consignment on /admin
    await page.goto("/admin");
    const firstMutableRow = page.locator("select[aria-label^='Target trip for consignment']").first();
    await expect(firstMutableRow).toBeVisible();
    await firstMutableRow.selectOption("");
    await firstMutableRow.locator("..").getByRole("button", { name: /Apply/i }).click();
    await expect(page.getByRole("status")).toContainText("released back to CREATED");
  });
});
