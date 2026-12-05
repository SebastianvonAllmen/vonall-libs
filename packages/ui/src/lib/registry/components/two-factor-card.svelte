<!--
	The card of an account's second factor (TOTP): set it up with the password, scan the QR code or type the key,
	save the backup codes, confirm with a first code; or switch it off with the password. For an account that has a
	password: show it to no other. It knows nothing of the auth library: the callbacks do the calls and return the
	message of an error.
-->
<script lang="ts" module>
	export const en = {
		title: "Two-factor authentication (2FA)",
		description: "Protect your account with a code from your phone on top of your password.",
		on: "On",
		off: "Off",
		password: "Your password",
		passwordMissing: "Enter your password.",
		failed: "That did not work. Try again.",
		enableHint: "To set it up, confirm with your password that it is you.",
		start: "Set up 2FA",
		starting: "Starting …",
		scanTitle: "Scan the QR code",
		scanHint: "Scan it with your authenticator app (Google Authenticator, Authy, Bitwarden, …).",
		qrLabel: "QR code for the authenticator app",
		openApp: "Open in the authenticator app",
		secretHint: "Or type this key into the app by hand:",
		copySecret: "Copy the key",
		backupTitle: "1. Save the backup codes",
		backupHint: "Keep these one-time codes somewhere safe. Each one signs you in once when you have lost your phone.",
		copyBackup: "Copy the backup codes",
		copied: "Copied",
		confirmTitle: "2. Confirm",
		code: "The 6-digit code from the app",
		codeInvalid: "Enter a 6-digit code.",
		confirm: "Switch on",
		confirming: "Checking …",
		cancel: "Cancel",
		disableHint: "2FA protects your account. To switch it off, enter your password.",
		disable: "Switch off 2FA",
		disableConfirm: "Switch off for good",
		disabling: "Switching off …",
		showPassword: "Show password",
		hidePassword: "Hide password",
	};
	export const de: typeof en = {
		title: "Zwei-Faktor-Authentifizierung (2FA)",
		description: "Schützen Sie Ihr Konto zusätzlich zum Passwort mit einem Code von Ihrem Handy.",
		on: "Aktiviert",
		off: "Inaktiv",
		password: "Ihr Passwort",
		passwordMissing: "Geben Sie Ihr Passwort ein.",
		failed: "Das hat nicht geklappt. Versuchen Sie es nochmals.",
		enableHint: "Bestätigen Sie zum Einrichten mit Ihrem Passwort, dass Sie es sind.",
		start: "2FA einrichten",
		starting: "Wird gestartet …",
		scanTitle: "QR-Code scannen",
		scanHint: "Scannen Sie ihn mit Ihrer Authenticator-App (Google Authenticator, Authy, Bitwarden, …).",
		qrLabel: "QR-Code für die Authenticator-App",
		openApp: "In der Authenticator-App öffnen",
		secretHint: "Oder geben Sie diesen Schlüssel von Hand in der App ein:",
		copySecret: "Schlüssel kopieren",
		backupTitle: "1. Backup-Codes speichern",
		backupHint: "Bewahren Sie diese Einmalcodes sicher auf. Jeder meldet Sie einmal an, wenn Sie Ihr Handy verloren haben.",
		copyBackup: "Backup-Codes kopieren",
		copied: "Kopiert",
		confirmTitle: "2. Bestätigen",
		code: "Der 6-stellige Code aus der App",
		codeInvalid: "Geben Sie einen 6-stelligen Code ein.",
		confirm: "Aktivieren",
		confirming: "Wird geprüft …",
		cancel: "Abbrechen",
		disableHint: "2FA schützt Ihr Konto. Geben Sie Ihr Passwort ein, um es zu deaktivieren.",
		disable: "2FA deaktivieren",
		disableConfirm: "Endgültig deaktivieren",
		disabling: "Wird deaktiviert …",
		showPassword: "Passwort anzeigen",
		hidePassword: "Passwort verbergen",
	};

	/** What starting the setup gives: the otpauth: URI of the secret and the backup codes, or the message of an error */
	export type TwoFactorSetup = { totpURI: string; backupCodes?: string[] } | { error: string };

	/** The key in an otpauth: URI, for typing into the app by hand */
	export function secretOf(totpURI: string): string {
		return new URLSearchParams(totpURI.split("?")[1] ?? "").get("secret") ?? "";
	}
</script>

