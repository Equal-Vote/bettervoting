import { expect, Page, test } from '@playwright/test';

// The address of a follow-up page has to stay out of Matomo. No real link is needed: a wrong one opens a page too.
const TOKEN = 'n0tar3alt0kenn0tar3alt0kenn0tar3';
const FOLLOW_UP = `/follow_up/${TOKEN}`;

test.describe('Follow-up page privacy', () => {
    // What Matomo is sent. Nothing reaches the real one.
    let sent: string[];
    let trackerLoads: number;

    test.beforeEach(async ({ context }) => {
        sent = [];
        trackerLoads = 0;
        await context.route(/matomo\.cloud/, async route => {
            if (route.request().url().endsWith('/matomo.js')) {
                trackerLoads++;
                // Reports the same two addresses as the real one
                return route.fulfill({
                    contentType: 'text/javascript',
                    body: `new Image().src = 'https://test.matomo.cloud/matomo.php?url=' + encodeURIComponent(location.href) + '&urlref=' + encodeURIComponent(document.referrer);`,
                });
            }
            sent.push(decodeURIComponent(route.request().url()));
            return route.fulfill({ status: 204 });
        });
    });

    const expectFollowUpPage = (page: Page) => expect(page.getByRole('heading', { name: 'Link not found' })).toBeVisible();
    const expectNoMatomo = async (page: Page) => expect(await page.evaluate(() => typeof (window as { _paq?: unknown })._paq)).toBe('undefined');
    const expectReported = async (path: string) => {
        await expect.poll(() => sent.some(url => new RegExp(`url=[^&]*${path}&`).test(url))).toBe(true);
        expect(sent.join('\n')).not.toContain(TOKEN);
    };
    // The same as a router link: the address changes without loading a page
    const moveInApp = (page: Page, path: string) => page.evaluate(to => {
        history.pushState(null, '', to);
        dispatchEvent(new PopStateEvent('popstate'));
    }, path);

    test('Matomo is not loaded there, and the next page does not report where the visitor came from', async ({ page }) => {
        await page.goto(FOLLOW_UP);
        await expectFollowUpPage(page);
        expect(trackerLoads).toBe(0);

        await page.locator('header a[href="/"]').click();
        await expectReported('/');
        expect(await page.evaluate(() => document.referrer)).toBe('');
    });

    test('moving there and back without loading a page keeps Matomo off it and on the others', async ({ page }) => {
        await page.goto('/about');
        await expectReported('/about');

        await moveInApp(page, FOLLOW_UP);
        await expectFollowUpPage(page);
        await expectNoMatomo(page);

        sent = [];
        await moveInApp(page, '/about');
        await expectReported('/about');

        await page.goBack();
        await expectFollowUpPage(page);
        await expectNoMatomo(page);
        expect(sent.join('\n')).not.toContain(TOKEN);
    });
});
