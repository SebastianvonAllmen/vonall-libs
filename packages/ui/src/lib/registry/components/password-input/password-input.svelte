<script lang="ts">
	import { Input } from "$lib/registry/ui/input/index.js";
	import { cn } from "$lib/utils.js";
	import { Eye, EyeOff } from "@lucide/svelte";
	import type { HTMLInputAttributes } from "svelte/elements";

	// A password field whose text can be shown, to check what was typed
	// Also takes the attributes of a remote form's field (`field.as("text")`): the toggle's type, set after them, wins
	let {
		value = $bindable(""),
		class: className,
		showLabel = "Show password",
		hideLabel = "Hide password",
		...rest
	}: Omit<HTMLInputAttributes, "files" | "value"> & { value?: string | number; showLabel?: string; hideLabel?: string } = $props();
	let shown = $state(false);
</script>

<!-- The toggle is left out of the Tab order, and a click on it keeps the caret in the field: Tab goes straight to the next field -->
<div class="relative">
	<Input {...rest} type={shown ? "text" : "password"} bind:value class={cn("pr-9", className)} />
	<button
		type="button"
		class="absolute inset-y-0 right-0 flex w-9 cursor-pointer items-center justify-center text-muted-foreground hover:text-foreground"
		aria-label={shown ? hideLabel : showLabel}
		aria-pressed={shown}
		tabindex={-1}
		onmousedown={(e) => e.preventDefault()}
		onclick={() => (shown = !shown)}
	>
		{#if shown}
			<EyeOff class="size-4" />
		{:else}
			<Eye class="size-4" />
		{/if}
	</button>
</div>
