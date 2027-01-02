import { by, device, element, waitFor } from 'detox';
import { LAUNCH, sleep, tap } from './lab-device';

const page = (index: number) => element(by.id(`pager-page-${index}`));

async function expectPages(index: number, mounted: string) {
  await waitFor(page(index)).toBeVisible().withTimeout(10_000);
  await waitFor(element(by.id('pager-selection')))
    .toHaveText(`Selected ${index}`)
    .withTimeout(10_000);
  await waitFor(element(by.id('pager-mounted')))
    .toHaveText(`Mounted ${mounted}`)
    .withTimeout(10_000);
}

describe('Pager View', () => {
  beforeEach(async () => {
    await device.launchApp(LAUNCH);
    await tap('menu-row-PackagesHub');
    await tap('menu-row-PagerView');
    await expectPages(1, '1');
  });

  it('retains visited pages after a return swipe', async () => {
    await sleep(700);
    await page(1).swipe('left', 'slow', 0.7, 0.85, 0.5);
    await expectPages(2, '1, 2');
    await sleep(700);
    await page(2).swipe('right', 'slow', 0.7, 0.15, 0.5);
    await expectPages(1, '1, 2');
  });

  it('skips intermediate pages on both imperative transitions', async () => {
    await tap('pager-last');
    await expectPages(5, '1, 5');
    await tap('pager-first');
    await expectPages(1, '1, 5');
  });
});
