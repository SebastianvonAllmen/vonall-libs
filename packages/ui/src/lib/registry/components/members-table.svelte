<!--
	People and their roles (the members of an organization, or the users of the app): each role a button that gives or
	takes it, and a button that removes the member. It decides nothing: `offered` says which roles the person at the screen may toggle on a member
	(the server decides again when it is asked), and the callbacks do the calls and return the message of an error.
-->
<script lang="ts" module>
	export const en = {
		title: "Members",
		description: "Who belongs to the organization, and with which roles.",
		member: "Member",
		roles: "Roles",
		you: "You",
		give: (role: string, name: string) => `Give ${name} the role ${role}`,
		take: (role: string, name: string) => `Take the role ${role} from ${name}`,
		remove: (name: string) => `Remove ${name}`,
		none: "No members.",
		noRoles: "No role",
		failed: "That did not work. Try again.",
	};
	export const de: typeof en = {
		title: "Mitglieder",
		description: "Wer zur Organisation gehört, und mit welchen Rollen.",
		member: "Mitglied",
		roles: "Rollen",
		you: "Sie",
		give: (role, name) => `${name} die Rolle ${role} geben`,
		take: (role, name) => `${name} die Rolle ${role} entziehen`,
		remove: (name) => `${name} entfernen`,
		none: "Keine Mitglieder.",
		noRoles: "Keine Rolle",
		failed: "Das hat nicht geklappt. Versuchen Sie es nochmals.",
	};

	export type Member = {
		/** What the callbacks get, e.g. better-auth's member id */
		id: string;
		name: string;
		email: string;
		roles: string[];
		/** The person at the screen */
		self?: boolean;
	};
</script>

<script lang="ts">
	import { Button } from "$lib/registry/ui/button/index.js";
	import { UserMinus } from "@lucide/svelte";

	let {
		members,
		toggle,
		offered,
		remove,
		removable = () => true,
		roleLabels = {},
		labels = {},
	}: {
		members: Member[];
		/** Gives the role when the member lacks it, takes it when they hold it. Returns the message of an error; afterwards the page gives the new members */
		toggle: (member: Member, role: string) => Promise<string | undefined | void>;
		/** The roles the person at the screen may toggle on this member: `rolePolicy(…).offered` of @vonall/auth-policies. The others show as plain text */
		offered: (member: Member) => string[];
		/** Removes the member from the organization. Without it there is no such button */
		remove?: (member: Member) => Promise<string | undefined | void>;
		/** Whether this member has the remove button. Default: everyone; say no for the owner and for oneself */
		removable?: (member: Member) => boolean;
		/** The names the roles show with, e.g. `{ admin: "Administration" }`. Default: the role's own name */
		roleLabels?: Record<string, string>;
		labels?: Partial<typeof en>;
	} = $props();

	const t = $derived({ ...en, ...labels });
	const nameOf = (role: string) => roleLabels[role] ?? role;

	let busy = $state<string | null>(null);
	let error = $state("");

	async function run(key: string, call: () => Promise<string | undefined | void>) {
		busy = key;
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
		<h3 class="text-lg font-semibold">{t.title}</h3>
		<p class="text-sm text-muted-foreground">{t.description}</p>
	</div>

	{#if error}
		<p class="text-sm text-destructive" role="alert">{error}</p>
	{/if}

	<div class="overflow-x-auto rounded-lg border">
		<table class="w-full text-sm">
			<thead class="bg-muted/40 text-left text-xs text-muted-foreground">
				<tr>
					<th scope="col" class="px-4 py-2 font-medium">{t.member}</th>
					<th scope="col" class="px-4 py-2 font-medium">{t.roles}</th>
					{#if remove}
						<th scope="col" class="w-10 px-4 py-2"></th>
					{/if}
				</tr>
			</thead>
			<tbody class="divide-y">
				{#each members as member (member.id)}
					{@const toggled = offered(member)}
					<!-- Every role they hold, then those that can be given -->
					{@const shown = [...member.roles, ...toggled.filter((role) => !member.roles.includes(role))]}
					<tr>
						<th scope="row" class="px-4 py-3 text-left font-normal">
							<div class="flex items-center gap-2 font-medium">
								{member.name}
								{#if member.self}
									<span class="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground uppercase">{t.you}</span>
								{/if}
							</div>
							{#if member.email !== member.name}
								<div class="text-xs text-muted-foreground">{member.email}</div>
							{/if}
						</th>
						<td class="px-4 py-3">
							<div class="flex flex-wrap gap-1.5">
								{#each shown as role (role)}
									{@const held = member.roles.includes(role)}
									{#if toggled.includes(role)}
										<button
											type="button"
											aria-pressed={held}
											aria-label={held ? t.take(nameOf(role), member.name) : t.give(nameOf(role), member.name)}
											title={held ? t.take(nameOf(role), member.name) : t.give(nameOf(role), member.name)}
											disabled={busy !== null}
											onclick={() => run(`${member.id}:${role}`, () => toggle(member, role))}
											class={[
												"cursor-pointer rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors disabled:cursor-default disabled:opacity-60",
												held ? "border-primary bg-primary text-primary-foreground" : "border-dashed text-muted-foreground hover:bg-muted",
											]}
										>
											{nameOf(role)}
										</button>
									{:else}
										<span class="rounded-full border border-transparent bg-muted px-2.5 py-0.5 text-xs font-medium">{nameOf(role)}</span>
									{/if}
								{:else}
									<span class="text-xs text-muted-foreground">{t.noRoles}</span>
								{/each}
							</div>
						</td>
						{#if remove}
							<td class="px-4 py-3 text-right">
								{#if removable(member)}
									<Button
										variant="ghost"
										size="icon"
										disabled={busy !== null}
										title={t.remove(member.name)}
										aria-label={t.remove(member.name)}
										class="cursor-pointer text-destructive hover:bg-destructive/10"
										onclick={() => run(`${member.id}:remove`, () => remove(member))}
									>
										<UserMinus class="size-4" />
									</Button>
								{/if}
							</td>
						{/if}
					</tr>
				{:else}
					<tr><td colspan={remove ? 3 : 2} class="p-8 text-center text-muted-foreground">{t.none}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>
