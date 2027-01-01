export async function openStudentExtras(page) {
  const toggle = page.locator("#mere button");
  await toggle.waitFor({ state: "visible" });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") {
    await toggle.click();
  }
  await page.locator("#student-extra-panels").waitFor({ state: "visible" });
}
