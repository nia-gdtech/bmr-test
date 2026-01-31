import { expect, test, type Page } from "@playwright/test";

interface CookieData {
  name: string;
  value: string;
  url: string;
}

async function setAuth(
  page: Page,
  role: "admin" | "cs" | "trainer",
  branchId?: string,
) {
  const cookies: CookieData[] = [
    {
      name: "bemore_role",
      value: role,
      url: "http://localhost:3002",
    },
  ];

  if (role === "cs" || role === "trainer") {
    cookies.push({
      name: "bemore_branch",
      value: branchId ?? "e2e-branch",
      url: "http://localhost:3002",
    });
  }

  await page.context().addCookies(cookies);
}

async function selectFirstNonEmptyOption(page: Page, selector: string) {
  const options = page.locator(`${selector} option`);
  const count = await options.count();
  for (let i = 0; i < count; i += 1) {
    const value = await options.nth(i).getAttribute("value");
    if (value && value.trim().length > 0) {
      await page.locator(selector).selectOption(value);
      return value;
    }
  }
  return "";
}

test("admin can create employee and see it in list", async ({ page }) => {
  const suffix = Date.now();
  const employeeName = `E2E Trainer ${suffix}`;

  await setAuth(page, "admin");
  await page.goto("/employees/new");

  await page.getByRole("textbox", { name: "Name *" }).fill(employeeName);
  await page.getByLabel(/Role/).selectOption("trainer");

  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/employees\//);
  await expect(page.getByRole("heading", { name: employeeName })).toBeVisible();

  await page.goto("/employees");
  await page.locator('input[name="q"]').fill(employeeName);
  await page.keyboard.press("Enter");

  await expect(page.getByRole("link", { name: employeeName })).toBeVisible();
});

test("admin can create customer and see detail", async ({ page }) => {
  const suffix = Date.now();
  const customerName = `E2E Customer ${suffix}`;
  const customerPhone = `0812${String(suffix).slice(-6)}`;
  const customerEmail = `e2e-${suffix}@example.com`;

  await setAuth(page, "admin");
  await page.goto("/customers/new", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");

  await page.locator('select[name="branchId"]').waitFor({ state: "visible" });
  const selectedBranchId = await selectFirstNonEmptyOption(
    page,
    'select[name="branchId"]',
  );
  if (!selectedBranchId) {
    throw new Error("No branch option available for customer creation.");
  }
  await page.locator('input[name="fullName"]').fill(customerName);
  await page.locator('input[name="phone"]').fill(customerPhone);
  await page.locator('input[name="email"]').fill(customerEmail);

  const branchValue = await page
    .locator('select[name="branchId"]')
    .inputValue();
  if (!branchValue) {
    throw new Error("Branch selection is empty before submit.");
  }

  await Promise.all([
    page.waitForURL(/\/customers\/(?!new$)[a-z0-9-]+/i),
    page.getByRole("button", { name: "Save Member" }).click(),
  ]);
  const currentUrl = new URL(page.url());
  if (currentUrl.pathname.endsWith("/new")) {
    const errorParam = currentUrl.searchParams.get("error");
    const heading = await page.locator("h1").first().textContent();
    throw new Error(
      `Customer create did not navigate. Heading: ${heading}. Error: ${errorParam ?? "(none)"}`,
    );
  }
  await expect(page).toHaveURL(/\/customers\/(?!new$)[a-z0-9-]+/i);
  await expect(page.getByText("Profile & Counseling")).toBeVisible();
  await expect(page.locator("h1")).toContainText(customerName);
  await expect(page.getByText(customerPhone)).toBeVisible();
  await expect(page.getByText(customerEmail)).toBeVisible();

  await page.goto("/customers");
  await page.locator('input[name="q"]').fill(customerName);
  await page.keyboard.press("Enter");

  await expect(page.getByRole("link", { name: customerName })).toBeVisible();
});

test("cs can view staff list", async ({ page }) => {
  await setAuth(page, "cs");
  await page.goto("/employees");
  await expect(page.getByRole("table")).toBeVisible();
});

test("trainer can access KPI conduct view", async ({ page }) => {
  await setAuth(page, "trainer");
  await page.goto("/kpi");
  await expect(page.getByText("Trainer Conduct KPI")).toBeVisible();
});
