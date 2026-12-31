import { describe, expect, it } from 'vitest';
import { webViewStyles } from './index';

describe('WebView styles', () => {
  it('fills its container and clips its contents', () => {
    expect(webViewStyles.container).toMatchObject({ flex: 1, overflow: 'hidden' });
  });
});
