import { by, device, element, waitFor } from 'detox';
import { LAUNCH, tap } from './lab-device';

async function show(route: string) {
  await device.launchApp(LAUNCH);
  await tap('menu-row-PackagesHub');
  const scroll = by.id('hub-scroll-packages');
  await waitFor(element(scroll)).toBeVisible().withTimeout(10_000);
  await waitFor(element(by.id(`menu-row-${route}`)))
    .toBeVisible()
    .whileElement(scroll)
    .scroll(180, 'down');
  await tap(`menu-row-${route}`);
}

const check = (id: string, value: string) =>
  waitFor(element(by.id(id)))
    .toHaveText(value)
    .withTimeout(10_000);

it('switches the rendered glyph', async () => {
  await show('VectorIcons');
  await check('glyph', '★');
  await tap('swap-icon');
  await check('glyph', '♥');
});

it('updates the native frame after rotation and switches inset modes', async () => {
  await show('SafeAreaContext');
  await check('orientation', 'Portrait');
  await tap('toggle-mode');
  await check('inset-mode', 'margin');
  try {
    await device.setOrientation('landscape');
    await check('orientation', 'Landscape');
  } finally {
    await device.setOrientation('portrait');
  }
});

it('handles a second press after redrawing the circle', async () => {
  await show('Svg');
  await tap('drawing');
  await check('presses', 'Taps 1');
  await tap('drawing');
  await check('presses', 'Taps 2');
});

it('receives messages from two local pages', async () => {
  await show('WebView');
  await check('message', 'Page 1');
  await tap('next-page');
  await check('message', 'Page 2');
});
