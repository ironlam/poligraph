/**
 * Where the admin login sends the browser after success. Only same-origin admin paths pass:
 * `//evil.example` and `/\evil.example` are protocol-relative in browsers and would leave the site.
 */
export function safeAdminRedirect(next: string | null | undefined): string {
  if (!next || !next.startsWith("/admin/") || next.startsWith("//") || next.includes("\\")) {
    return "/admin";
  }
  if (next.startsWith("/admin/login")) return "/admin";
  return next;
}

/**
 * The login page URL for an admin request that has no valid session. The requested page and its
 * query ride along in `next`, so a link to `/admin/affaires/<id>/edit` lands there after login
 * instead of on the dashboard. The login page runs `next` through `safeAdminRedirect` on the way out.
 */
export function adminLoginUrl(pathname: string, search: string, base: string | URL): URL {
  const login = new URL("/admin/login", base);
  if (pathname !== "/admin" && pathname !== "/admin/") {
    login.searchParams.set("next", `${pathname}${search}`);
  }
  return login;
}
