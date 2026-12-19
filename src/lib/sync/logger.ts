/**
 * Logger for the sync services.
 *
 * A sync runs in two places with two readers. In a terminal (a script, a GitHub Actions job) a
 * person follows the run: the line is printed as written, indentation and blank lines included.
 * On Vercel (an Inngest function, a cron route) nobody watches: each call becomes one JSON line
 * carrying its level, the sync it comes from and its fields, so a run can be filtered and counted.
 *
 * It writes through `console`, so the platform keeps the level it derives from the method and a
 * test can still spy on `console.log`, `console.warn` or `console.error`.
 */

export type LogFields = Record<string, unknown>;

export interface SyncLogger {
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
}

type Level = "info" | "warn" | "error";

const WRITE: Record<Level, (line: string) => void> = {
  info: (line) => console.log(line),
  warn: (line) => console.warn(line),
  error: (line) => console.error(line),
};

function isStructured(): boolean {
  return Boolean(process.env.VERCEL);
}

/** An `Error` serializes to `{}`: keep what a reader needs to find it. */
function serialize(value: unknown): unknown {
  if (value instanceof Error) return { name: value.name, message: value.message };
  return value;
}

function readable(value: unknown): string {
  if (value instanceof Error) return value.message;
  return typeof value === "string" ? value : JSON.stringify(value);
}

function write(level: Level, scope: string, message: string, fields?: LogFields): void {
  if (isStructured()) {
    const entry: LogFields = { level, scope, msg: message.trim() };
    for (const [key, value] of Object.entries(fields ?? {})) entry[key] = serialize(value);
    WRITE[level](JSON.stringify(entry));
    return;
  }

  const suffix = Object.entries(fields ?? {})
    .map(([key, value]) => ` ${key}=${readable(value)}`)
    .join("");
  WRITE[level](message + suffix);
}

/** `scope` names the sync, as in `createSyncLogger("rne")`. */
export function createSyncLogger(scope: string): SyncLogger {
  return {
    info: (message, fields) => write("info", scope, message, fields),
    warn: (message, fields) => write("warn", scope, message, fields),
    error: (message, fields) => write("error", scope, message, fields),
  };
}
