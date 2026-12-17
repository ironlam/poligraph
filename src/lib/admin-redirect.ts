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
 * The `next` value the proxy hands to the login page when an admin page is asked for without a
 * session: the page itself with its query, so a link from a report lands where it points. Null for
 * the admin home and the login page, which need no detour.
 */
export function adminLoginNext(pathname: string, search: string): string | null {
  if (!pathname.startsWith("/admin/") || pathname.startsWith("/admin/login")) return null;
  return `${pathname}${search}`;
}

/**
 * Browsers carry a fragment across the redirect to the login page, but never send it to the
 * server. The login page puts it back, so `/admin/retours#<id>` still scrolls to its card.
 */
export function withAdminFragment(target: string, hash: string | null | undefined): string {
  if (!hash || hash === "#" || !hash.startsWith("#") || target.includes("#")) return target;
  if (!/^#[\w-]+$/.test(hash)) return target;
  return `${target}${hash}`;
}
