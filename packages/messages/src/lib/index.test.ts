import { afterEach, describe, expect, it } from "vitest";
import { configureMessages, defineMessages, languageOf } from "./index";

const en = { hello: "Hello", count: (n: number) => `${n} things` };
const de = { hello: "Hallo", count: (n: number) => `${n} Dinge` };

describe("defineMessages", () => {
	const env = process.env.NODE_ENV;
	afterEach(() => {
		process.env.NODE_ENV = env;
	});

	it("picks the language from a locale and takes overrides", () => {
		const { m, configure } = defineMessages({ en, de });
		configure({ locale: "de-CH", overrides: { hello: "Grüezi" } });
		expect(m().hello).toBe("Grüezi");
		expect(m().count(2)).toBe("2 Dinge");
		configure({ locale: "en-GB" });
		expect(m()).toEqual(en);
	});

	it("answers in English when nothing configured it, except in development, where it throws", () => {
		const { m } = defineMessages({ en, de });
		expect(m().hello).toBe("Hello");
		process.env.NODE_ENV = "development";
		expect(() => m()).toThrow(/configure/);
	});

	it("takes the language of the whole app, with a package's own words or its own language on top", () => {
		const first = defineMessages({ en, de });
		const second = defineMessages({ en, de });
		process.env.NODE_ENV = "development";
		configureMessages({ locale: "de-CH" });
		// No throw: the app's one call configured them all
		expect(first.m().hello).toBe("Hallo");
		second.configure({ overrides: { hello: "Grüezi" } });
		expect(second.m().hello).toBe("Grüezi");
		expect(second.m().count(1)).toBe("1 Dinge");
		second.configure({ locale: "en" });
		expect(second.m().hello).toBe("Hello");
		expect(first.m().hello).toBe("Hallo");
		// Later packages follow a change of the app's language
		configureMessages({ locale: "en-GB" });
		expect(first.m().hello).toBe("Hello");
		(globalThis as Record<symbol, { language: string | null }>)[Symbol.for("@vonall/messages")].language = null;
	});

	it("maps any locale to one of the two languages", () => {
		expect(languageOf("de-CH")).toBe("de");
		expect(languageOf("de")).toBe("de");
		expect(languageOf("fr-CH")).toBe("en");
		expect(languageOf("en-GB")).toBe("en");
	});
});
