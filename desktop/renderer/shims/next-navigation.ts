/**
 * Just enough of next/navigation for the dashboard: it only ever calls
 * router.push and router.replace between /portfolio and /portfolio/dashboard.
 * The router object is one constant, as Next's is: the dashboard lists it in
 * an effect's dependencies, and a new object each render would rerun it.
 */
const listeners = new Set<() => void>();

export function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
}

export const getPath = () => window.location.pathname;

export function navigate(href: string, replace = false) {
  if (replace) window.history.replaceState(null, "", href);
  else window.history.pushState(null, "", href);
  listeners.forEach((l) => l());
}

const router = {
  push: (href: string) => navigate(href),
  replace: (href: string) => navigate(href, true),
  back: () => window.history.back(),
  forward: () => window.history.forward(),
  refresh: () => window.location.reload(),
  prefetch: () => {},
};

export function useRouter() {
  return router;
}

export function usePathname() {
  return getPath();
}
