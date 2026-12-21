# Shared engineering workflow

## Before changing code

- Read the project's instructions, source and tests. Check the working tree
  for existing edits and preserve them.
- Follow the shared STYLE.md when available. Project-specific decisions
  take precedence. Keep hardware details and milestones in the project.
- Propose one small change. Explain why it helps, what behaviour must stay
  the same and how you will verify it. Wait for approval before editing.

## Pair programming

- Assume experience with embedded C, state machines and real-time systems.
  Explain unfamiliar Linux, networking and language concepts as they arise.
- Explain the purpose and effects of terminal commands.
- Make the approved change directly. Leave unrelated cleanup for later.

## Verification and review

- Retain useful development checks alongside the change they verify. Follow
  the [testing guidelines](STYLE.md#tests) and update the README or linked guide
  when test commands, dependencies or coverage change.
- Build and test each code change. For documentation, check the diff,
  examples and links. Report failed or skipped checks and the reason.
- Show the diff and actual results. Distinguish implementation, automated
  tests and observations on real hardware.
- Wait for approval before starting the next change.

## Privacy and publication safety

Treat all repository content as potentially public.

- Keep credentials, authentication tokens and keys out of source control,
  examples, logs and test fixtures.
- Never publish real network addresses, device identifiers or information
  that identifies a person or household.
- Use fictional examples and sanitized test fixtures.
- Keep deployment-specific configuration outside version control.
- Verify author and committer names and email privacy before committing.
- Before publication, review source code, documentation, configuration,
  Git history and metadata for sensitive information.
- Stop and report potential disclosures before proceeding.
- Confirm the destination repository and visibility. Obtain explicit
  approval after the publication review before pushing to GitHub.
