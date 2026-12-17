const PARSE_BASE = "https://admin.invalid";
const FALLBACK = "/admin";

/**
 * Where the admin login sends the browser after success. Only same-origin admin paths pass:
 * `//evil.example` and `/\evil.example` are protocol-relative in browsers and would leave the site.
 * The value is resolved the way a browser would (dot segments, encoded dots, stripped control
 * characters) and the resulting path is checked again, so `/admin/../x` cannot leave `/admin`.
 */
export function safeAdminRedirect(next: string | null | undefined): string {
  if (!next || !next.startsWith("/admin/") || next.startsWith("//") || next.includes("\\")) {
    return FALLBACK;
  }
  if (hasControlCharacter(next)) return FALLBACK;

  let url: URL;
  try {
    url = new URL(next, PARSE_BASE);
  } catch {
    return FALLBACK;
  }
  if (url.origin !== PARSE_BASE) return FALLBACK;

  const { pathname, search } = url;
  if (!pathname.startsWith("/admin/")) return FALLBACK;
  if (pathname === "/admin/login" || pathname.startsWith("/admin/login/")) return FALLBACK;
  return `${pathname}${search}`;
}

function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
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
