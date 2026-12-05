<!--
	The second step of a login: the 6-digit code of the authenticator app, or one of the backup codes when the phone
	is gone. It knows nothing of the auth library: `verify` does the call and returns the message of an error.
-->
<script lang="ts" module>
	export const en = {
		title: "Two-factor authentication",
		totpHint: "Enter the 6-digit code from your authenticator app.",
		backupHint: "Enter one of the backup codes you saved when you set it up.",
		totpInvalid: "Enter a 6-digit code.",
		backupMissing: "Enter one of your backup codes.",
		failed: "The code could not be checked.",
		confirm: "Confirm",
		cancel: "Cancel",
		useBackup: "Lost your phone? Use a backup code",
		useTotp: "Use the code from the authenticator app",
	};
	export const de: typeof en = {
		title: "Zwei-Faktor-Authentifizierung",
		totpHint: "Geben Sie den 6-stelligen Code aus Ihrer Authenticator-App ein.",
		backupHint: "Geben Sie einen der Backup-Codes ein, die Sie beim Einrichten gespeichert haben.",
		totpInvalid: "Geben Sie einen 6-stelligen Code ein.",
		backupMissing: "Geben Sie einen Ihrer Backup-Codes ein.",
		failed: "Der Code konnte nicht geprüft werden.",
		confirm: "Bestätigen",
		cancel: "Abbrechen",
		useBackup: "Handy verloren? Backup-Code verwenden",
		useTotp: "Code aus der Authenticator-App verwenden",
	};

	export type TwoFactorCode = { kind: "totp" | "backup"; code: string };
</script>

<script lang="ts">
	import { Button } from "$lib/registry/ui/button/index.js";
	import { Input } from "$lib/registry/ui/input/index.js";
	import { Label } from "$lib/registry/ui/label/index.js";
	import { LoaderCircle } from "@lucide/svelte";

	let {
		verify,
		onSuccess,
		onCancel,
		labels = {},
	}: {
		/** Checks the code. Returns nothing when it was right, else the message to show */
		verify: (code: TwoFactorCode) => Promise<string | undefined | void>;
		onSuccess: () => void | Promise<void>;
		onCancel: () => void;
		labels?: Partial<typeof en>;
	} = $props();

	const t = $derived({ ...en, ...labels });

	let useBackup = $state(false);
	let totp = $state("");
	let backup = $state("");
	let verifying = $state(false);
	let error = $state("");

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const code = (useBackup ? backup : totp).trim();
		if (useBackup ? code === "" : !/^\d{6}$/.test(code)) {
			error = useBackup ? t.backupMissing : t.totpInvalid;
			return;
		}
		verifying = true;
		error = "";
		try {
			const refused = await verify({ kind: useBackup ? "backup" : "totp", code });
			if (refused) error = refused;
			else await onSuccess();
		} catch {
			// What was thrown is not written for the person at the form
			error = t.failed;
		} finally {
			verifying = false;
		}
	}
</script>

<form onsubmit={submit} novalidate>
	<div class="grid gap-6">
		<div class="space-y-2 text-center">
			<Label for={useBackup ? "two-factor-backup" : "two-factor-totp"} class="justify-center text-sm font-medium">{t.title}</Label>
			<p class="text-xs text-muted-foreground">{useBackup ? t.backupHint : t.totpHint}</p>
		</div>

		{#if useBackup}
			<Input
				id="two-factor-backup"
				type="text"
				bind:value={backup}
				autocapitalize="off"
				autocomplete="off"
				spellcheck={false}
				aria-invalid={error ? true : undefined}
				class="bg-muted/30 text-center text-lg font-bold tracking-widest"
			/>
		{:else}
			<Input
				id="two-factor-totp"
				type="text"
				inputmode="numeric"
				maxlength={6}
				bind:value={totp}
				autocomplete="one-time-code"
				aria-invalid={error ? true : undefined}
				class="bg-muted/30 text-center text-lg font-bold tracking-widest"
			/>
		{/if}

		{#if error}
			<p class="text-center text-sm text-destructive" role="alert">{error}</p>
		{/if}

		<div class="flex flex-col gap-2">
			<Button type="submit" class="w-full cursor-pointer" disabled={verifying}>
				{#if verifying}
					<LoaderCircle class="mr-2 size-4 animate-spin" />
				{/if}
				{t.confirm}
			</Button>
			<Button type="button" variant="outline" class="w-full cursor-pointer" onclick={onCancel}>{t.cancel}</Button>
			<Button
				type="button"
				variant="link"
				class="cursor-pointer text-xs"
				onclick={() => {
					useBackup = !useBackup;
					error = "";
				}}
			>
				{useBackup ? t.useTotp : t.useBackup}
			</Button>
		</div>
	</div>
</form>
