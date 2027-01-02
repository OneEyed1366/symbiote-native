import { describe, expect, it } from 'vitest';

describe('Picker core entry', () => {
  it('can be imported', async () => {
    await expect(import('./index')).resolves.toBeDefined();
  });
});