<script lang="ts">
	import PasswordInput from "$lib/registry/components/password-input.svelte";
	import { Button } from "$lib/registry/ui/button/index.js";
	import { Input } from "$lib/registry/ui/input/index.js";
	import { Label } from "$lib/registry/ui/label/index.js";
	import { Check, Copy, Shield, ShieldAlert, ShieldCheck } from "@lucide/svelte";
	import { encode } from "uqr";

	let {
		enabled,
		enable,
		confirm,
		disable,
		onChanged,
		labels = {},
	}: {
		/** Whether the account has 2FA switched on */
		enabled: boolean;
		/** Starts the setup with the password */
		enable: (password: string) => Promise<TwoFactorSetup>;
		/** Confirms the setup with a first code. Returns the message of an error */
		confirm: (code: string) => Promise<string | undefined | void>;
		/** Switches 2FA off with the password. Returns the message of an error */
		disable: (password: string) => Promise<string | undefined | void>;
		/** 2FA was switched on or off: load the account again, so `enabled` follows */
		onChanged: (enabled: boolean) => void | Promise<void>;
		labels?: Partial<typeof en>;
	} = $props();

	const t = $derived({ ...en, ...labels });

	let step = $state<"idle" | "setup" | "disable">("idle");
	let password = $state("");
	let code = $state("");
	let busy = $state(false);
	let error = $state("");
	let totpURI = $state("");
	let backupCodes = $state<string[]>([]);
	let copied = $state<"secret" | "backup" | null>(null);

	// Drawn here in the browser: the URI holds the secret and must not reach a QR service
	const qr = $derived.by(() => {
		if (!totpURI) return null;
		const { size, data } = encode(totpURI, { border: 1 });
		// One square per dark module
		const path = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))).join("");
		return { size, path };
	});
	const secret = $derived(secretOf(totpURI));

	function reset() {
		step = "idle";
		password = "";
		code = "";
		error = "";
		totpURI = "";
		backupCodes = [];
	}

	/** Runs a call and shows what it refused; true when it went through */
	async function run(call: () => Promise<string | undefined | void>): Promise<boolean> {
		busy = true;
		error = "";
		try {
			const refused = await call();
			if (refused) error = refused;
			return !refused;
		} catch {
			error = t.failed;
			return false;
		} finally {
			busy = false;
		}
	}

	async function start(event: SubmitEvent) {
		event.preventDefault();
		if (!password) return void (error = t.passwordMissing);
		await run(async () => {
			const setup = await enable(password);
			if ("error" in setup) return setup.error;
			totpURI = setup.totpURI;
			backupCodes = setup.backupCodes ?? [];
			step = "setup";
		});
	}

	async function finish(event: SubmitEvent) {
		event.preventDefault();
		if (!/^\d{6}$/.test(code.trim())) return void (error = t.codeInvalid);
		if (await run(() => confirm(code.trim()))) {
			reset();
			await onChanged(true);
		}
	}

	async function switchOff(event: SubmitEvent) {
		event.preventDefault();
		if (!password) return void (error = t.passwordMissing);
		if (await run(() => disable(password))) {
			reset();
			await onChanged(false);
		}
	}

	async function copy(what: "secret" | "backup") {
		try {
			await navigator.clipboard.writeText(what === "secret" ? secret : backupCodes.join("\n"));
		} catch {
			// No clipboard (no permission, no https): the text is there to select
			return;
		}
		copied = what;
		setTimeout(() => (copied = null), 2000);
	}
</script>

