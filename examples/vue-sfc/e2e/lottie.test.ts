import { by, device, element, waitFor } from 'detox';
import { LAUNCH, tap } from './lab-device';

it('counts autoplay and an imperative replay', async () => {
  await device.launchApp(LAUNCH);
  await tap('menu-row-PackagesHub');
  await tap('menu-row-Lottie');
  const plays = element(by.id('plays'));
  await waitFor(plays).toHaveText('Finished 1').withTimeout(10_000);
  await tap('replay');
  await waitFor(plays).toHaveText('Finished 2').withTimeout(10_000);
});
