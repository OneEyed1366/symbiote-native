---
paths:
  - 'packages/react-migrator/src/port/vue-sfc/body-derived*.ts'
  - 'packages/react-migrator/src/port/maps*.test.ts'
---
Before changing `foldSteppedLets` or touching `body-derived.ts` refusals, read the `symbiote-migrator-body-derived` skill. In short:
- Multi-`let` groups fold into one `useMemo` only when JSX-free and prop-initialised; `ASSIGNED` in `body-derived-ports.test.ts` pins the refusal for literal `let` groups.
- Never exclude uninitialised `let` from single-var folds (`MapHeatmap` regresses), and never skip JSX on single-var folds (`maplibre.test.ts` ref-spread regresses).
- Verify with `body-derived-ports.test.ts`, `body-derived-branches.test.ts`, and `baseline.mjs all maps` / `all maplibre`.
