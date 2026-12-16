import { by, device, element, waitFor } from 'detox';
import { LAUNCH, tap } from './lab-device';

async function openPackage(route: string) {
  await device.launchApp(LAUNCH);
  await tap('menu-row-PackagesHub');
  const list = by.id('hub-scroll-packages');
  const row = `menu-row-${route}`;
  await waitFor(element(list)).toBeVisible().withTimeout(10_000);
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

it('reports the selected row including index zero', async () => {
  await openPackage('Picker');
  const wheel = element(by.type('RNCPicker'));
  const value = element(by.id('picker-result'));
  await waitFor(wheel).toBeVisible().withTimeout(10_000);
  await wheel.setColumnToValue(0, 'Large');
  await waitFor(value).toHaveText('Large (2)').withTimeout(10_000);
  await wheel.setColumnToValue(0, 'Small');
  await waitFor(value).toHaveText('Small (0)').withTimeout(10_000);
});

it('changes and resets the selected date', async () => {
  await device.launchApp(LAUNCH);
  await tap('menu-row-PackagesHub');
  await tap('menu-row-DateTimePicker');
  const picker = element(by.type('RNDateTimePicker'));
  const value = element(by.id('date-value'));
  await waitFor(picker).toBeVisible().withTimeout(10_000);
  await picker.setDatePickerDate('2026-06-15T12:00:00Z', 'ISO8601');
  await waitFor(value).toHaveText('2026-06-15').withTimeout(10_000);
  await tap('date-reset');
  await waitFor(value).toHaveText('2026-01-01').withTimeout(10_000);
});

it('jumps between the first and last pages', async () => {
  await device.launchApp(LAUNCH);
  await tap('menu-row-PackagesHub');
  await tap('menu-row-PagerView');
  const selected = element(by.id('pager-selection'));
  await tap('pager-last');
  await waitFor(selected).toHaveText('Selected 5').withTimeout(10_000);
  await waitFor(element(by.id('pager-page-5')))
    .toBeVisible()
    .withTimeout(10_000);
  await tap('pager-first');
  await waitFor(selected).toHaveText('Selected 1').withTimeout(10_000);
  await waitFor(element(by.id('pager-page-1')))
    .toBeVisible()
    .withTimeout(10_000);
});

it('updates the safe area frame when rotated and switches inset modes', async () => {
  await device.launchApp(LAUNCH);
  await tap('menu-row-PackagesHub');
  await tap('menu-row-SafeAreaContext');
  const orientation = element(by.id('orientation'));
  await waitFor(orientation).toHaveText('Portrait').withTimeout(10_000);
  await tap('toggle-mode');
  await waitFor(element(by.id('inset-mode')))
    .toHaveText('margin')
    .withTimeout(10_000);
  try {
    await device.setOrientation('landscape');
    await waitFor(orientation).toHaveText('Landscape').withTimeout(10_000);
  } finally {
    await device.setOrientation('portrait');
  }
});
