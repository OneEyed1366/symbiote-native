import { by, device, element, waitFor } from 'detox';
import { LAUNCH, pollUntil, sleep, tap } from './lab-device';

const TIMEOUT = 10_000;
const target = (id: string) => element(by.id(id));

async function swipe(page: number, direction: 'left' | 'right') {
  await sleep(700);
  await pollUntil(
    async () => {
      try {
        const start = direction === 'left' ? 0.85 : 0.15;
        await target(`pager-page-${page}`).swipe(
          direction,
          'slow',
          0.7,
          start,
          0.5,
        );
        return true;
      } catch (error) {
        if (!String(error).includes('not hittable')) throw error;
        return false;
      }
    },
    Boolean,
    `swipe ${direction}`,
  );
}

async function checkPage(page: number, mounted: string) {
  await waitFor(target(`pager-page-${page}`))
    .toBeVisible()
    .withTimeout(TIMEOUT);
  await waitFor(target('pager-selection'))
    .toHaveText(`Selected ${page}`)
    .withTimeout(TIMEOUT);
  await waitFor(target('pager-mounted'))
    .toHaveText(`Mounted ${mounted}`)
    .withTimeout(TIMEOUT);
}

describe('Pager View with zero preload distance', () => {
  beforeEach(async () => {
    await device.launchApp(LAUNCH);
    await tap('menu-row-PackagesHub');
    await tap('menu-row-PagerView');
    await checkPage(1, '1');
  });

  it('keeps visited pages when swiping back', async () => {
    await swipe(1, 'left');
    await checkPage(2, '1, 2');
    await swipe(2, 'right');
    await checkPage(1, '1, 2');
  });

  it('jumps without mounting intermediate pages and animates back', async () => {
    await tap('pager-last');
    await checkPage(5, '1, 5');
    await tap('pager-first');
    await checkPage(1, '1, 5');
  });
});
