---
name: symbiote-recording-host-tags
description: Read before testing native view tags, findNodeHandle, gesture attachment, or Reanimated worklet registration with installRecordingFabric. The recording host reports a sentinel tag after commit; use a real host to prove native identity or a stable test mapping for headless lifecycle checks.
---

# Recording host and native tags

`installRecordingFabric()` records authored nodes and commits, but does not allocate Fabric tags. Its `committedRecordOf` returns `undefined` before the node is committed and a record with `NO_TAG` (`-1`) afterward. `findNodeHandle` uses that record, so a returned `-1` under this host does not establish that a production host attached to an invalid tag.

For a headless test of tag routing, wrap the installed host's `committedRecordOf`: first call the original and preserve its `undefined` before commit; once it returns a record, return that record with a stable positive test tag per node in a `WeakMap`. Assert that the native mock receives the tags belonging to the expected authored nodes, and that cleanup drops the same handler IDs. See `packages/react-migrator/src/svelte/legacy-refresh-upstream.test.ts`.

Vue's `onMounted` for a migrated kept class can run before the engine's queued surface commit. `flushOps()` only applies operations and does not publish the surface; a positive tag mapping cannot help until a committed record exists. The Vue kept-class bridge calls `flushScheduledCommits()` before `reportMounted` and `reportUpdated`, matching the existing Vue effect bridge. Verify this with `packages/react-migrator/src/port/vue-sfc/legacy-refresh-upstream.test.ts`: it maps committed tags and checks attach against both scroll and refresh nodes. Attach alone does not establish that `waitFor` resolves to the refresh handler; assert that relation separately.

When checking Reanimated worklet registration, select `WorkletEventHandler.native` explicitly: the unsuffixed module resolves to the web implementation in headless tests, where `registerForEvents` and `unregisterFromEvents` are no-ops. Run the native handler and mock only its native event-registration boundary; assert the registered event and mapped tag, then that cleanup unregisters the returned ID. See `packages/reanimated/src/react/keyboard-controller-runtime.test.ts`.

`find` and `findAll` filter `tree.authored`, an append-only creation log that never drops removed nodes: after a `{#key}` or `{#if}` re-mount `find` returns the OLD detached node. For live assertions intersect `findAll` handles with `fabric.subtreesOf([rootHandle])` (`rootHandle` found by walking `fabric.parentOf` up from a known child). In `subtreesOf` under `mount` from `@symbiote-native/svelte`, two `RCTView`s are baseline overhead (`#surface` plus `createRootElement` mount container), and Svelte `{#if}` anchors appear in `subtreesOf` without being Fabric views (`viewName === 'RCTView'` skips them).

This verifies the JavaScript lifecycle and mapping under a simulated tag allocator. A test using the real native host is needed to establish actual Fabric tags and device attachment. Source of truth: `core/test-utils/src/recording-host.ts`, `core/engine/src/imperative.ts` and the adapter's `findNodeHandle`.
