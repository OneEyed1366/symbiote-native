// The calls of upstream's auth session and its hooks, one list for every framework
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
import { macrotask } from '../../shared/mounted-hook.fixture';
import type { IMountedHook } from '../../shared/mounted-hook.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import {
  Request,
  TokenResponse,
  TokenTypeHint,
  exchangeCodeAsync,
  fetchUserInfoAsync,
  loadAsync,
  refreshAsync,
  revokeAsync,
  useAuthRequest,
  useAutoDiscovery,
} from './index';
import { useAuthRequest as useFacebookAuthRequest } from './providers/Facebook';
import { useAuthRequest as useGoogleAuthRequest } from './providers/Google';

const subscription = { remove: (): void => undefined };

vi.mock('react-native', () => ({
  Platform: {
    OS: 'ios',
    select: (spec: Record<string, string>) => spec['ios'] ?? spec['default'],
  },
  AppState: { addEventListener: () => subscription, currentState: 'active' },
  Linking: {
    addEventListener: () => subscription,
    getInitialURL: async () => null,
    openURL: async () => undefined,
  },
}));
// Our packages the copy imports where upstream imports its own expo modules
vi.mock('@symbiote-native/crypto', () => ({
  getRandomValues: (typedArray: Uint8Array) => typedArray,
  digestStringAsync: async () => 'abcd',
  CryptoDigestAlgorithm: { SHA256: 'SHA256' },
  CryptoEncoding: { BASE64: 'BASE64', HEX: 'HEX' },
}));
vi.mock('@symbiote-native/web-browser', () => ({
  openAuthSessionAsync: vi.fn(),
}));
vi.mock('@symbiote-native/application', () => ({
  applicationId: 'com.example.app',
}));

const DISCOVERY = {
  authorizationEndpoint: 'https://example.com/authorize',
  tokenEndpoint: 'https://example.com/token',
  revocationEndpoint: 'https://example.com/revoke',
  userInfoEndpoint: 'https://example.com/me',
};

const SERVER_TOKEN = {
  access_token: 'access',
  refresh_token: 'refresh',
  token_type: 'bearer',
  expires_in: 3_600,
};

const REDIRECT_URI = 'app://cb';
const CONFIG = {
  clientId: 'client',
  redirectUri: REDIRECT_URI,
  usePKCE: false,
  state: 'fixed',
};
const SECONDS_PER_HOUR = 3_600;
const nowInSeconds = (): number => Math.floor(Date.now() / 1_000);

const fetchMock = vi.fn();
const mount = hookScreen(mountTarget);

function answerWith(body: unknown): void {
  fetchMock.mockResolvedValue({
    headers: { get: () => 'application/json' },
    json: async () => body,
    text: async () => JSON.stringify(body),
  });
}

// The form the first request posted
function sentForm(): URLSearchParams {
  const [, init] = fetchMock.mock.calls[0];
  return new URLSearchParams(init.body);
}

