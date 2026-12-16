import { by, device, element, waitFor } from 'detox';
import { LAUNCH, tap } from './lab-device';

describe('Date and time picker', () => {
  it('reports the selected date and resets the controlled value', async () => {
    await device.launchApp(LAUNCH);
    await tap('menu-row-PackagesHub');
    await tap('menu-row-DateTimePicker');
    const picker = element(by.type('RNDateTimePicker'));
    const value = element(by.id('date-value'));
    await waitFor(picker).toBeVisible().withTimeout(10_000);
    await picker.setDatePickerDate('2026-06-15T12:00:00Z', 'ISO8601');
    await waitFor(value).toHaveText('2026-06-15').withTimeout(5_000);
    await tap('date-reset');
    await waitFor(value).toHaveText('2026-01-01').withTimeout(5_000);
  });
});
