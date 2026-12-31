import { expect, it } from 'vitest';
import { initialWindowMetrics, initialWindowSafeAreaInsets } from './InitialWindow';

it('reports no initial metrics when native window constants are unavailable', () => {
  expect(initialWindowMetrics).toBeNull();
  expect(initialWindowSafeAreaInsets).toBeNull();
});
