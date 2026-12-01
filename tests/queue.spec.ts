import { test, expect } from '@playwright/test';
test('staff updates reach the student tab', async ({context, page}) => {
  await page.goto('/');
  await expect(page.getByText('8',{exact:true})).toBeVisible();
  const staff = await context.newPage();
  await staff.goto('/staff/');
  await staff.getByRole('button',{name:'Enter demo dashboard'}).click();
  await staff.getByRole('button',{name:'Increase queue by one'}).click();
  await expect(page.getByText('9',{exact:true})).toBeVisible();
  await staff.getByLabel('Queue count').fill('0');
  await staff.getByRole('button',{name:'Set count'}).click();
  await expect(page.getByText('0',{exact:true})).toBeVisible();
  await expect(staff.getByRole('button',{name:'Decrease queue by one'})).toBeDisabled();
  await staff.getByRole('button',{name:'On break'}).click();
  await expect(page.getByText('On break',{exact:true})).toBeVisible();
  await staff.getByRole('button',{name:'Sign out'}).click();
  await expect(staff.getByRole('heading',{name:'Staff sign-in'})).toBeVisible();
});
test('old data displays a warning on mobile', async ({page}) => {
  await page.setViewportSize({width:360,height:720});
  await page.addInitScript(() => localStorage.setItem('queuecheck.demo.queue',JSON.stringify({
    count:8,status:'open',updated_at:new Date(Date.now()-16*60_000).toISOString(),
  })));
  await page.goto('/');
  await expect(page.getByText('Queue status may be out of date.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});
