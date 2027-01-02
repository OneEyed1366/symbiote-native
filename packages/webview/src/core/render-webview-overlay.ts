import invariant from 'invariant';

type IWebViewState = 'IDLE' | 'LOADING' | 'ERROR';
type IWebViewError = {
  domain?: string;
  code?: number;
  description?: string;
};
const LOADING: IWebViewState = 'LOADING';
const ERROR: IWebViewState = 'ERROR';

export function renderWebViewOverlay<T>(
  state: IWebViewState,
  error: IWebViewError | null,
  renderLoading: () => T,
  renderError: (domain: string | undefined, code: number, description: string) => T,
): T | null {
  if (state === LOADING) return renderLoading();
  if (state !== ERROR) return null;
  invariant(error != null, 'lastErrorEvent expected to be non-null');
  return renderError(error?.domain, error?.code ?? 0, error?.description ?? '');
}
