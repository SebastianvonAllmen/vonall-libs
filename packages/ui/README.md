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
| `members-table` | The members of an organization and their roles: each role a button that gives or takes it, and a button that removes the member | components |

A piece is one file, `<components>/<name>.svelte` or `<hooks>/<name>.svelte.ts`.

## What every auth piece keeps to

- **It calls nothing itself.** The page hands it callbacks that do the calls (better-auth's client, a remote function,
  anything). So a piece fits any auth library and can be tested without one.
- **A callback returns the message of an error**, or nothing when it worked: `Promise<string | undefined>`. The piece
  shows the message beside the form. What a callback throws is not shown (it is not written for the person at the
  form); the piece says something general instead.
- **Texts are a `labels` prop.** English is the default; each piece exports `en` and `de` (formal "Sie", Swiss
  spelling), and `labels` takes any part of them: `labels={{ ...de, title: "Willkommen" }}`.
- **The standard shadcn-svelte tokens** (`bg-card`, `text-muted-foreground`, `bg-destructive`, …): a piece looks like
  the project it lands in. Two exceptions: on/off states use Tailwind's `emerald` and `amber`, and the QR code is
  black on white whatever the theme, so a phone can read it.
- **The messages of an auth library are its own.** better-auth's `error.message` is English; for another language map
  `error.code` to a text in the callback and return that.

## Login, with better-auth

```svelte
<script lang="ts">
	import { goto } from "$app/navigation";
	import { authClient } from "$lib/auth-client";
	import LoginForm, { de } from "$lib/components/login-form.svelte";
	import ProviderButtons from "$lib/components/provider-buttons.svelte";

	let { data } = $props(); // returnTo: a path of this app, checked on the server (safeReturnPath of @vonall/guard)
	let passwordOpen = $state(false);
	const logins = [
		{ id: "google" as const, label: "Mit Google anmelden" },
		{ id: "github" as const, label: "Mit GitHub anmelden" },
	];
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
			providers={logins}
			primary={1}
			bind:showAll={passwordOpen}
			onSelect={async (provider) => void (await authClient.signIn.social({ provider, callbackURL: data.returnTo }))}
		/>
	{/snippet}
	{#snippet footer()}Noch kein Konto? <a href="/auth/signup" class="underline underline-offset-4">Registrieren</a>{/snippet}
</LoginForm>
```

`passwordOpen` bound to the providers' `showAll` keeps email and password behind "Show more"; leave both out and the
whole form shows, as it always does without the `providers` snippet. Without `requestPasswordReset` there is no
"Forgot password?", without `verifyTwoFactor` no second step. `labels={de}` turns the second step German too;
`twoFactorLabels` changes its texts. An `id` written `as const` reaches `onSelect` as that type, so better-auth takes
it without a cast. "Trust this device" is not offered.

## The account's settings, with better-auth

```ts
// +page.server.ts
export const load = async ({ locals, request }) => {
	const { headers } = request;
	// better-auth lists sessions (and unlinks accounts) only for a fresh login: session.freshAge, a day by default
	const sessions = await auth.api.listSessions({ headers }).catch((error) => {
		if (isAPIError(error) && error.body?.code === "SESSION_NOT_FRESH") return null; // the page asks to sign in again
		throw error;
	});
	const accounts = await auth.api.listUserAccounts({ headers });
	return {
		sessions: sessions?.map((s) => ({
			// revokeSession takes the token. This browser's own never goes into page data: it has no button anyway
			id: s.id === locals.session.id ? s.id : s.token,
			current: s.id === locals.session.id,
			userAgent: s.userAgent,
			ipAddress: s.ipAddress,
			lastActive: s.updatedAt,
		})),
		hasPassword: accounts.some((a) => a.providerId === "credential"),
		linked: accounts.filter((a) => a.providerId !== "credential").map((a) => ({ id: a.id, providerId: a.providerId })),
	};
};
```

