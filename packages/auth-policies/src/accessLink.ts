import { maskEmail } from "./email.js";

/**
 * What the access link asks of the app. Every function acts as the app itself, past any row security: the person
 * following the link is not signed in.
 */
export type AccessLinkPorts = {
	/** The user a link's token is for while it is valid, else null. With better-auth: `resetPasswordTokens` */
	userOfToken(token: string): Promise<string | null>;
	/** The token has done its work: it must not work again */
	useUpToken(token: string): Promise<void>;
	/** The account, null when there is none. `logins`: the ways it can sign in, "credential" for a password */
	account(userId: string): Promise<{ email: string; emailVerified: boolean; logins: string[] } | null>;
	/** The address is proven */
	confirmEmail(userId: string): Promise<void>;
	/** Takes the password and the second factor away, and ends every session: whoever chose them was not proven to own the address */
	removeLogin(userId: string): Promise<void>;
	/** Whether this is the account's password. False for an account without one */
	passwordMatches(userId: string, password: string): Promise<boolean>;
	/** Moves everything of the invited account into the one a provider login reached, and removes the invited one */
	merge(invitedUserId: string, intoUserId: string): Promise<void>;
	/** Sends the mail with a fresh link */
	sendLink(userId: string): Promise<void>;
};

export type AccessLinkState =
	/** The link is valid and the access is not set up: show the ways to set it up */
	| { mode: "setup"; userId: string; email: string; hasPassword: boolean }
	/** Nothing to set up (done already, or no such account): go on to the login or the target */
	| { mode: "done"; userId: string | null }
	/** The link ran out and the access is still missing: offer a fresh one. `emailHint` is masked */
	| { mode: "expired"; userId: string; emailHint: string };

export type AccessLinks = {
	/** What the page of the link shows. `forUserId`: the account the link names beside its token, for an expired one */
	state(token: string | null | undefined, forUserId?: string | null): Promise<AccessLinkState>;
	/**
	 * Before a provider login through the link: the address is the person's, so it counts as proven, and a password
	 * or second factor that whoever signed up with the address chose goes. The token stays valid until the login is
	 * back (keep it in a cookie): a person who breaks off can follow the link again. False for a link that ran out.
	 */
	claimForProviderLogin(token: string): Promise<boolean>;
	/**
	 * Back from the provider login. It reached the invited account (same address) or another one: then the invited
	 * account, which has no login of its own any more, goes into that one. Returns the signed-in user, or null when
	 * the link ran out meanwhile or the invited account has a login that cannot just go.
	 */
	finishProviderLogin(token: string, signedInUserId: string): Promise<string | null>;
	/**
	 * Signing in through the link with the password the person already has: the password proves the account is
	 * theirs, the link their address. Returns the address to sign in with, null for a wrong password or a dead link.
	 */
	confirmWithOwnPassword(token: string, password: string): Promise<string | null>;
	/** A fresh link by mail, only while the access is still missing. Tell the page nothing of the answer: it would say whom an id belongs to */
	resend(userId: string): Promise<boolean>;
};

/**
 * The link in a mail to someone whose account was made for them (named as a signer, invited by address): following
 * it proves the address and sets the access up, with a new password, a provider login or the password they already
 * have. Until then the account is nobody's: someone else may have signed up with the address before the mail.
 *
 *   const links = accessLinks({ ...resetPasswordTokens(() => auth.$context), account, confirmEmail, … });
 */
export function accessLinks(ports: AccessLinkPorts): AccessLinks {
	// Proven and with a way to sign in. Proven without one: a provider login through the link was broken off
	const setUp = (account: { emailVerified: boolean; logins: string[] }) => account.emailVerified && account.logins.length > 0;

	async function userOf(token: string | null | undefined): Promise<string | null> {
		return token ? await ports.userOfToken(token) : null;
	}

	return {
		async state(token, forUserId) {
			const userId = await userOf(token);
			const account = userId ? await ports.account(userId) : null;
			if (userId && account && !setUp(account)) {
				return { mode: "setup", userId, email: account.email, hasPassword: account.logins.includes("credential") };
			}
			// Set up already (the mail of a second invitation), used up or run out
			const invitedId = userId ?? forUserId ?? null;
			const invited = invitedId ? await ports.account(invitedId) : null;
			if (!invitedId || !invited || invited.emailVerified) return { mode: "done", userId: invited ? invitedId : null };
			return { mode: "expired", userId: invitedId, emailHint: maskEmail(invited.email) };
		},

		async claimForProviderLogin(token) {
			const userId = await userOf(token);
			if (!userId) return false;
			const account = await ports.account(userId);
			if (!account) return false;
			if (!account.emailVerified) {
				// Before the address counts as proven: a session of whoever signed up with it must not outlive this
				await ports.removeLogin(userId);
				await ports.confirmEmail(userId);
			}
			return true;
		},

		async finishProviderLogin(token, signedInUserId) {
			const invitedId = await userOf(token);
			if (!invitedId) return null;
			if (invitedId !== signedInUserId) {
				const invited = await ports.account(invitedId);
				if (!invited || invited.logins.length > 0) return null;
				await ports.merge(invitedId, signedInUserId);
			}
			await ports.useUpToken(token);
			return signedInUserId;
		},

		async confirmWithOwnPassword(token, password) {
			const userId = await userOf(token);
			if (!userId || !(await ports.passwordMatches(userId, password))) return null;
			await ports.confirmEmail(userId);
			await ports.useUpToken(token);
			return (await ports.account(userId))?.email ?? null;
		},

		async resend(userId) {
			const account = await ports.account(userId);
			if (!account || account.emailVerified) return false;
			await ports.sendLink(userId);
			return true;
		},
	};
}

/** The part of better-auth's context the tokens need: `await auth.$context`. */
export type VerificationStore = {
	internalAdapter: {
		findVerificationValue(identifier: string): Promise<{ value: string; expiresAt: Date } | null | undefined>;
		deleteVerificationByIdentifier(identifier: string): Promise<unknown>;
	};
};

/**
 * `userOfToken` and `useUpToken` over better-auth's token for setting a password (`requestPasswordReset`, the
 * `token` its link carries): the link of the mail is then also the link that sets a new password. `context` is
 * asked at each use, so the module that builds the auth instance may import this one.
 */
export function resetPasswordTokens(context: () => Promise<VerificationStore>): Pick<AccessLinkPorts, "userOfToken" | "useUpToken"> {
	const identifier = (token: string) => `reset-password:${token}`;
	return {
		async userOfToken(token) {
			const verification = await (await context()).internalAdapter.findVerificationValue(identifier(token));
			return verification && verification.expiresAt >= new Date() ? verification.value : null;
		},
		async useUpToken(token) {
			await (await context()).internalAdapter.deleteVerificationByIdentifier(identifier(token));
		},
	};
}
