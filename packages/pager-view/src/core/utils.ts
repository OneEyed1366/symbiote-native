export function deduceLayoutDirection(layoutDirection: 'ltr' | 'rtl' | 'locale' | undefined, isRTL: boolean): 'ltr' | 'rtl' {
  return !layoutDirection || layoutDirection === 'locale' ? (isRTL ? 'rtl' : 'ltr') : layoutDirection;
}
