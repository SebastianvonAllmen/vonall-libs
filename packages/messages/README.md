# @vonall/messages

`defineMessages({ en, de })` for the Libraries' strings: `{ m, configure }`. A Product calls
`configureMessages({ locale: LOCALE })` once from the module its root layout imports; the packages read `m()`.
`locale` is the app's BCP-47 tag ("de-CH"); anything but German means English. Reading before configuring throws in
development and falls back to English elsewhere.

## In a Product

```ts
// src/lib/messages.ts, imported by the root layout and by the server wiring
import { configureMessages } from "@vonall/messages";
import { configureAuthMessages } from "@vonall/auth";
import { LOCALE } from "./config.js";

configureMessages({ locale: LOCALE }); // every @vonall package at once
configureAuthMessages({ overrides: { resetTitle: "Neues Passwort" } }); // other words for one package: any of its keys
```

One call sets the language of all packages. A package's own `configure<Package>Messages` is only needed for
`overrides`, or with `locale` for a language of its own. Add `@vonall/messages` to the Product's dependencies to
import it.

## In a package

```ts
// src/lib/messages.ts
import { defineMessages } from "@vonall/messages";

const en = { save: "Save", saved: (count: number) => `${count} saved` };
const de: typeof en = { save: "Speichern", saved: (count) => `${count} gespeichert` };

export const { m, configure: configureBoatMessages } = defineMessages({ en, de });
// in a component: {m().save}
```

A key missing in one language is a type error. `languageOf(locale)` gives `"en" | "de"` for code that needs it.
