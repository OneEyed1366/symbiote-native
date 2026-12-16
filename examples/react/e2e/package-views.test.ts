import { by, device, element, waitFor } from 'detox';
import { LAUNCH, tap } from './lab-device';

async function openPackage(route: string) {
  await device.launchApp(LAUNCH);
  await tap('menu-row-PackagesHub');
  const list = by.id('hub-scroll-packages');
  await waitFor(element(list)).toBeVisible().withTimeout(10_000);
  const row = `menu-row-${route}`;
  await waitFor(element(by.id(row)))
    .toBeVisible()
    .whileElement(list)
    .scroll(180, 'down');
  await tap(row);
}

const check = (id: string, text: string) =>
  waitFor(element(by.id(id)))
    .toHaveText(text)
    .withTimeout(10_000);

it('reports the selected row including index zero', async () => {
  await openPackage('Picker');
  const wheel = element(by.type('RNCPicker'));
  await waitFor(wheel).toBeVisible().withTimeout(10_000);
  await wheel.setColumnToValue(0, 'Large');
  await check('picker-result', 'Large (2)');
  await wheel.setColumnToValue(0, 'Small');
  await check('picker-result', 'Small (0)');
});

it('finishes a local animation twice', async () => {
  await openPackage('Lottie');
  await check('plays', 'Finished 1');
  await tap('replay');
  await check('plays', 'Finished 2');
});

it('receives messages from two local pages', async () => {
  await openPackage('WebView');
  await check('message', 'Page 1');
  await tap('next-page');
  await check('message', 'Page 2');
});

it('handles a press on the circle after redraw', async () => {
  await openPackage('Svg');
  await tap('drawing');
  await check('presses', 'Taps 1');
  await tap('drawing');
  await check('presses', 'Taps 2');
});

it('changes the rendered glyph', async () => {
  await openPackage('VectorIcons');
  await check('glyph', String.fromCodePoint(9_733));
  await tap('swap-icon');
  await check('glyph', String.fromCodePoint(9_829));
});

it('changes the controlled date and resets it', async () => {
  await openPackage('DateTimePicker');
  const picker = element(by.type('RNDateTimePicker'));
  await waitFor(picker).toBeVisible().withTimeout(10_000);
  await picker.setDatePickerDate('2026-06-15T12:00:00Z', 'ISO8601');
  await check('date-value', '2026-06-15');
  await tap('date-reset');
  await check('date-value', '2026-01-01');
});

it('jumps to the last page without loading intermediate pages', async () => {
  await openPackage('PagerView');
  await check('pager-mounted', 'Mounted 1');
  await tap('pager-last');
  await check('pager-selection', 'Selected 5');
  await check('pager-mounted', 'Mounted 1, 5');
  await tap('pager-first');
  await check('pager-selection', 'Selected 1');
});

it('updates the frame on rotation and switches safe area modes', async () => {
  await openPackage('SafeAreaContext');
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
