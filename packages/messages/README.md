# @vonall/messages

`defineMessages({ en, de })` for the Libraries' strings: `{ m, configure }`. A Product calls each package's
`configure…Messages({ locale: LOCALE, overrides })` once from the module its root layout imports; the package reads
`m()`. `locale` is the app's BCP-47 tag ("de-CH"); anything but German means English. Reading before configuring
throws in development and falls back to English elsewhere.

## In a Product

```ts
// src/lib/messages.ts, imported by the root layout and by the server wiring
import { configureAuthMessages } from "@vonall/auth";
import { configureMailMessages } from "@vonall/mail";
import { LOCALE } from "./config.js";

configureAuthMessages({ locale: LOCALE, overrides: { resetTitle: "Neues Passwort" } }); // overrides: any of the package's keys
configureMailMessages({ locale: LOCALE });
```

Every `@vonall` package with strings exports its `configure<Package>Messages`; its keys are the type of `overrides`.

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
