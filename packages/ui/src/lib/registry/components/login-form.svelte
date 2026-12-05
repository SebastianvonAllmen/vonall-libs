<!--
	The login card: the providers, email and password, "forgot password", and the second factor as its second step.
	It knows nothing of the auth library or the router: the callbacks do the calls and say what happened.
-->
<script lang="ts" module>
	export const en = {
		title: "Sign in",
		description: "",
		or: "or continue with",
		email: "Email",
		password: "Password",
		forgot: "Forgot password?",
		submit: "Sign in",
		failed: "Signing in failed.",
		forgotTitle: "Forgot password?",
		forgotHint: "Enter your email address. We send you a link to set a new password.",
		forgotSubmit: "Send link",
		forgotSent: "If an account with this address exists, a link to set a new password is on its way.",
		forgotFailed: "The link could not be sent.",
		back: "Back to sign in",
		showPassword: "Show password",
		hidePassword: "Hide password",
	};
	export const de: typeof en = {
		title: "Anmelden",
		description: "",
		or: "oder weiterfahren mit",
		email: "E-Mail",
		password: "Passwort",
		forgot: "Passwort vergessen?",
		submit: "Anmelden",
		failed: "Anmelden fehlgeschlagen.",
		forgotTitle: "Passwort vergessen?",
		forgotHint: "Geben Sie Ihre E-Mail-Adresse ein. Wir senden Ihnen einen Link, um ein neues Passwort zu setzen.",
		forgotSubmit: "Link senden",
		forgotSent: "Falls ein Konto mit dieser Adresse besteht, ist ein Link zum Setzen eines neuen Passworts unterwegs.",
		forgotFailed: "Der Link konnte nicht gesendet werden.",
		back: "Zurück zum Login",
		showPassword: "Passwort anzeigen",
		hidePassword: "Passwort verbergen",
	};

	/** What a sign-in came to: an error to show, a second factor still to give, or nothing: signed in */
	export type SignInResult = { error?: string; twoFactor?: boolean } | undefined | void;
</script>

<script lang="ts">
	import PasswordInput from "$lib/registry/components/password-input.svelte";
	import TwoFactorVerifyForm, { type TwoFactorCode, de as twoFactorDe, en as twoFactorEn } from "$lib/registry/components/two-factor-verify-form.svelte";
	import { Button } from "$lib/registry/ui/button/index.js";
	import * as Card from "$lib/registry/ui/card/index.js";
	import { Input } from "$lib/registry/ui/input/index.js";
	import { Label } from "$lib/registry/ui/label/index.js";
	import { cn } from "$lib/utils.js";
	import { LoaderCircle } from "@lucide/svelte";
	import type { Snippet } from "svelte";

	let {
		signIn,
		onSuccess,
		verifyTwoFactor,
		requestPasswordReset,
		providers,
		footer,
		below,
		error: givenError = "",
		passwordOpen = $bindable(true),
		emailPlaceholder,
		labels = {},
		twoFactorLabels,
		class: className,
	}: {
		/** Signs in with email and password */
		signIn: (credentials: { email: string; password: string }) => Promise<SignInResult>;
		/** Signed in, with the second factor if one was due: go on to the page the login was for */
		onSuccess: () => void | Promise<void>;
		/** Checks the second factor; needed when `signIn` can answer `twoFactor`. Returns the message of an error */
		verifyTwoFactor?: (code: TwoFactorCode) => Promise<string | undefined | void>;
		/** Mails a link to set a new password. Without it there is no "Forgot password?". Returns the message of an error */
		requestPasswordReset?: (email: string) => Promise<string | undefined | void>;
		/** The provider buttons (the `provider-buttons` piece), above email and password */
		providers?: Snippet;
		/** Inside the card, below the form: the link to the sign-up */
		footer?: Snippet;
		/** Below the card: terms and privacy */
		below?: Snippet;
		/** An error the page arrived with, e.g. a provider login that failed (`?error=`) */
		error?: string;
		/** Whether email and password show. Bind it to keep them behind the providers' "Show more"; without `providers` they always show */
		passwordOpen?: boolean;
		emailPlaceholder?: string;
		labels?: Partial<typeof en>;
		/** The texts of the second step. Default: German when `labels` is this piece's `de`, else English */
		twoFactorLabels?: Partial<typeof twoFactorEn>;
		class?: string;
	} = $props();

	const t = $derived({ ...en, ...labels });
	const twoFactorTexts = $derived(twoFactorLabels ?? (labels === de ? twoFactorDe : {}));
	const passwordShown = $derived(passwordOpen || !providers);

	let step = $state<"login" | "two-factor" | "forgot">("login");
	let email = $state("");
	let password = $state("");
	let busy = $state(false);
	let ownError = $state("");
	let notice = $state("");
	// The page's error stands until the person tries again
	let tried = $state(false);
	const shownError = $derived(ownError || (tried ? "" : givenError));

	async function submitLogin(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		tried = true;
		ownError = "";
		notice = "";
		try {
			const result = await signIn({ email, password });
			if (result?.error) ownError = result.error;
			else if (result?.twoFactor && verifyTwoFactor) step = "two-factor";
			else await onSuccess();
		} catch {
			ownError = t.failed;
		} finally {
			busy = false;
		}
	}

	async function submitForgot(event: SubmitEvent) {
		event.preventDefault();
		if (!requestPasswordReset) return;
		busy = true;
		ownError = "";
		try {
			const refused = await requestPasswordReset(email);
			if (refused) ownError = refused;
			else {
				// The same words whether the account exists or not
				notice = t.forgotSent;
				step = "login";
			}
		} catch {
			ownError = t.forgotFailed;
		} finally {
			busy = false;
		}
	}

	function show(next: typeof step) {
		step = next;
		// The error the page arrived with was about the login it replaced
		tried = true;
		ownError = "";
	}
