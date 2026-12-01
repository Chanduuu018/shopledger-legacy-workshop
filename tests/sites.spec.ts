import { expect, test } from '@playwright/test';

const base = 'http://127.0.0.1:4174';

test('an authorized staff update appears in a separate student session', async ({ browser }) => {
  const studentContext = await browser.newContext();
  const staffContext = await browser.newContext({ extraHTTPHeaders: {
    'oai-authenticated-user-id': 'staff-id',
    'oai-authenticated-user-email': 'staff@example.test',
  } });
  try {
    const student = await studentContext.newPage();
    await student.goto(base);
    await expect(student.getByText('8', { exact: true })).toBeVisible();
    const studentSignIn = await studentContext.newPage();
    await studentSignIn.goto(base + '/staff/');
    await expect(studentSignIn.getByRole('link', { name: 'Sign in with ChatGPT' })).toBeVisible();

    const staff = await staffContext.newPage();
    await staff.goto(base + '/staff/');
    await expect(staff.getByRole('heading', { name: 'Staff dashboard' })).toBeVisible();
    await staff.getByRole('button', { name: 'Increase queue by one' }).click();
    await expect(student.getByText('9', { exact: true })).toBeVisible({ timeout: 8000 });
    await staff.getByRole('button', { name: 'On break' }).click();
    await expect(student.getByText('On break', { exact: true })).toBeVisible({ timeout: 8000 });
    await expect(student.getByText('Queue status may be out of date.')).toHaveCount(0);
  } finally {
    await staffContext.close();
    await studentContext.close();
  }
});
