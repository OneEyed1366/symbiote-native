// A case that compiles a whole port runs tsc, which outlasts vitest's default under load
import { vi } from 'vitest';

const COMPILING_TEST_TIMEOUT_MS = 30_000;

vi.setConfig({ testTimeout: COMPILING_TEST_TIMEOUT_MS });