{#snippet failure()}
	{#if error}
		<p class="text-sm text-destructive" role="alert">{error}</p>
	{/if}
{/snippet}

<div class="space-y-6 rounded-xl border bg-card p-8 shadow-sm">
	<div class="flex items-center justify-between gap-4 border-b pb-4">
		<div>
			<h3 class="flex items-center gap-2 text-lg font-semibold">
				<Shield class="size-5 text-muted-foreground" />
				{t.title}
			</h3>
			<p class="mt-1 text-sm text-muted-foreground">{t.description}</p>
		</div>
		{#if enabled}
			<span class="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
				<ShieldCheck class="size-4" />
				{t.on}
			</span>
		{:else}
			<span class="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-500/20 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
				<ShieldAlert class="size-4" />
				{t.off}
			</span>
		{/if}
	</div>

	{#if enabled}
		<div class="space-y-4">
			<p class="text-sm text-muted-foreground">{t.disableHint}</p>
			{#if step === "disable"}
				<form class="space-y-4 border-t pt-4" onsubmit={switchOff}>
					<div class="space-y-2">
						<Label for="two-factor-disable-password">{t.password}</Label>
						<PasswordInput id="two-factor-disable-password" autocomplete="current-password" bind:value={password} showLabel={t.showPassword} hideLabel={t.hidePassword} class="max-w-md bg-muted/30" />
					</div>
					{@render failure()}
					<div class="flex gap-3">
						<Button type="submit" variant="destructive" disabled={busy} class="cursor-pointer">{busy ? t.disabling : t.disableConfirm}</Button>
						<Button type="button" variant="outline" onclick={reset} class="cursor-pointer">{t.cancel}</Button>
					</div>
				</form>
			{:else}
				<Button variant="destructive" onclick={() => (step = "disable")} class="cursor-pointer">{t.disable}</Button>
			{/if}
		</div>
	{:else if step === "setup"}
		<p class="sr-only" role="status">{copied ? t.copied : ""}</p>
		<div class="grid grid-cols-1 gap-8 pt-4 md:grid-cols-2">
			<div class="flex flex-col items-center justify-center space-y-4 rounded-xl border border-dashed bg-muted/20 p-4 text-center">
				<p class="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{t.scanTitle}</p>
				{#if qr}
					<svg role="img" aria-label={t.qrLabel} viewBox="0 0 {qr.size} {qr.size}" shape-rendering="crispEdges" class="size-[180px] rounded-lg border bg-white p-2 shadow-xs">
						<path d={qr.path} fill="#000" />
					</svg>
				{/if}
				<p class="max-w-[220px] text-xs text-muted-foreground">{t.scanHint}</p>
				<!-- On the phone that shows the QR code: opens the authenticator app with the account -->
				<Button href={totpURI} variant="outline" size="sm">{t.openApp}</Button>
				{#if secret}
					<p class="max-w-[220px] text-xs text-muted-foreground">{t.secretHint}</p>
					<div class="flex max-w-[260px] items-center gap-2">
						<code class="block flex-1 rounded border bg-muted/60 p-1.5 font-mono text-xs break-all select-all">{secret}</code>
						<Button type="button" variant="outline" size="icon" onclick={() => copy("secret")} title={t.copySecret} aria-label={t.copySecret} class="cursor-pointer">
							{#if copied === "secret"}
								<Check class="size-4 text-emerald-500" />
							{:else}
								<Copy class="size-4" />
							{/if}
						</Button>
					</div>
				{/if}
			</div>
			<div class="space-y-6">
				{#if backupCodes.length > 0}
					<div>
						<h4 class="mb-2 text-sm font-semibold">{t.backupTitle}</h4>
						<p class="mb-3 text-xs text-muted-foreground">{t.backupHint}</p>
						<div class="flex items-start gap-2">
							<!-- All of them: a code that is not shown cannot be written down -->
							<code class="grid flex-1 grid-cols-2 gap-x-4 gap-y-1 rounded-lg border bg-muted/60 p-2.5 font-mono text-xs select-all">
								{#each backupCodes as backupCode (backupCode)}
									<span>{backupCode}</span>
								{/each}
							</code>
							<Button type="button" variant="outline" size="icon" onclick={() => copy("backup")} title={t.copyBackup} aria-label={t.copyBackup} class="cursor-pointer">
								{#if copied === "backup"}
									<Check class="size-4 text-emerald-500" />
								{:else}
									<Copy class="size-4" />
								{/if}
							</Button>
						</div>
					</div>
				{/if}
				<form class="space-y-3" onsubmit={finish} novalidate>
					<h4 class="text-sm font-semibold">{t.confirmTitle}</h4>
					<div class="space-y-2">
						<Label for="two-factor-setup-code">{t.code}</Label>
						<Input
							id="two-factor-setup-code"
							autocomplete="one-time-code"
							type="text"
							inputmode="numeric"
							maxlength={6}
							bind:value={code}
							class="max-w-sm bg-muted/30 text-center text-lg font-bold tracking-widest"
						/>
					</div>
					{@render failure()}
					<div class="flex gap-3">
						<Button type="submit" disabled={busy} class="cursor-pointer">{busy ? t.confirming : t.confirm}</Button>
						<Button type="button" variant="outline" onclick={reset} class="cursor-pointer">{t.cancel}</Button>
					</div>
				</form>
			</div>
		</div>
	{:else}
		<form class="space-y-4" onsubmit={start}>
			<p class="text-sm text-muted-foreground">{t.enableHint}</p>
			<div class="space-y-2">
				<Label for="two-factor-enable-password">{t.password}</Label>
				<PasswordInput id="two-factor-enable-password" autocomplete="current-password" bind:value={password} showLabel={t.showPassword} hideLabel={t.hidePassword} class="max-w-md bg-muted/30" />
			</div>
			{@render failure()}
			<Button type="submit" disabled={busy} class="cursor-pointer">{busy ? t.starting : t.start}</Button>
		</form>
	{/if}
</div>
