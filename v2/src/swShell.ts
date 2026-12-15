// Which precached page a navigation's shell is (src/sw.ts): the path under the worker's
// scope, "index.html" for a folder. Pure, so it is tested without a worker.

/** "app.html", "v2/index.html", "index.html"…; null outside the scope. */
export function shellPath(url: string, scope: string): string | null {
  const target = new URL(url);
  const root = new URL(scope);
  if (target.origin !== root.origin || !target.pathname.startsWith(root.pathname)) return null;
  const rel = target.pathname.slice(root.pathname.length);
  return rel === '' || rel.endsWith('/') ? `${rel}index.html` : rel;
}
