import { expect, test } from "@playwright/test";

const ONE_BY_ONE_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8100";

test.describe("End-to-end BackHaulX corridor workflow (Shipper -> Admin -> Driver -> Tracking)", () => {
  test("quote -> book consignment -> admin views -> driver accepts/delivers -> earnings -> tracking", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const loadTitle = `E2E Footwear Pallets ${Date.now()}`;
    let createdId = 0;
    let trackingCode = "";
    let pickupOtp = "";
    let deliveryOtp = "";

    // 1. Shipper books a new load
    const shipperCtx = await browser.newContext();
    const shipperPage = await shipperCtx.newPage();
    await shipperPage.goto("/login");
    await shipperPage.getByPlaceholder("Phone or email").fill("dispatch@agrafootwear.in");
    await shipperPage.getByPlaceholder("Password").fill("BackHaulX@2026");
    await shipperPage.getByRole("button", { name: /Sign in/i }).click();
    await shipperPage.waitForURL("**/shipper");

    await shipperPage.locator("#consignment-title").fill(loadTitle);
    await shipperPage.locator("#consignment-weight").fill("750");

    const [createRes] = await Promise.all([
      shipperPage.waitForResponse(
        (r) => r.url().endsWith("/api/v1/consignments") && r.request().method() === "POST"
      ),
      shipperPage.getByRole("button", { name: /Post load/i }).click(),
    ]);
    expect(createRes.status()).toBe(201);
    const createdJson = await createRes.json();
    createdId = createdJson.id;
    trackingCode = createdJson.tracking_code;
    pickupOtp = createdJson.pickup_otp;
    deliveryOtp = createdJson.delivery_otp;
    expect(createdId).toBeGreaterThan(0);
    expect(trackingCode).toMatch(/^BHX-[A-Z0-9]+$/);
    expect(pickupOtp).toMatch(/^\d{4}$/);
    expect(deliveryOtp).toMatch(/^\d{4}$/);

    await expect(shipperPage.getByText(loadTitle).first()).toBeVisible();

    // 2. Admin verifies consignment appears on /admin and inspects /admin/trips, /admin/driver-kyc, /admin/staff
    const adminCtx = await browser.newContext();
    const adminPage = await adminCtx.newPage();
    await adminPage.goto("/login?as=staff");
    await adminPage.getByPlaceholder("Phone or email").fill("admin@backhaulx.in");
    await adminPage.getByPlaceholder("Password").fill("BackHaulX@2026");
    await adminPage.getByRole("button", { name: /Sign in/i }).click();
    await adminPage.waitForURL("**/admin");

    await expect(adminPage.getByText(loadTitle).first()).toBeVisible();

    await adminPage.goto("/admin/driver-kyc");
    await expect(adminPage.getByRole("heading", { name: "Driver KYC", exact: true })).toBeVisible();
    await expect(adminPage.getByText("Rajesh Kumar").first()).toBeVisible();

    await adminPage.goto("/admin/staff");
    await expect(adminPage.getByRole("heading", { name: "Staff Accounts", exact: true })).toBeVisible();

    await adminPage.goto("/admin/trips");
    await expect(adminPage.getByRole("heading", { name: "Trips", exact: true })).toBeVisible();

    // 3. Driver matches, accepts (and reload-persists), verifies Pickup OTP & Delivery OTP + e-PoD
    const driverCtx = await browser.newContext({
      geolocation: { latitude: 27.2102, longitude: 77.9511 },
      permissions: ["geolocation"],
    });
    const driverPage = await driverCtx.newPage();
    await driverPage.goto("/login?as=driver");
    await driverPage.getByPlaceholder("Phone or email").fill("+91 98765 43210");
    await driverPage.getByPlaceholder("Password").fill("BackHaulX@2026");
    await driverPage.getByRole("button", { name: /Sign in/i }).click();
    await driverPage.waitForURL("**/driver");

    await driverPage.getByRole("button", { name: /Find loads/i }).click();
    await expect(driverPage.getByRole("heading", { name: /Detour offer/i })).toBeVisible();
    await expect(driverPage.getByText(loadTitle).first()).toBeVisible();

    await driverPage.getByRole("button", { name: /^Accept$/i }).click();
    await expect(driverPage.getByRole("heading", { name: /Trip accepted/i })).toBeVisible();

    await driverPage.getByRole("link", { name: /Start trip/i }).click();
    await driverPage.waitForURL("**/driver/trip");
    await expect(driverPage.getByText(loadTitle).first()).toBeVisible();

    // Verify accepted trip survives page reload (#23)
    await driverPage.reload();
    await expect(driverPage.getByText(loadTitle).first()).toBeVisible();

    // Enable GPS sharing so Verify pickup / Deliver buttons unlock
    const gpsSwitch = driverPage.getByRole("switch", { name: /Share live location/i });
    if ((await gpsSwitch.getAttribute("aria-checked")) !== "true") {
      await gpsSwitch.click();
    }
    await expect(driverPage.getByText(/Sharing location/i)).toBeVisible();

    // Find the article for our created consignment and verify pickup OTP
    const loadCard = driverPage.locator("article", { hasText: loadTitle });
    await expect(loadCard.getByRole("button", { name: /Verify pickup/i })).toBeEnabled();
    await loadCard.getByRole("button", { name: /Verify pickup/i }).click();
    await driverPage.locator("#otp-input").fill(pickupOtp);
    await driverPage.getByRole("button", { name: /Confirm pickup/i }).click();
    await expect(loadCard.getByText("In transit")).toBeVisible();

    // Verify delivery OTP + e-PoD photo upload
    await loadCard.getByRole("button", { name: /Deliver/i }).click();
    await driverPage.locator("#otp-input").fill(deliveryOtp);
    await driverPage.locator('input[type="file"]').setInputFiles({
      name: "pod.png",
      mimeType: "image/png",
      buffer: ONE_BY_ONE_PNG,
    });
    const [deliverRes] = await Promise.all([
      driverPage.waitForResponse(
        (r) => r.url().endsWith(`/api/v1/consignments/${createdId}/deliver-verify`) && r.request().method() === "POST"
      ),
      driverPage.getByRole("button", { name: /Confirm delivery/i }).click(),
    ]);
    expect(deliverRes.status()).toBe(200);
    await expect(loadCard.getByText(/Delivered ·/i)).toBeVisible();

    // Also deliver any other bundled load or check /driver/earnings
    await driverPage.goto("/driver/earnings");
    await expect(driverPage.getByRole("heading", { name: /Earnings/i })).toBeVisible();

    // 4. Cross-screen status verification: Shipper and Admin both reflect Delivered/Settled
    await shipperPage.reload();
    await shipperPage.getByRole("button", { name: /^Delivered$/i }).click();
    await expect(shipperPage.getByText(loadTitle).first()).toBeVisible();

    await adminPage.goto("/admin");
    await expect(adminPage.getByText(`#${createdId} ${loadTitle}`)).toBeVisible();
    await expect(adminPage.getByText(/(DELIVERED|SETTLED) • Trip #/i).first()).toBeVisible();

    // 5. Public tracking check (logged out uses non-enumerable BHX-* tracking_code; numeric ID returns not found)
    const anonCtx = await browser.newContext();
    const anonPage = await anonCtx.newPage();
    await anonPage.goto(`/track/${trackingCode}`);
    await expect(anonPage.getByRole("heading", { level: 1 })).toContainText(trackingCode);
    await expect(anonPage.getByText(/Delivered|Settled/i).first()).toBeVisible();

    await anonPage.goto(`/track/${createdId}`);
    await expect(anonPage.getByText(/not found/i).first()).toBeVisible();

    // Verify invoice endpoint works for authorized seller directly via API
    const sellerToken = await shipperPage.evaluate(() => localStorage.getItem("backhaulx_access_token"));
    const invRes = await shipperCtx.request.get(`${API_URL}/api/v1/payments/consignments/${createdId}/invoice`, {
      headers: { Authorization: `Bearer ${sellerToken}` },
    });
    expect(invRes.status()).toBe(200);
    const invJson = await invRes.json();
    expect(invJson.sac_code).toBe("996511");
    expect(invJson.total_invoice_inr).toBeGreaterThan(0);

    await shipperCtx.close();
    await adminCtx.close();
    await driverCtx.close();
    await anonCtx.close();
  });
});
