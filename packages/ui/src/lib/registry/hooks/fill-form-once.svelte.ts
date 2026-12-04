import { untrack } from "svelte";

/**
 * Fills an edit form from the record it edits once per record, not again on every refresh of
 * that record. A list is often refreshed while a form of one of its records is open (by
 * saving another form), and filling again would replace what is being typed with the stored
 * values, which then were saved instead. Call it during component initialisation.
 *
 * @param key which record is edited (e.g. its id); filling again only when it changes
 * @param fill sets the form's fields from the record
 */
export function fillFormOnce(key: () => unknown, fill: () => void): void {
	let filledFor: { key: unknown } | null = null;
	$effect(() => {
		const current = key();
		untrack(() => {
			if (filledFor !== null && filledFor.key === current) return;
			filledFor = { key: current };
			fill();
		});
	});
}
