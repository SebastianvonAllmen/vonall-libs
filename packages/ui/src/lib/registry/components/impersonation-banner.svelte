<!--
	The bar that says an admin is acting as someone else, with the button that ends it. Show it on every page while
	the session is an impersonation, above everything: nobody should forget whose account they are in.
-->
<script lang="ts" module>
	export const en = { prefix: "Impersonation: you are acting as", stop: "Stop" };
	export const de: typeof en = { prefix: "Impersonation: Sie handeln als", stop: "Beenden" };
</script>

<script lang="ts">
	import { UserRoundSearch } from "@lucide/svelte";

	let {
		user,
		stop,
		labels = {},
	}: {
		/** The user the admin acts as */
		user: { name: string; email: string };
		/** Ends the impersonation. Returns false when it failed; else the browser leaves the page */
		stop: () => Promise<boolean | void>;
		labels?: Partial<typeof en>;
	} = $props();

	const t = $derived({ ...en, ...labels });

	let stopping = $state(false);
	async function end() {
		stopping = true;
		try {
			// Stays disabled while the browser leaves the page
			if ((await stop()) === false) stopping = false;
		} catch {
			stopping = false;
		}
	}
</script>

<!-- 2rem high: a layout that keeps it at the top counts that in, e.g. as --banner-height for a sidebar below it -->
<div role="status" data-testid="impersonation-banner" class="flex h-8 items-center justify-center gap-2 bg-destructive px-3 text-sm text-white">
	<UserRoundSearch class="size-4 shrink-0" />
	<span class="truncate">
		{t.prefix} <strong class="font-semibold">{user.name}</strong>
		{#if user.name !== user.email}
			<span class="hidden sm:inline">({user.email})</span>
		{/if}
	</span>
	<button type="button" class="shrink-0 cursor-pointer font-semibold underline underline-offset-2 disabled:cursor-default disabled:opacity-60" onclick={end} disabled={stopping}>
		{t.stop}
	</button>
</div>
