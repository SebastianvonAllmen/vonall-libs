// SvelteKit's ambient types for the package's own check; a Product declares its own App namespace. The error body is
// what the guards answer a refused call with.
declare global {
	namespace App {
		interface Error {
			id: string;
			timestamp: string;
		}
	}
}

export {};