// What a hook that hands back a tuple holds now
function tupleOf(mounted: IMountedHook): unknown[] {
  const value = mounted.read();
  if (!Array.isArray(value))
    throw new Error('the hook did not hand back a tuple');
  return value;
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  answerWith(SERVER_TOKEN);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('TokenResponse, as upstream makes it', () => {
  it('reads the names a server answers with', () => {
    const token = TokenResponse.fromQueryParams({
      access_token: 'a',
      refresh_token: 'r',
      token_type: 'bearer',
      expires_in: 60,
      issued_at: 1_000,
      scope: 'read',
      state: 's',
      id_token: 'i',
    });

    expect(token.getRequestConfig()).toEqual({
      accessToken: 'a',
      refreshToken: 'r',
      tokenType: 'bearer',
      expiresIn: 60,
      issuedAt: 1_000,
      scope: 'read',
      state: 's',
      idToken: 'i',
    });
  });

  it('asks for a refresh once an expiring token has gone stale and can be refreshed', () => {
    const stale = {
      accessToken: 'a',
      refreshToken: 'r',
      expiresIn: SECONDS_PER_HOUR,
      issuedAt: nowInSeconds() - 2 * SECONDS_PER_HOUR,
    };
    const unrefreshable = { ...stale, refreshToken: undefined };
    const fresh = { ...stale, issuedAt: nowInSeconds() };

    expect(new TokenResponse(stale).shouldRefresh()).toBe(true);
    expect(new TokenResponse(unrefreshable).shouldRefresh()).toBe(false);
    expect(new TokenResponse(fresh).shouldRefresh()).toBe(false);
  });

  it('keeps its refresh token when the server answers without one', async () => {
    answerWith({ access_token: 'fresh', expires_in: 60 });
    const token = new TokenResponse({
      accessToken: 'old',
      refreshToken: 'keep',
    });

    const refreshed = await token.refreshAsync({ clientId: 'c' }, DISCOVERY);

    expect(refreshed).toBe(token);
    expect(token.accessToken).toBe('fresh');
    expect(token.refreshToken).toBe('keep');
    expect(sentForm().get('grant_type')).toBe('refresh_token');
    expect(sentForm().get('refresh_token')).toBe('keep');
  });
});

describe('the token requests, as upstream makes them', () => {
  it('trades a code for a token, posting it to the token endpoint', async () => {
    const token = await exchangeCodeAsync(
      { clientId: 'client', code: 'abc', redirectUri: REDIRECT_URI },
      DISCOVERY,
    );

    expect(token.accessToken).toBe('access');
    expect(token.refreshToken).toBe('refresh');
    expect(fetchMock.mock.calls[0][0]).toBe(DISCOVERY.tokenEndpoint);
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(Object.fromEntries(sentForm())).toEqual({
      grant_type: 'authorization_code',
      client_id: 'client',
      code: 'abc',
      redirect_uri: REDIRECT_URI,
    });
  });

  it('refuses a code request that has no code', () => {
    expect(() =>
      exchangeCodeAsync(
        { clientId: 'client', code: '', redirectUri: REDIRECT_URI },
        DISCOVERY,
      ),
    ).toThrow('requires a valid authorization `code`');
  });
});

describe('refreshing and revoking, as upstream makes them', () => {
  it('refreshes with a refresh token', async () => {
    const token = await refreshAsync(
      { clientId: 'client', refreshToken: 'r1' },
      DISCOVERY,
    );

    expect(token.accessToken).toBe('access');
    expect(sentForm().get('refresh_token')).toBe('r1');
  });

  it('throws what the server rejects a token request with', async () => {
    answerWith({ error: 'invalid_grant', error_description: 'expired' });

    await expect(
      refreshAsync({ clientId: 'client', refreshToken: 'r1' }, DISCOVERY),
    ).rejects.toMatchObject({ code: 'invalid_grant' });
  });

  it('revokes a token and answers true', async () => {
    answerWith({});

    await expect(
      revokeAsync(
        { token: 't1', tokenTypeHint: TokenTypeHint.RefreshToken },
        DISCOVERY,
      ),
    ).resolves.toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe(DISCOVERY.revocationEndpoint);
    expect(Object.fromEntries(sentForm())).toEqual({
      token: 't1',
      token_type_hint: 'refresh_token',
    });
  });
});

describe('the user info and the request base, as upstream makes them', () => {
  it('asks the user info endpoint with the access token as a bearer', async () => {
    answerWith({ sub: 'user-1' });

    await expect(
      fetchUserInfoAsync({ accessToken: 'tok' }, DISCOVERY),
    ).resolves.toEqual({ sub: 'user-1' });
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');
    expect(fetchMock.mock.calls[0][1].method).toBe('GET');
  });

  it('refuses a user info call when the service has no such endpoint', () => {
    expect(() =>
      fetchUserInfoAsync({ accessToken: 'tok' }, { userInfoEndpoint: '' }),
    ).toThrow('User info endpoint is not defined');
  });

  it('leaves every method of Request to the request that extends it', async () => {
    const request = new Request<object, never>({});

    expect(() => request.getRequestConfig()).toThrow('must be extended');
    expect(() => request.getQueryBody()).toThrow('must be extended');
    await expect(request.performAsync(DISCOVERY)).rejects.toThrow(
      'must be extended',
    );
  });
});

describe('loadAsync, as upstream makes it', () => {
  it('builds the authorization url from the discovery document', async () => {
    const request = await loadAsync(CONFIG, DISCOVERY);
    const url = new URL(request.url ?? '');

    expect(`${url.origin}${url.pathname}`).toBe(
      DISCOVERY.authorizationEndpoint,
    );
    expect(url.searchParams.get('client_id')).toBe('client');
    expect(url.searchParams.get('state')).toBe('fixed');
  });
});

describe('useAutoDiscovery', () => {
  it('starts with nothing and settles on the resolved document', async () => {
    const mounted = mount(() => useAutoDiscovery(DISCOVERY));
    expect(mounted.read()).toBeNull();

    await macrotask();

    expect(mounted.read()).toEqual(DISCOVERY);
  });
});

describe('useAuthRequest', () => {
  it('loads the request from the discovery document, with no result yet', async () => {
    const mounted = mount(() => useAuthRequest(CONFIG, DISCOVERY));
    await macrotask();
    const [request, result, prompt] = tupleOf(mounted);

    expect(request).toMatchObject({
      clientId: 'client',
      url: expect.stringContaining(DISCOVERY.authorizationEndpoint),
    });
    expect(result).toBeNull();
    expect(prompt).toBeTypeOf('function');
  });

  it('refuses to prompt before the request has loaded', async () => {
    const mounted = mount(() => useAuthRequest(CONFIG, null));
    await macrotask();
    const [request, , prompt] = tupleOf(mounted);

    expect(request).toBeNull();
    if (typeof prompt !== 'function') throw new Error('no prompt');
    await expect(prompt()).rejects.toThrow(
      'Cannot prompt to authenticate until the request has finished loading.',
    );
  });
});

describe('the Google and Facebook hooks, which upstream keeps apart from its entry', () => {
  it('takes the client id of the platform, and the code flow off web', async () => {
    const mounted = mount(() =>
      useGoogleAuthRequest({
        iosClientId: 'ios-id',
        redirectUri: REDIRECT_URI,
      }),
    );
    await macrotask();

    expect(tupleOf(mounted)[0]).toMatchObject({
      clientId: 'ios-id',
      responseType: 'code',
      redirectUri: REDIRECT_URI,
    });
  });

  it('loads a Facebook request for the client id it was given', async () => {
    const mounted = mount(() =>
      useFacebookAuthRequest({ clientId: 'fb-id', redirectUri: REDIRECT_URI }),
    );
    await macrotask();

    expect(tupleOf(mounted)[0]).toMatchObject({ clientId: 'fb-id' });
  });
});
