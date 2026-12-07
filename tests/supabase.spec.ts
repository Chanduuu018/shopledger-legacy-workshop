import { test, expect } from '@playwright/test';

const baseURL = process.env.QUEUECHECK_INTEGRATION_URL;
const email = process.env.QUEUECHECK_TEST_STAFF_EMAIL;
const password = process.env.QUEUECHECK_TEST_STAFF_PASSWORD;

test('Supabase sends staff changes to an independent student session', async ({browser}) => {
  test.skip(!baseURL || !email || !password, 'Requires a dedicated Supabase test deployment and staff credentials.');
  const studentContext = await browser.newContext();
  const staffContext = await browser.newContext();
  try {
    const student = await studentContext.newPage();
    const staff = await staffContext.newPage();
    await student.goto(baseURL!);
    await staff.goto(new URL('/staff/', baseURL).href);
    await staff.getByLabel('Staff ID').fill(email!);
    await staff.getByLabel('Password').fill(password!);
    await staff.getByRole('button', {name:'Sign in', exact:true}).click();
    const count = student.getByLabel('Queue status').locator('strong');
    await expect(count).toHaveText(/^\d+$/);
    const original = Number(await count.textContent());
    const next = original === 999 ? 998 : original + 1;
    await staff.getByLabel('Queue count').fill(String(next));
    await staff.getByRole('button', {name:'Set count'}).click();
    await expect(count).toHaveText(String(next));
    await staff.getByLabel('Queue count').fill(String(original));
    await staff.getByRole('button', {name:'Set count'}).click();
    await expect(count).toHaveText(String(original));
  } finally {
    await staffContext.close();
    await studentContext.close();
  }
});
