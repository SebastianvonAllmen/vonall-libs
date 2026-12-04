// edu-ID releases the IDs of a person's linked organisations (swissEduIDLinkedAffiliationUniqueID) and an ID of its
// own (swissEduPersonUniqueID, "…@eduid.ch"), as far as the Resource Registry asks for them.
const UNIQUE_ID_CLAIMS = ["swissEduIDLinkedAffiliationUniqueID", "swissEduPersonUniqueID", "eduPersonUniqueID"];

/**
 * A person's unique ID at one organisation ("13696309@bfh.ch" for the scope "bfh.ch") among the claims of an edu-ID
 * login, null when the claims hold none.
 */
export function uniqueIdFromClaims(claims: Record<string, unknown>, scope: string): string | null {
	const wanted = `@${scope.trim().toLowerCase()}`;
	const values = UNIQUE_ID_CLAIMS.flatMap((claim) => {
		const value = claims[claim];
		return (Array.isArray(value) ? value : [value]).filter((v): v is string => typeof v === "string");
	});
	return values.find((v) => v.trim().toLowerCase().endsWith(wanted))?.trim() ?? null;
}
