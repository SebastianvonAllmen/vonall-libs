# @vonall/base

What every server needs before its first feature. Each part stands alone; nothing here knows SvelteKit except
`./errors`.

| Import | Holds | Runs |
| --- | --- | --- |
| `@vonall/base` | `createLogger`, `fetchWithRetry`, `retry`, `ServiceUnavailableError` | anywhere |
| `@vonall/base/secrets` | `readSecret`, `requireSecret` | Node |
| `@vonall/base/jobs` | `startJob` | Node |
| `@vonall/base/errors` | `createErrors` → `logAndError`, `problem` | SvelteKit server |

## Logger

```ts
import { dev } from "$app/env";
import { createLogger } from "@vonall/base";

export const logger = createLogger({ pretty: dev });
logger.warn("Mail is off", { reason }); // debug, info, warn: (message, context?)
logger.error("Sending failed", { to }, error, id); // error: (message, context?, error?, id?)
```

One JSON object per line in production (`level`, `message`, `context`, `error` with its cause chain, `id`,
`timestamp`), readable lines when `pretty`. `debug` is left out unless `level: "debug"` or `pretty`. The `Logger`
type is what every `@vonall` package takes as its `log` option.

| Option | Default | |
| --- | --- | --- |
| `pretty` | `false` | readable, coloured lines instead of JSON |
| `level` | `"debug"` when pretty, else `"info"` | the lowest level written |
| `write` | the console | where entries go instead: a test's array, another transport |
| `context` | none | `() => LogContext \| undefined`, asked for every entry; its fields are added to the entry's context and win over the call's own of the same name. Undefined adds nothing, and so does a function that throws |

`context` puts who a request acts for on every line it logs, without passing it to each call. The logger knows
nothing of requests: the app keeps them in an `AsyncLocalStorage`, which exists only on the server. A logger that
pages import too must not import `node:async_hooks`, so it reads through a function the server sets at start:

```ts
// $lib/logger.ts, imported by pages and server
let actorFields: () => LogContext | undefined = () => undefined;
export const setLogContext = (fields: () => LogContext | undefined) => (actorFields = fields);
export const logger = createLogger({ pretty: dev, context: () => actorFields() });

// hooks.server.ts
const requestActor = new AsyncLocalStorage<{ userId: string; impersonatedBy?: string }>();
setLogContext(() => {
	const actor = requestActor.getStore();
	return actor && { actor };
});
export const handle = ({ event, resolve }) => requestActor.run({ userId, impersonatedBy }, () => resolve(event));
```

## Secrets

```ts
import { readSecret, requireSecret } from "@vonall/base/secrets";

const smtpPassword = readSecret("SMTP_PASSWORD"); // SMTP_PASSWORD_FILE first, then SMTP_PASSWORD, else undefined
const authSecret = requireSecret("BETTER_AUTH_SECRET"); // throws when missing
```

`<NAME>_FILE` is a path (a Docker secret); its content is trimmed. A named file that cannot be read throws instead
of falling back. Reads `process.env`, so seeds and scripts can use it.

## Calls to other services

```ts
const response = await fetchWithRetry("PDF service", url, { method: "POST", body }, { log: logger });
```

A timeout per attempt (60 s), three attempts, 1 s and 3 s apart. Tried again: network errors, timeouts, 5xx, 429.
Returned at once: every other answer, a 4xx included. After the last attempt it throws `ServiceUnavailableError`
(`service`, `status`, the cause). `retry` and `backoffDelays` are the same loop for anything that is not a fetch.

## Jobs

```ts
import { startJob } from "@vonall/base/jobs";

// in hooks.server.ts init
startJob({ name: "session-cleanup", everyMs: 60_000, run: endExpiredSessions, runAtStart: true, log: logger });
```

Once per process and name (a dev server reloading its hooks adds no second timer). Runs never overlap. A run that
throws is logged and the next still happens. The timer does not keep the process alive. With several app processes
every process runs the job: make the work safe to do twice.

## Errors a person sees

```ts
import { createErrors } from "@vonall/base/errors";

export const { logAndError, problem } = createErrors(logger);
logAndError("Could not save the boat.", cause, { boatId }, 500); // logs under a new id, throws error(500, { message, id, timestamp })
```

The id on the error page is the id in the log. `problem` returns the same body instead of throwing, for code that
returns its errors.
