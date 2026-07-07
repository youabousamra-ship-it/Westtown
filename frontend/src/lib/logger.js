// Dev-only error logger: keeps error visibility during development
// without leaking console output in production builds.
export function logError(...args) {
  if (process.env.NODE_ENV !== "production") {
    // eslint-disable-next-line no-console
    console.error(...args);
  }
}
