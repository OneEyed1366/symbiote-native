import { by, device, element, waitFor } from 'detox';
import { LAUNCH, tap } from './lab-device';

async function show(route: string) {
  await device.launchApp(LAUNCH);
  await tap('menu-row-PackagesHub');
  await waitFor(element(by.id('hub-scroll-packages')))
    .toBeVisible()
    .withTimeout(10_000);
  await waitFor(element(by.id(`menu-row-${route}`)))
    .toBeVisible()
    .whileElement(by.id('hub-scroll-packages'))
    .scroll(180, 'down');
  await tap(`menu-row-${route}`);
}

const check = (id: string, value: string) =>
  waitFor(element(by.id(id)))
    .toHaveText(value)
    .withTimeout(10_000);

it('finishes a local animation twice', async () => {
  await show('Lottie');
  await check('plays', 'Finished 1');
  await tap('replay');
  await check('plays', 'Finished 2');
});

it('receives messages from two local pages', async () => {
  await show('WebView');
  await check('message', 'Page 1');
  await tap('next-page');
  await check('message', 'Page 2');
});

it('handles a press on the circle after redraw', async () => {
  await show('Svg');
  await tap('drawing');
  await check('presses', 'Taps 1');
  await tap('drawing');
  await check('presses', 'Taps 2');
});

it('changes the rendered glyph', async () => {
  await show('VectorIcons');
  await check('glyph', String.fromCodePoint(9_733));
  await tap('swap-icon');
  await check('glyph', String.fromCodePoint(9_829));
});
