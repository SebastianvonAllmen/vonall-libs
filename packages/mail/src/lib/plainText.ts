/**
 * The plain text of a mail as written in an indented template literal: every line without the code's indentation, no
 * empty lines at the start or the end, at most one empty line in a row.
 */
export function unindent(text: string): string {
	return text
		.split("\n")
		.map((line) => line.trim())
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}
