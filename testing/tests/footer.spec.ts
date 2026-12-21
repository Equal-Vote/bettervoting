import { expect, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

for (const width of [320, 1440]) {
  test(`footer identifies both Bluesky profiles at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/about');
    const group = page.getByRole('group', { name: 'Bluesky' });
    await group.scrollIntoViewIfNeeded();
    await expect(group.getByRole('link')).toHaveCount(2);
    for (const [name, handle] of [['STAR Voting', 'starvoting'], ['Equal Vote Coalition', 'equalvote']]) {
      const link = group.getByRole('link', { name: `${name} on Bluesky` });
      await expect(link).toHaveText(name);
      await expect(link).toHaveAttribute('href', `https://bsky.app/profile/${handle}.bsky.social`);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', /noopener/);
      await expect(link).toBeInViewport({ ratio: 1 });
    }
  });
}