```svelte
<!-- For an account with a password: better-auth asks for it to switch 2FA on or off -->
{#if data.hasPassword}
	<TwoFactorCard
		enabled={data.user.twoFactorEnabled}
		enable={async (password) => {
			const { data: setup, error } = await authClient.twoFactor.enable({ password });
			if (error) return { error: error.message ?? "Fehler" };
			return "totpURI" in setup ? { totpURI: setup.totpURI, backupCodes: setup.backupCodes } : { error: "Fehler" };
		}}
		confirm={async (code) => (await authClient.twoFactor.verifyTotp({ code })).error?.message}
		disable={async (password) => (await authClient.twoFactor.disable({ password })).error?.message}
		onChanged={() => refreshAll()}
	/>
{/if}

{#if data.sessions}
	<SessionsList
		sessions={data.sessions}
		revoke={async (token) => (await authClient.revokeSession({ token })).error?.message ?? void (await refreshAll())}
		revokeOthers={async () => (await authClient.revokeOtherSessions()).error?.message ?? void (await refreshAll())}
		locale="de-CH"
	/>
{/if}

<LinkedAccounts
	providers={[{ id: "google" as const, name: "Google" }, { id: "github" as const, name: "GitHub" }]}
	linked={data.linked}
	hasPassword={data.hasPassword}
	link={async (provider) => (await authClient.linkSocial({ provider, callbackURL: location.href })).error?.message}
	unlink={async ({ id }) => (await authClient.unlinkAccount({ accountId: id })).error?.message ?? void (await refreshAll())}
/>

<!-- In the root layout, above everything, while the session is an impersonation -->
{#if data.session?.impersonatedBy}
	<ImpersonationBanner user={data.user} stop={async () => !(await authClient.admin.stopImpersonating()).error && void location.assign("/")} />
{/if}
```

`refreshAll` is SvelteKit 3's (`$app/navigation`); before it, `invalidateAll`. The banner is `h-8`: a layout that
keeps it at the top counts that in. The examples are checked against better-auth 1.7.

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

## Members and their roles

```svelte
<MembersTable
	labels={de}
	members={data.members.map((m) => ({ id: m.id, name: m.user.name, email: m.user.email, roles: roleNames(m.role), self: m.userId === data.user.id }))}
	roleLabels={{ admin: "Administration", editor: "Redaktion", viewer: "Lesen" }}
	offered={(member) => roles.offered({ current: member.roles, may: data.may })}
	toggle={async (member, role) => {
		await toggleRole({ memberId: member.id, role }); // the remote command decides again on the server
	}}
	remove={async (member) => (await authClient.organization.removeMember({ memberIdOrEmail: member.id })).error?.message}
	removable={(member) => !member.self && !member.roles.includes("owner")}
/>
```

`roles` is `rolePolicy({ grantable })` of `@vonall/auth-policies`, whose README has the command on the server; the
access of a request from the membership is in `@vonall/guard`'s. `data.may` is `{ assign, revoke }`, what the person at the screen is
permitted. A role that may not be toggled shows as text.

The same table lists the app's users when the roles hang on the user: `members` from the user list, `toggle` calling
the command that ends in `auth.api.setRole`, and `labels={{ ...de, title: "Benutzer", member: "Benutzer" }}`.

## Changing the registry

The sources are in `src/lib/registry` (`components/`, `hooks/`, one file per piece: the CLI installs a piece as one
file, so a piece imports another as `$lib/registry/components/<name>.svelte`); `registry.json` lists the pieces. After
a change run `pnpm registry:build` and commit `r/`: a test fails when `r/` is not what the sources build.

`src/lib/registry/ui/` and `src/lib/utils.ts` are shadcn-svelte's own components and helpers, here only so the pieces
can be type-checked (`pnpm check`) and mounted in tests (`pnpm test:unit`, happy-dom); they are not part of the
registry. A piece with behaviour gets a test in `components.svelte.test.ts`.

The CLI asks before it overwrites a file that exists. shadcn-svelte calls its registry feature experimental; the CLI
version the registry is built with is pinned.
