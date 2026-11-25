# StockWise — Test Suite Plan (Phase 2+)

Automated test suites will be added alongside business logic in Phase 2 and beyond.

## Planned Structure

- `tests/unit/` — Pure domain utilities, decimal math helpers, and validation rules.
- `tests/integration/` — Server actions, atomic stock transactions, and role-based access enforcement.
- `tests/e2e/` — Core operational flows (production recording, sales recording, low-stock alerts).

## Current Status (Phase 1)

No automated test runner or test cases are implemented yet. Verification in Phase 1 covers dependency installation, TypeScript type checking (`npx tsc --noEmit`), ESLint (`npm run lint`), and the Next.js production build (`npm run build`).
