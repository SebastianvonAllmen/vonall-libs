<!-- The last row of an edit popover that saves by itself: what the saving is doing, and the button that closes it -->
<script lang="ts">
	import type { AutosaveForm } from "$lib/registry/hooks/autosave-form.svelte.js";
	import { Button } from "$lib/registry/ui/button/index.js";
	import * as Popover from "$lib/registry/ui/popover/index.js";

	type Labels = { saving?: string; saved?: string; failed?: string; close?: string };

	let { autosave, labels = {} }: { autosave: AutosaveForm; labels?: Labels } = $props();
</script>

<div class="flex items-center justify-between gap-2">
	<span class="text-xs text-muted-foreground" role="status">
		{#if autosave.status === "waiting" || autosave.status === "saving"}
			{labels.saving ?? "Saving …"}
		{:else if autosave.status === "saved"}
			{labels.saved ?? "Saved"}
		{:else if autosave.status === "failed"}
			{labels.failed ?? "Not saved"}
		{/if}
	</span>
	<Popover.Close>
		{#snippet child({ props })}
			<Button {...props} type="button" variant="outline" class="cursor-pointer">{labels.close ?? "Close"}</Button>
		{/snippet}
	</Popover.Close>
</div>
