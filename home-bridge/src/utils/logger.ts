/** Shared console output for bridge diagnostics. */

/** Prefix a safe diagnostic message with local wall-clock time. No redaction is applied. */
export function log(message: string): void {
    console.log(`${new Date().toLocaleString()} - ${message}`);
}
