/**
 * The package's UI strings, in English and German (Swiss spelling). A Product calls configure__PASCAL__Messages once,
 * from a module its root layout and its server wiring import, with its locale ("de-CH") and the few words it wants
 * differently; components and server code read `m()`. A new string in a release needs no Product change.
 */
import { defineMessages } from "@vonall/messages";

export const en = {
	example: "Example",
};

export type __PASCAL__Messages = typeof en;

export const de: __PASCAL__Messages = {
	example: "Beispiel",
};

export const { m, configure: configure__PASCAL__Messages } = defineMessages({ en, de });
