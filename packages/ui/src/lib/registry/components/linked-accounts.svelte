<!--
	The logins an account can use besides its password: each provider with a button to link or unlink it. It knows
	nothing of the auth library: the page says which are linked and the callbacks do the calls.
-->
<script lang="ts" module>
	import type { Component } from "svelte";

	export const en = {
		title: "Linked accounts",
		description: "The logins you can sign in with.",
		linked: "Linked",
		notLinked: "Not linked",
		link: "Link",
		unlink: "Unlink",
		lastLogin: "Your only way to sign in: it stays linked.",
		failed: "That did not work. Try again.",
	};
	export const de: typeof en = {
		title: "Verknüpfte Konten",
		description: "Die Logins, mit denen Sie sich anmelden können.",
		linked: "Verknüpft",
		notLinked: "Nicht verknüpft",
		link: "Verknüpfen",
		unlink: "Trennen",
		lastLogin: "Ihr einziger Weg, sich anzumelden: bleibt verknüpft.",
		failed: "Das hat nicht geklappt. Versuchen Sie es nochmals.",
	};

	export type LinkProvider<Id extends string = string> = { id: Id; name: string; icon?: Component };
	/** A login the account is linked with: the provider, and the id `unlink` needs (better-auth: the account's `id`) */
	export type LinkedAccount = { providerId: string; id: string };
</script>

<script lang="ts" generics="Id extends string">
	import { Button } from "$lib/registry/ui/button/index.js";
	import { Link2, Unlink } from "@lucide/svelte";

	let {
		providers,
		linked,
		link,
		unlink,
		hasPassword = false,
		labels = {},
	}: {
		providers: LinkProvider<Id>[];
		/** The provider logins the account has; never the password login */
		linked: LinkedAccount[];
		/** Starts linking: the browser usually leaves for the provider. Returns the message of an error */
		link: (id: Id) => Promise<string | undefined | void>;
		/** Unlinks. Returns the message of an error; afterwards the page gives the new `linked` */
		unlink: (account: LinkedAccount) => Promise<string | undefined | void>;
		/** The account has a password: then the last provider may go too. Without one the last login stays */
		hasPassword?: boolean;
		labels?: Partial<typeof en>;
	} = $props();

	const t = $derived({ ...en, ...labels });
	// Unlinking the only login would lock the person out
	const onlyLogin = $derived(!hasPassword && linked.length <= 1);

	let busy = $state<string | null>(null);
	let error = $state("");

	async function run(id: string, call: () => Promise<string | undefined | void>) {
		busy = id;
		error = "";
		try {
			error = (await call()) || "";
		} catch {
			error = t.failed;
		} finally {
			busy = null;
		}
	}
</script>

<div class="space-y-6">
	<div class="space-y-1">
		<h3 class="text-lg font-medium">{t.title}</h3>
		<p class="text-sm text-muted-foreground">{t.description}</p>
	</div>

	{#if error}
		<p class="text-sm text-destructive" role="alert">{error}</p>
	{/if}

	<ul class="grid gap-4">
		{#each providers as provider (provider.id)}
			{@const account = linked.find((one) => one.providerId === provider.id)}
			<li class="flex items-center justify-between gap-4 rounded-lg border bg-muted/30 p-4">
				<div class="flex min-w-0 items-center gap-4">
					{#if provider.icon}
						<div class="flex items-center justify-center rounded-md border bg-background p-2">
							<provider.icon class="size-5" />
						</div>
					{/if}
					<div class="min-w-0">
						<p class="font-medium">{provider.name}</p>
						<p class="text-xs text-muted-foreground">{account ? (onlyLogin ? t.lastLogin : t.linked) : t.notLinked}</p>
					</div>
				</div>
				{#if account}
					<Button variant="outline" size="sm" disabled={busy !== null || onlyLogin} class="shrink-0 cursor-pointer text-destructive hover:text-destructive" onclick={() => run(provider.id, () => unlink(account))}>
						<Unlink class="mr-2 size-4" />
						{t.unlink}
					</Button>
				{:else}
					<Button variant="outline" size="sm" disabled={busy !== null} class="shrink-0 cursor-pointer" onclick={() => run(provider.id, () => link(provider.id))}>
						<Link2 class="mr-2 size-4" />
						{t.link}
					</Button>
				{/if}
			</li>
		{/each}
	</ul>
</div>
