/**
 * @file logger.ts
 * @brief Write timestamped bridge diagnostics.
 *
 * Responsibilities
 * - Prefix each console message with local wall-clock time.
 *
 * Design considerations
 * - Callers must remove sensitive fields before logging. Use a monotonic clock
 *   for elapsed time.
 *
 * Dependencies
 * - JavaScript Date and the Node.js console.
 */

/** Prefix a safe diagnostic message with local wall-clock time. No redaction is applied. */
export function log(message: string): void {
    console.log(`${new Date().toLocaleString()} - ${message}`);
}
