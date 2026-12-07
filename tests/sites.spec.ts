import { expect, test } from '@playwright/test';

const base = 'http://127.0.0.1:4174';
const password = 'fixture password only';

test('staff account creation, password sign-in, and live student updates', async ({ browser }) => {
  const studentContext = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const staffContext = await browser.newContext();
  const ownerContext = await browser.newContext({ extraHTTPHeaders: {
    'oai-authenticated-user-id': 'owner-id',
    'oai-authenticated-user-email': 'owner@example.test',
  } });
  try {
    const owner = await ownerContext.newPage();
    await owner.goto(base + '/staff/');
    await owner.getByRole('button', { name: 'Set up a staff account' }).click();
    await owner.getByLabel('Staff ID', { exact: true }).fill('Admin-01');
    await owner.getByLabel('Password', { exact: true }).fill(password);
    await owner.getByRole('button', { name: 'Create account' }).click();
    await expect(owner.getByText('Staff account created.')).toBeVisible();

    const student = await studentContext.newPage();
    await student.goto(base);
    await expect(student.getByText('8', { exact: true })).toBeVisible();
    expect(await student.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

    const staff = await staffContext.newPage();
    await staff.goto(base + '/staff/');
    await expect(staff.getByRole('button', { name: 'Set up a staff account' })).toHaveCount(0);
    await staff.getByLabel('Staff ID', { exact: true }).fill('ADMIN-01');
    await staff.getByLabel('Password', { exact: true }).fill('incorrect fixture password');
    await staff.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(staff.getByText('Check your staff ID and password.')).toBeVisible();
    await staff.getByLabel('Password', { exact: true }).fill(password);
    await staff.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(staff.getByRole('heading', { name: 'Staff dashboard' })).toBeVisible();
    await staff.reload();
    await expect(staff.getByRole('heading', { name: 'Staff dashboard' })).toBeVisible();
    await staff.getByRole('button', { name: 'Increase queue by one' }).click();
    await expect(student.getByText('9', { exact: true })).toBeVisible({ timeout: 8000 });
    await staff.getByRole('button', { name: 'On break' }).click();
    await expect(student.getByText('On break', { exact: true })).toBeVisible({ timeout: 8000 });
    await staff.getByRole('button', { name: 'Sign out' }).click();
    await expect(staff.getByRole('heading', { name: 'Staff sign-in' })).toBeVisible();
  } finally {
    await ownerContext.close();
    await staffContext.close();
    await studentContext.close();
  }
});
