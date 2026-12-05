<!--
	The devices an account is signed in on: which one this is, when each was last used, and the buttons that end one
	or all the others. It knows nothing of the auth library: the page gives the sessions and the callbacks.
-->
<script lang="ts" module>
	export const en = {
		title: "Active sessions",
		description: "The devices you are signed in on.",
		current: "This device",
		unknownBrowser: "Unknown browser",
		unknownSystem: "Unknown system",
		lastActive: "Last active:",
		end: "End this session",
		endOthers: "End all others",
		none: "No active sessions.",
		failed: "The session could not be ended.",
	};
	export const de: typeof en = {
		title: "Aktive Sitzungen",
		description: "Die Geräte, auf denen Sie angemeldet sind.",
		current: "Dieses Gerät",
		unknownBrowser: "Unbekannter Browser",
		unknownSystem: "Unbekanntes System",
		lastActive: "Zuletzt aktiv:",
		end: "Diese Sitzung beenden",
		endOthers: "Alle anderen beenden",
		none: "Keine aktiven Sitzungen.",
		failed: "Die Sitzung konnte nicht beendet werden.",
	};

	export type SessionEntry = {
		/** What `revoke` gets. Never a session token the browser should not hold: an id, or a token only of the user's own sessions */
		id: string;
		/** The session of this very browser: it has no button to end it */
		current?: boolean;
		userAgent?: string | null;
		ipAddress?: string | null;
		lastActive?: Date | string | null;
	};

	/** "Firefox", "Chrome", … from a User-Agent header; null when it names none of the common ones */
	export function browserOf(userAgent: string | null | undefined): string | null {
		const ua = userAgent ?? "";
		// The order matters: Edge and Opera also say Chrome, Chrome also says Safari
		const known: [RegExp, string][] = [
			[/Edg(e|A|iOS)?\//, "Edge"],
			[/OPR\/|Opera/, "Opera"],
			[/Firefox\/|FxiOS\//, "Firefox"],
			[/Chrome\/|CriOS\//, "Chrome"],
			[/Safari\//, "Safari"],
		];
		return known.find(([pattern]) => pattern.test(ua))?.[1] ?? null;
	}

	/** "Windows", "macOS", … from a User-Agent header; null when it names none of the common ones */
	export function systemOf(userAgent: string | null | undefined): string | null {
		const ua = userAgent ?? "";
		// The order matters: Android also says Linux, an iPad may say Mac OS X
		const known: [RegExp, string][] = [
			[/Android/, "Android"],
			[/iPhone|iPad|iPod/, "iOS"],
			[/Windows/, "Windows"],
			[/Mac OS X|Macintosh/, "macOS"],
			[/CrOS/, "ChromeOS"],
			[/Linux/, "Linux"],
		];
		return known.find(([pattern]) => pattern.test(ua))?.[1] ?? null;
	}

	export function deviceOf(userAgent: string | null | undefined): "phone" | "tablet" | "computer" {
		const ua = (userAgent ?? "").toLowerCase();
		if (ua.includes("ipad") || ua.includes("tablet")) return "tablet";
		if (ua.includes("mobile") || ua.includes("iphone") || ua.includes("android")) return "phone";
		return "computer";
	}
</script>

<script lang="ts">
	import { Button } from "$lib/registry/ui/button/index.js";
	import { Globe, LogOut, Monitor, Smartphone, Tablet, X } from "@lucide/svelte";

	let {
		sessions,
		revoke,
		revokeOthers,
		locale,
		labels = {},
	}: {
		sessions: SessionEntry[];
		/** Ends one session. Returns the message of an error; afterwards the page gives the new list */
		revoke: (id: string) => Promise<string | undefined | void>;
		/** Ends every session but this one. Without it there is no such button */
		revokeOthers?: () => Promise<string | undefined | void>;
		/** For the dates, e.g. "de-CH". Default: the browser's */
		locale?: string;
		labels?: Partial<typeof en>;
	} = $props();

	const t = $derived({ ...en, ...labels });
	const icons = { phone: Smartphone, tablet: Tablet, computer: Monitor };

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

	function formatted(date: Date | string | null | undefined): string | null {
		const time = date ? new Date(date) : null;
		if (!time || Number.isNaN(time.getTime())) return null;
		return time.toLocaleString(locale, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
	}
</script>

<div class="space-y-6">
	<div class="flex items-center justify-between gap-4">
		<div>
			<h3 class="text-lg font-semibold">{t.title}</h3>
			<p class="text-sm text-muted-foreground">{t.description}</p>
		</div>
		{#if revokeOthers && sessions.some((session) => !session.current)}
			<Button variant="destructive" size="sm" disabled={busy !== null} onclick={() => run("others", revokeOthers)} class="flex shrink-0 cursor-pointer gap-2">
				<LogOut class="size-4" />
				{t.endOthers}
			</Button>
		{/if}
	</div>

	{#if error}
		<p class="text-sm text-destructive" role="alert">{error}</p>
	{/if}

	<ul class="divide-y overflow-hidden rounded-lg border">
		{#each sessions as session (session.id)}
			{@const DeviceIcon = icons[deviceOf(session.userAgent)]}
			{@const lastActive = formatted(session.lastActive)}
			<li class="flex items-center justify-between gap-4 bg-muted/10 p-4">
				<div class="flex min-w-0 items-center gap-4">
					<div class="rounded-full bg-muted p-2">
						<DeviceIcon class="size-5 text-muted-foreground" />
					</div>
					<div class="min-w-0">
						<div class="flex flex-wrap items-center gap-2">
							<span class="font-medium">{browserOf(session.userAgent) ?? t.unknownBrowser}</span>
							{#if session.current}
								<span class="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 uppercase dark:text-emerald-400">{t.current}</span>
							{/if}
						</div>
						<div class="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
							<Globe class="size-3 shrink-0" />
							<span class="truncate">{systemOf(session.userAgent) ?? t.unknownSystem}{session.ipAddress ? ` • ${session.ipAddress}` : ""}</span>
						</div>
						{#if lastActive}
							<p class="mt-1 text-[11px] text-muted-foreground/80">{t.lastActive} {lastActive}</p>
						{/if}
					</div>
				</div>
				{#if !session.current}
					<Button
						variant="ghost"
						size="icon"
						disabled={busy !== null}
						title={t.end}
						aria-label={t.end}
						class="shrink-0 cursor-pointer text-destructive hover:bg-destructive/10"
						onclick={() => run(session.id, () => revoke(session.id))}
					>
						<X class="size-4" />
					</Button>
				{/if}
			</li>
		{:else}
			<li class="p-8 text-center text-muted-foreground">{t.none}</li>
		{/each}
	</ul>
</div>
