import { by, device, element, waitFor } from 'detox';
import { LAUNCH, tap } from './lab-device';

describe('Picker', () => {
  it('reports the value and index, including the first row', async () => {
    await device.launchApp(LAUNCH);
    await tap('menu-row-PackagesHub');
    await tap('menu-row-Picker');
    const wheel = element(by.type('RNCPicker'));
    const result = element(by.id('picker-result'));
    await waitFor(wheel).toBeVisible().withTimeout(10_000);
    await wheel.setColumnToValue(0, 'Large');
    await waitFor(result).toHaveText('Large (2)').withTimeout(5_000);
    await wheel.setColumnToValue(0, 'Small');
    await waitFor(result).toHaveText('Small (0)').withTimeout(5_000);
  });
});
