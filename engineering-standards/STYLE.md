# Engineering style

Use these defaults alongside the [shared workflow](AGENTS.md).
Project-specific conventions take precedence.

## Design and naming

- Give each module one responsibility. Keep transport, vendor protocols,
  application decisions and configuration separate.
- Introduce abstractions when a concrete use case needs them.
- Name constants by purpose. Include units in names for measured quantities.
- Phrase booleans as predicates, such as `isReady` or `hasExpired`.
- Explain constraints and design decisions in comments.

## Module and function documentation

- Start each source file with a brief header describing its responsibility
  and any important boundary or side effect. For TypeScript, use a JSDoc
  block with `@file` and the filename, `@brief` and a one-line summary, then
  sections for responsibilities, design considerations and dependencies.
  Describe dependencies by role. Leave authorship and revision history to Git.
- Add a short documentation comment above each named function. In TypeScript,
  use `/** ... */` so editors can display it on hover. Describe the contract,
  including units, side effects and failure cases when relevant. Let the
  signature describe parameter types.
- Keep READMEs at the repository and project roots. Document protocols,
  module interactions and operational procedures in the project README.
  Use file headers and function comments within source directories.
- Update comments and diagrams in the same change as the behaviour they describe.

## Library selection and code reuse

- Prefer existing, proven implementations wherever practical.
- Avoid reinventing functionality already provided by established
  libraries.
- Evaluate implementation options in this order:
    1. Language features and built-in standard libraries.
    2. Existing project dependencies.
    3. Established, well-maintained third-party libraries.
    4. Custom implementation.
- Justify new dependencies and custom implementations.
- Consider maintainability, security, reliability, performance,
  licensing and dependency footprint when selecting libraries.
- Avoid introducing dependencies for trivial functionality.

## Time, input and failures

- Measure elapsed time with a monotonic clock so wall-clock adjustments
  cannot change a timeout. Use wall-clock timestamps for logs.
- Bound input sizes before buffering. Parse external data, then validate
  its structure and values before passing it to application logic.
- Distinguish parsing, validation and application errors. Preserve useful
  diagnostic context and handle or propagate each failure.
- Keep credentials out of source, fixtures and logs. Log only the fields
  needed for diagnosis.

## Tests

- Make tests deterministic. Control time and simulate external devices
  when testing application decisions.
- Cover normal operation, failure paths and boundaries. For an inclusive
  size limit, test one byte below, exactly at and one byte above the limit.
- Add a regression test when fixing a reproducible defect.

## TypeScript

- Enable strict checking. Use `unknown` for untrusted values and narrow
  their types with runtime checks. Avoid `any`.
- Declare function return types explicitly. Prefer `const` for bindings
  that never need reassignment.
- Prefer `async` and `await` for sequential asynchronous operations.
- Use named exports for shared functions and types.
- Use four spaces, double quotes, semicolons and same-line opening braces.

```typescript
const MAX_BODY_SIZE_BYTES = 64 * 1024;

export function isBodyTooLarge(sizeBytes: number): boolean {
    return sizeBytes > MAX_BODY_SIZE_BYTES;
}
```
