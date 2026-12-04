/**
 * The package's UI strings, in English and German (Swiss spelling). A Product calls configureGuardMessages once, from
 * a module its server wiring imports, with its locale ("de-CH") and the few words it wants differently; the guards
 * read `m()`. A new string in a release needs no Product change.
 */
import { defineMessages } from "@vonall/messages";

export const en = {
	/** What a signed-in user is told when a guard refuses the call. */
	forbidden: "You are not allowed to do this.",
};

export type GuardMessages = typeof en;

export const de: GuardMessages = {
	forbidden: "Dazu sind Sie nicht berechtigt.",
};

export const { m, configure: configureGuardMessages } = defineMessages({ en, de });
