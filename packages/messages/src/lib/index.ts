/**
 * The strings of a Library in English and German (Swiss spelling), configured once by the Product with its locale:
 * `const { m, configure } = defineMessages({ en, de })`. Every package exposes its `configure…Messages` and reads
 * `m()`; a key missing in one language is a type error, and reading before configuring throws in development (an
 * app that forgot its `messages.ts` would otherwise run in English without a sign).
 */
export type Language = "en" | "de";

/** A BCP-47 tag ("de-CH", "en-GB") or a bare language; anything but German means English. */
export function languageOf(locale: string): Language {
	return locale.toLowerCase().split(/[-_]/)[0] === "de" ? "de" : "en";
}

/** `locale`: a language for this package alone; without it the one of `configureMessages` holds. */
export type Configure<T> = (options: { locale?: string; overrides?: Partial<T> }) => void;

// One place for the whole app, also when two versions of this package are installed side by side
const SHARED = Symbol.for("@vonall/messages");
type Shared = { language: Language | null };
const shared = ((globalThis as { [SHARED]?: Shared })[SHARED] ??= { language: null });

/**
 * The language of every `@vonall` package at once: `configureMessages({ locale: LOCALE })`, in the module the root
 * layout and the server wiring import. A package's own `configure…Messages({ overrides })` is then only for other
 * words, or with `locale` for a language of its own.
 */
export function configureMessages(options: { locale: string }): void {
	shared.language = languageOf(options.locale);
}

export function defineMessages<T extends Record<string, unknown>>(languages: { en: T; de: T }): { m: () => T; configure: Configure<T> } {
	let own: Language | null = null;
	let overrides: Partial<T> | undefined;
	// Built once per language, not at every read
	const built = new Map<string, T>();
	const strings = (language: Language): T => {
		let current = built.get(language);
		if (!current) built.set(language, (current = overrides ? { ...languages[language], ...overrides } : languages[language]));
		return current;
	};
	return {
		m: () => {
			const language = own ?? shared.language;
			if (language) return strings(language);
			if (typeof process !== "undefined" && process.env.NODE_ENV === "development") {
				throw new Error("@vonall messages read before being configured: the app's messages module (configureMessages({ locale })) has not run");
			}
			return languages.en;
		},
		configure: ({ locale, overrides: given }) => {
			own = locale === undefined ? null : languageOf(locale);
			overrides = given;
			built.clear();
		},
	};
}
