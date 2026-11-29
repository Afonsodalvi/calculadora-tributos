// The dev server (npm run dev) forwards /api to the calculator. The page it serves has its own
// origin (http://localhost:<VITE_PORT>), which the calculator would refuse as another site, so only
// THAT Origin is dropped on the way; any other site keeps its Origin and the calculator answers 403.
// Compared with the Host the browser sent to Vite (it follows Vite's port even when it moves).

/** The request's Origin is the dev server's own page. */
export function origemDoProprioDev(origin: string | string[] | undefined, host: string | string[] | undefined): boolean {
  if (origin == null || Array.isArray(origin) || Array.isArray(host) || !host) return false;
  return origin.replace(/^https?:\/\//, '').toLowerCase() === host.toLowerCase();
}
