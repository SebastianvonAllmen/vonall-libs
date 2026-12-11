/** A change an admin made to how somebody else logs in: what the user is told about. */
export type AdminLoginChange = {
	/** Whose login changed */
	userId: string;
	/** The admin who changed it */
	adminId: string;
	change: "password" | "two-factor";
};

/** A better-auth call that succeeded, as the after hook sees it. */
export type AdminChangeCall = {
	/** The endpoint's path as better-auth declares it, e.g. "/change-password" */
	path: string;
	/** Whose session made the call: during an impersonation the impersonated user */
	callerUserId?: string;
	/** The admin, when the session is an impersonation */
	impersonatedBy?: string | null;
	/** The request body: the admin endpoints name the user in `userId` */
	body?: unknown;
};

// What an impersonating admin may do with the user's own endpoints (impersonationPolicy)
const OWN: Record<string, AdminLoginChange["change"]> = {
	"/change-password": "password",
	"/set-password": "password",
	"/two-factor/disable": "two-factor",
	"/two-factor/verify-totp": "two-factor",
	"/two-factor/generate-backup-codes": "two-factor",
};

/**
 * Whether a successful better-auth call was an admin changing somebody else's password or 2FA: as that user during an
 * impersonation, or through the admin plugin (`/admin/set-user-password`, `/admin/update-user` with
 * `twoFactorEnabled`). null for everything else, a user's own change included.
 */
export function adminLoginChange(call: AdminChangeCall): AdminLoginChange | null {
	if (call.impersonatedBy) {
		const change = OWN[call.path];
		return change && call.callerUserId ? { userId: call.callerUserId, adminId: call.impersonatedBy, change } : null;
	}
	const body = (call.body ?? {}) as { userId?: unknown; data?: unknown };
	const userId = typeof body.userId === "string" ? body.userId : undefined;
	if (!userId || !call.callerUserId || userId === call.callerUserId) return null;
	if (call.path === "/admin/set-user-password") return { userId, adminId: call.callerUserId, change: "password" };
	const data = body.data as Record<string, unknown> | undefined;
	if (call.path === "/admin/update-user" && data && "twoFactorEnabled" in data) {
		return { userId, adminId: call.callerUserId, change: "two-factor" };
	}
	return null;
}
