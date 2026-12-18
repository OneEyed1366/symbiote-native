import { by, device, element, waitFor } from 'detox';
import { LAUNCH, tap } from './lab-device';

it('applies a native date selection and resets it', async () => {
  await device.launchApp(LAUNCH);
  await tap('menu-row-PackagesHub');
  await tap('menu-row-DateTimePicker');
  const picker = element(by.type('RNDateTimePicker'));
  const date = element(by.id('date-value'));
  await waitFor(picker).toBeVisible().withTimeout(10_000);
  await picker.setDatePickerDate('2026-06-15T12:00:00Z', 'ISO8601');
  await waitFor(date).toHaveText('2026-06-15').withTimeout(5_000);
  await tap('date-reset');
  await waitFor(date).toHaveText('2026-01-01').withTimeout(5_000);
});
