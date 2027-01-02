// Hermes has no `FinalizationRegistry`, and `@angular/core` >=22.2 builds one at module load
// Cleanup callbacks never fire, which only costs Angular's signal debug bookkeeping

// Module marker: without it this file is a global script, and a program that pulls in both
// the source and its emitted .d.ts sees InertFinalizationRegistry declared twice in global scope.
export {};

class InertFinalizationRegistry {
  register(): void {}

  unregister(): boolean {
    return false;
  }
}

if (typeof globalThis.FinalizationRegistry === 'undefined') {
  Object.defineProperty(globalThis, 'FinalizationRegistry', {
    value: InertFinalizationRegistry,
    configurable: true,
    writable: true,
  });
}
