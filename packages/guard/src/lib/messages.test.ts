import { describe, expect, it } from "vitest";
import { configureGuardMessages, de, en, m } from "./messages";

describe("messages", () => {
	it("has every key in both languages", () => {
		expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort());
	});

	it("takes the locale and overrides", () => {
		configureGuardMessages({ locale: "de-CH", overrides: { forbidden: "Nein." } });
		expect(m().forbidden).toBe("Nein.");
		configureGuardMessages({ locale: "en" });
		expect(m()).toEqual(en);
	});
});
