# @vonall/ui

A registry of UI pieces for projects that use [shadcn-svelte](https://shadcn-svelte.com). A piece is copied into your
project with the shadcn-svelte CLI and is yours from then on; nothing is installed as a dependency. Its imports are
rewritten to your `components.json` aliases, and the shadcn-svelte components it builds on are added with it.

```sh
npx shadcn-svelte@latest add https://raw.githubusercontent.com/SebastianvonAllmen/vonall-libs/main/packages/ui/r/autosave-footer.json
```

| Piece | What it is | Lands in |
| --- | --- | --- |
| `autosave-form` | `AutosaveForm`: an edit form that saves as it is filled in. Shortly after typing stops, at once when a field is left, and when the form goes away with something still waiting; `status` says what to show | hooks |
| `autosave-footer` | The last row of an edit popover that saves by itself: the status and the close button. Brings `autosave-form`, `button`, `popover` | components |
| `fill-form-once` | `fillFormOnce(key, fill)`: fills an edit form from its record once per record, so a refresh of the record never replaces what is being typed | hooks |
| `password-input` | A password field whose text can be shown; the toggle stays out of the Tab order and keeps the caret in the field. Brings `input` | components |
| `login-form` | The login card: providers, email and password, "forgot password", the second factor as its second step. Brings `password-input`, `two-factor-verify-form`, `card` | components |
| `provider-buttons` | The buttons of the login providers; the first few always show, the others behind "Show more" | components |
| `two-factor-verify-form` | The second step of a login: the authenticator app's code, or a backup code | components |
| `two-factor-card` | Sets an account's second factor up or switches it off: QR code drawn in the browser, the key to type by hand, all backup codes, a first code to confirm. Brings `password-input`; needs `uqr` | components |
| `sessions-list` | The devices an account is signed in on, with the buttons that end one session or all the others | components |
| `linked-accounts` | The provider logins of an account, each with a button to link or unlink; the only login of an account without a password stays | components |
| `impersonation-banner` | The bar that says an admin is acting as someone else, with the button that ends it | components |

A piece is one file, `<components>/<name>.svelte` or `<hooks>/<name>.svelte.ts`.

## What every auth piece keeps to

- **It calls nothing itself.** The page hands it callbacks that do the calls (better-auth's client, a remote function,
  anything). So a piece fits any auth library and can be tested without one.
- **A callback returns the message of an error**, or nothing when it worked: `Promise<string | undefined>`. The piece
  shows the message beside the form. What a callback throws is not shown (it is not written for the person at the
  form); the piece says something general instead.
- **Texts are a `labels` prop.** English is the default; each piece exports `en` and `de` (formal "Sie", Swiss
  spelling), and `labels` takes any part of them: `labels={{ ...de, title: "Willkommen" }}`.
- **Only the standard shadcn-svelte tokens** (`bg-card`, `text-muted-foreground`, `bg-destructive`, …): a piece looks
  like the project it lands in.

## Login, with better-auth

```svelte
<script lang="ts">
	import { goto } from "$app/navigation";
	import { authClient } from "$lib/auth-client";
	import LoginForm, { de } from "$lib/components/login-form.svelte";
	import ProviderButtons from "$lib/components/provider-buttons.svelte";

	let { data } = $props(); // returnTo: a path of this app, checked on the server (safeReturnPath of @vonall/guard)
	let passwordOpen = $state(false);
</script>

<LoginForm
	labels={de}
	bind:passwordOpen
	error={data.error}
	signIn={async ({ email, password }) => {
		const { data: signedIn, error } = await authClient.signIn.email({ email, password });
		if (error) return { error: error.message ?? "Anmelden fehlgeschlagen." };
		return { twoFactor: "twoFactorRedirect" in signedIn && signedIn.twoFactorRedirect };
	}}
	verifyTwoFactor={async ({ kind, code }) => {
		const { error } = kind === "totp" ? await authClient.twoFactor.verifyTotp({ code }) : await authClient.twoFactor.verifyBackupCode({ code });
		return error?.message;
	}}
	requestPasswordReset={async (email) => (await authClient.requestPasswordReset({ email, redirectTo: "/auth/reset-password" })).error?.message}
	onSuccess={() => goto(data.returnTo, { replace: true })}
>
	{#snippet providers()}
		<ProviderButtons
			providers={[{ id: "google", label: "Mit Google anmelden" }, { id: "github", label: "Mit GitHub anmelden" }]}
			primary={1}
			bind:showAll={passwordOpen}
			onSelect={async (provider) => void (await authClient.signIn.social({ provider, callbackURL: data.returnTo }))}
		/>
	{/snippet}
	{#snippet footer()}Noch kein Konto? <a href="/auth/signup" class="underline underline-offset-4">Registrieren</a>{/snippet}
</LoginForm>
```

`passwordOpen` bound to the providers' `showAll` keeps email and password behind "Show more"; leave both out and the
whole form shows. Without `requestPasswordReset` there is no "Forgot password?", without `verifyTwoFactor` no second
step.

## The account's settings, with better-auth

```svelte
<TwoFactorCard
	enabled={data.user.twoFactorEnabled}
	enable={async (password) => {
		const { data: setup, error } = await authClient.twoFactor.enable({ password });
		return error ? { error: error.message ?? "Fehler" } : { totpURI: setup.totpURI, backupCodes: setup.backupCodes };
	}}
	confirm={async (code) => (await authClient.twoFactor.verifyTotp({ code })).error?.message}
	disable={async (password) => (await authClient.twoFactor.disable({ password })).error?.message}
	onChanged={() => invalidateAll()}
/>

<SessionsList
	sessions={data.sessions.map((s) => ({ id: s.token, current: s.token === data.session.token, userAgent: s.userAgent, ipAddress: s.ipAddress, lastActive: s.updatedAt }))}
	revoke={async (token) => (await authClient.revokeSession({ token })).error?.message ?? void (await invalidateAll())}
	revokeOthers={async () => (await authClient.revokeOtherSessions()).error?.message ?? void (await invalidateAll())}
	locale="de-CH"
/>

<LinkedAccounts
	providers={[{ id: "google", name: "Google" }, { id: "github", name: "GitHub" }]}
	linked={data.accounts.map((a) => a.providerId).filter((id) => id !== "credential")}
	hasPassword={data.accounts.some((a) => a.providerId === "credential")}
	link={async (provider) => (await authClient.linkSocial({ provider, callbackURL: location.href })).error?.message}
	unlink={async (providerId) => (await authClient.unlinkAccount({ providerId })).error?.message ?? void (await invalidateAll())}
/>

<!-- In the root layout, above everything, while the session is an impersonation -->
{#if data.session?.impersonatedBy}
	<ImpersonationBanner user={data.user} stop={async () => !(await authClient.admin.stopImpersonating()).error && void location.assign("/")} />
{/if}
```

The sessions come from the server (`auth.api.listSessions`); give the browser only the user's own. The banner is
`h-8`: a layout that keeps it at the top counts that in.

## Autosave

```svelte
<script lang="ts">
	const autosave = new AutosaveForm();
	autosave.saveOnDestroy();
</script>

<div oninput={autosave.typed} onchange={autosave.left}>
	<form bind:this={autosave.element} {...form.enhance(({ submit }) => autosave.run(submit, hasIssues))}>
		…
		<AutosaveFooter {autosave} labels={{ saving: "Wird gespeichert …", saved: "Gespeichert", failed: "Nicht gespeichert", close: "Schliessen" }} />
	</form>
</div>
```

## Changing the registry

The sources are in `src/lib/registry` (`components/`, `hooks/`, one file per piece: the CLI installs a piece as one
file, so a piece imports another as `$lib/registry/components/<name>.svelte`); `registry.json` lists the pieces. After
a change run `pnpm registry:build` and commit `r/`: a test fails when `r/` is not what the sources build.

`src/lib/registry/ui/` and `src/lib/utils.ts` are shadcn-svelte's own components and helpers, here only so the pieces
can be type-checked (`pnpm check`) and mounted in tests (`pnpm test:unit`, happy-dom); they are not part of the
registry. A piece with behaviour gets a test in `components.svelte.test.ts`.

The CLI asks before it overwrites a file that exists. shadcn-svelte calls its registry feature experimental; the CLI
version the registry is built with is pinned.
