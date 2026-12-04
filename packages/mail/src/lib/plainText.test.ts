import { describe, expect, it } from "vitest";
import { unindent } from "./plainText";

describe("unindent", () => {
	it("removes the code's indentation and the trailing blank line", () => {
		const text = `Hallo Anna,

            Bitte unterschreiben Sie.

            Link: https://example.test/a
        `;
		expect(unindent(text)).toBe("Hallo Anna,\n\nBitte unterschreiben Sie.\n\nLink: https://example.test/a");
	});

	it("keeps at most one empty line in a row", () => {
		expect(unindent("a\n\n   \n\nb")).toBe("a\n\nb");
	});
});
