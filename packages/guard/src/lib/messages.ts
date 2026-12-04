/**
 * The package's UI strings, in English and German (Swiss spelling). A Product calls configureGuardMessages once,
 * from a module its server wiring imports, with its LOCALE and the few words it wants differently; the guards read
 * `m()`. A new string in a release needs no Product change.
 */
export const en = {
	forbidden: "You are not allowed to do this.",
};

export type GuardMessages = typeof en;

export const de: GuardMessages = {
	forbidden: "Dazu sind Sie nicht berechtigt.",
};

export type Locale = "en" | "de";

let current: GuardMessages = en;

export function configureGuardMessages({ locale, overrides }: { locale: Locale; overrides?: Partial<GuardMessages> }) {
	current = { ...(locale === "de" ? de : en), ...overrides };
}

/** The configured messages. */
export const m = (): GuardMessages => current;
