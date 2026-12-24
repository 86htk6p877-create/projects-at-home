# Engineering style

Use these defaults alongside the [shared workflow](AGENTS.md).
Project-specific conventions take precedence.

## Design and naming

- Give each module one responsibility. Keep transport, vendor protocols,
  application decisions and configuration separate.
- Design for demonstrated requirements. Keep module boundaries clear and
  introduce shared abstractions when multiple concrete uses justify them.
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
- Keep READMEs at the repository and project roots. Use file headers and
  function comments within source directories.
- Keep the project README focused on purpose, quick start and navigation.
  When a subject needs a guide, put it under `docs/` and link it from the
  README. Create guides as the material develops.
- Maintain one authoritative location for each technical detail. Use
  relative links between guides and check incoming links after moving content.
  Keep project AGENTS.md aligned with the documentation index.
- Update comments and diagrams in the same change as the behaviour they describe.

## Diagrams

- Give each diagram one question to answer. Use a system overview to show
  which components communicate and a separate flowchart for decision logic.
- Use a state diagram when behaviour depends on the current state and the
  events that change it. Include the initial state and relevant timeouts.
- Show implemented behaviour. Keep protocol details and configuration near
  the relevant subsystem and link to them from the overview.

## Docker and Compose

Apply these guidelines to containerized projects. Keep service names, ports
and hardware requirements in the project documentation.

- Give each independently deployed service a clear responsibility. Explain
  what it owns, how it communicates and which data survives replacement.
- Build for the target CPU from a reviewed base image. Use the dependency
  lockfile, separate build tools from the runtime and document the update path.
- Limit the build context to required files. Keep private configuration,
  credentials, local dependencies and logs out of images and version control.
- Run as an unprivileged user. Give each service only the mounts, write
  access and published ports it needs. Verify file ownership on the host.
- Document the restart policy, shutdown signals, log limits and recovery
  from unavailable dependencies. Check process health and service readiness
  separately.
- Test with synthetic data and isolated ports before connecting hardware.
  Document how to switch over, verify operation and roll back without
  running competing instances against shared state.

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

## Network recovery

- Treat a missing network at startup and a dropped connection during use
  as separate failure cases. Keep independent local functions available.
- Bound connection attempts with timeouts. Retry transient failures with
  capped backoff and cancel pending retries on shutdown. Prevent concurrent
  sessions and distinguish invalid credentials from temporary outages.
- After reconnecting, refresh remote state before declaring it current.
  Avoid replaying actions whose outcome is uncertain.
- Record failures and recovery without secrets. Plan bounded diagnostics
  that survive a restart where appropriate. Test recovery without manual
  intervention and keep a separate way to regain access during outage tests.

## Tests

### What to retain

- Keep useful checks written during development in the same pull request
  as the behaviour they exercise. Adapt a working diagnostic before
  writing another test for the same case.
- For a reproducible defect, preserve the smallest reliable reproduction.
  Confirm it fails before the fix and passes afterwards when practical.
- Cover normal operation, failures and boundaries relevant to the change.
  For an inclusive byte limit, check one byte below, at and above the limit.

### How to write a test

- Name the behaviour, condition and expected result. For example,
  `A crossing during cooldown leaves the original deadline unchanged`.
- Arrange the initial state, perform the action, then assert observable
  results. Check important side effects, including what must stay unchanged.
- Keep tests independent of execution order. Control time, simulate external
  services and use isolated temporary storage. Bound waits and clean up
  processes, sockets and files even after a failed assertion.
- Keep default tests offline after installation. Run checks that use real
  credentials or operate hardware separately and explicitly.
- Use synthetic fixtures. Describe the device response or failure each
  fixture represents. Keep secrets and identifying data out of failure output.

### How to document a test

- Give each test file a short header describing its scope and any unusual
  setup, simulated behaviour or side effects. Explain why a fault is
  injected and which guarantee the test protects.
- In the README or its linked testing guide, document prerequisites,
  working directory, commands,
  expected results and how to isolate a failure. Link to the test files.
  Explain what still needs hardware verification.
- In the pull request, report commands run, outcomes and skipped checks.
  Separate simulated results from observations on real devices.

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