</script>

<div class={cn("flex flex-col gap-6", className)}>
	<Card.Root>
		<Card.Header class="text-center">
			<Card.Title class="text-xl">{t.title}</Card.Title>
			{#if t.description}
				<Card.Description>{t.description}</Card.Description>
			{/if}
		</Card.Header>
		<Card.Content>
			{#if step === "two-factor" && verifyTwoFactor}
				<TwoFactorVerifyForm verify={verifyTwoFactor} {onSuccess} onCancel={() => show("login")} labels={twoFactorTexts} />
			{:else if step === "forgot"}
				<form onsubmit={submitForgot}>
					<div class="grid gap-6">
						<div class="space-y-2 text-center">
							<h3 class="text-lg font-medium">{t.forgotTitle}</h3>
							<p class="text-sm text-muted-foreground">{t.forgotHint}</p>
						</div>
						<div class="grid gap-3">
							<Label for="login-reset-email">{t.email}</Label>
							<Input id="login-reset-email" type="email" autocomplete="email" bind:value={email} placeholder={emailPlaceholder} required />
						</div>
						{#if shownError}
							<p class="text-center text-sm text-destructive" role="alert">{shownError}</p>
						{/if}
						<div class="flex flex-col gap-2">
							<Button type="submit" class="w-full cursor-pointer" disabled={busy}>
								{#if busy}
									<LoaderCircle class="mr-2 size-4 animate-spin" />
								{/if}
								{t.forgotSubmit}
							</Button>
							<Button type="button" variant="outline" class="w-full cursor-pointer" onclick={() => show("login")}>{t.back}</Button>
						</div>
					</div>
				</form>
			{:else}
				<form onsubmit={submitLogin}>
					<div class="grid gap-6">
						{@render providers?.()}
						{#if passwordShown}
							{#if providers}
								<div class="relative text-center text-sm after:absolute after:inset-0 after:top-1/2 after:z-0 after:flex after:items-center after:border-t after:border-border">
									<span class="relative z-10 bg-card px-2 text-muted-foreground">{t.or}</span>
								</div>
							{/if}
							<div class="grid gap-6">
								<div class="grid gap-3">
									<Label for="login-email">{t.email}</Label>
									<Input id="login-email" name="email" type="email" bind:value={email} placeholder={emailPlaceholder} required autocomplete="username" />
								</div>
								<div class="grid gap-3">
									<Label for="login-password">{t.password}</Label>
									<PasswordInput
										id="login-password"
										name="password"
										bind:value={password}
										required
										autocomplete="current-password"
										showLabel={t.showPassword}
										hideLabel={t.hidePassword}
									/>
									{#if requestPasswordReset}
										<!-- After the field: Tab goes from the email to the password, then here -->
										<button
											type="button"
											onclick={() => show("forgot")}
											class="-mt-1 cursor-pointer justify-self-end border-0 bg-transparent p-0 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
										>
											{t.forgot}
										</button>
									{/if}
								</div>
								{#if notice}
									<p class="text-center text-sm text-muted-foreground" role="status">{notice}</p>
								{/if}
								{#if shownError}
									<p class="text-center text-sm text-destructive" role="alert">{shownError}</p>
								{/if}
								<Button type="submit" class="w-full cursor-pointer" disabled={busy}>
									{#if busy}
										<LoaderCircle class="mr-2 size-4 animate-spin" />
									{/if}
									{t.submit}
								</Button>
							</div>
						{:else if shownError}
							<p class="text-center text-sm text-destructive" role="alert">{shownError}</p>
						{/if}
						{#if footer}
							<div class="text-center text-sm">{@render footer()}</div>
						{/if}
					</div>
				</form>
			{/if}
		</Card.Content>
	</Card.Root>
	{#if below}
		<div class="text-center text-xs text-balance text-muted-foreground *:[a]:underline *:[a]:underline-offset-4 *:[a]:hover:text-primary">
			{@render below()}
		</div>
	{/if}
</div>
