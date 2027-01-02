import { by, device, element, waitFor } from 'detox';
import { LAUNCH, pollUntil, readout } from './lab-device';

const SCREEN = 'safe-area-screen';
const TIMEOUT_MS = 15_000;

async function waitForText(
  id: string,
  matches: (text: string) => boolean,
): Promise<string> {
  return pollUntil(
    () => readout(id),
    matches,
    `${id} text`,
    Date.now() + TIMEOUT_MS,
  );
}

async function reveal(id: string): Promise<void> {
  await waitFor(element(by.id(id)))
    .toBeVisible()
    .whileElement(by.id(SCREEN))
    .scroll(250, 'down', NaN, 0.8);
}

describe('ported Safe Area Context', () => {
  beforeAll(async () => {
    await device.launchApp(LAUNCH);
    await waitFor(element(by.id('menu-row-PackagesHub')))
      .toBeVisible()
      .withTimeout(TIMEOUT_MS);
    await element(by.id('menu-row-PackagesHub')).tap();
    await waitFor(element(by.id('menu-row-SafeAreaContext')))
      .toBeVisible()
      .withTimeout(TIMEOUT_MS);
    await element(by.id('menu-row-SafeAreaContext')).tap();
    await waitFor(element(by.id(SCREEN)))
      .toExist()
      .withTimeout(TIMEOUT_MS);
  });

  afterAll(async () => {
    await device.setOrientation('portrait');
  });

  it('paints the native view and real initial metrics', async () => {
    await waitFor(element(by.id('safe-area-native-view')))
      .toExist()
      .withTimeout(TIMEOUT_MS);
    await waitForText(
      'safe-area-initial-metrics',
      text => /↑ \d+/.test(text) && !text.includes('unavailable'),
    );
  });

  it('switches native inset modes and edge sets', async () => {
    await reveal('safe-area-edges-top');
    await element(by.id('safe-area-edges-top')).tap();
    await waitForText(
      'safe-area-panel-mode',
      text => text === 'padding · top only',
    );
    await element(by.id('safe-area-mode-margin')).tap();
    await waitForText(
      'safe-area-panel-mode',
      text => text === 'margin · top only',
    );
    await element(by.id('safe-area-edges-all')).tap();
    await waitForText(
      'safe-area-panel-mode',
      text => text === 'margin · all edges',
    );
  });

  it('keeps hooks, consumer and HOC on the same provider value', async () => {
    await reveal('safe-area-hoc-value');
    const insets = await waitForText('safe-area-insets-value', text =>
      /↑ \d+/.test(text),
    );
    await waitForText('safe-area-consumer-value', text => text === insets);
    await waitForText('safe-area-hoc-value', text => text === insets);
    await waitForText('safe-area-frame-value', text => /\d+ × \d+/.test(text));
    await waitForText('safe-area-vertical-value', text => /↑ \d+/.test(text));
  });

  it('delivers native updates after rotation', async () => {
    await reveal('safe-area-latest-event');
    await device.setOrientation('landscape');
    await waitForText(
      'safe-area-listener-count',
      text => text !== '0 native updates',
    );
    await waitForText(
      'safe-area-latest-event',
      text => /↑ \d+/.test(text) && !text.includes('Waiting'),
    );
    await device.setOrientation('portrait');
  });
});
