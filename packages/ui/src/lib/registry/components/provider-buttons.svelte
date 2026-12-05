<!--
	The buttons of the login providers (Google, GitHub, an organisation's own). The first `primary` are always
	there; the others appear behind "Show more", so the login the app wants people to use stands alone.
-->
<script lang="ts" module>
	import type { Component } from "svelte";

	export type Provider<Id extends string = string> = {
		/** What `onSelect` gets, e.g. better-auth's provider id. Typed as written: `"google" | "github"` */
		id: Id;
		/** The whole text of the button: "Continue with Google" */
		label: string;
		icon?: Component;
	};

	export const en = { more: "Show more" };
	export const de: typeof en = { more: "Mehr anzeigen" };
</script>

<script lang="ts" generics="Id extends string">
	import { Button } from "$lib/registry/ui/button/index.js";

	let {
		providers,
		onSelect,
		primary = providers.length,
		showAll = $bindable(false),
		disabled = false,
		labels = {},
	}: {
		providers: Provider<Id>[];
		/** Starts the login with the provider; the buttons stay disabled until it settles (the browser usually leaves) */
		onSelect: (id: Id) => void | Promise<void>;
		/** How many providers show before "Show more". Default: all */
		primary?: number;
		/** Whether the others show too */
		showAll?: boolean;
		disabled?: boolean;
		labels?: Partial<typeof en>;
	} = $props();

	const t = $derived({ ...en, ...labels });
	const shown = $derived(showAll ? providers : providers.slice(0, primary));

	let busy = $state(false);
	async function start(id: Id) {
		busy = true;
		try {
			await onSelect(id);
		} finally {
			busy = false;
		}
	}
</script>

<div class="flex flex-col gap-4">
	{#each shown as provider (provider.id)}
		<Button type="button" variant="outline" class="w-full cursor-pointer" disabled={busy || disabled} onclick={() => start(provider.id)}>
			{#if provider.icon}
				<provider.icon />
			{/if}
			{provider.label}
		</Button>
	{/each}
	{#if !showAll && primary < providers.length}
		<Button type="button" variant="link" class="h-auto cursor-pointer p-0 text-sm text-muted-foreground" onclick={() => (showAll = true)}>
			{t.more}
		</Button>
	{/if}
</div>
