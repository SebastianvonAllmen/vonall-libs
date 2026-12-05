export type RolePolicyOptions = {
	/** The roles that are given in the app. One a member holds can always be taken away, also one no longer listed. */
	grantable: string[];
	/**
	 * Roles that are neither given nor taken in the app, and whose holders are not changed at all: they are set where
	 * the app or the organization is set up. Default: "owner"; `[]` for none.
	 */
	protectedRoles?: string[];
};

export type RoleRequest = {
	/** The roles the person holds now: a list, or better-auth's comma-separated `user.role` or `member.role` */
	current: string[] | string | null | undefined;
	/** The role to give when the person lacks it, to take when they hold it */
	role: string;
	/** What the person asking may do. Giving and taking are two permissions */
	may: { assign: boolean; revoke: boolean };
};

export type RoleChange =
	| { roles: string[]; change: "assign" | "revoke" }
	/**
	 * "protected": the role, or the member holding one, is not changed in the app. "not-grantable": the app does not
	 * give this role. "not-allowed": the person asking lacks the permission for this direction.
	 */
	| { refused: "protected" | "not-grantable" | "not-allowed"; change: "assign" | "revoke" };

/** "admin, editor" or a list → the role names, trimmed, without empty ones and without doubles. */
export function roleNames(roles: string[] | string | null | undefined): string[] {
	const list = Array.isArray(roles) ? roles : (roles ?? "").split(",");
	return [...new Set(list.map((role) => role.trim()).filter(Boolean))];
}

/**
 * Who may give and take which role: of a user of the app, or of a member of an organization. It does not care
 * where the role is stored. Returns the person's new roles, or why not:
 *
 *   const roles = rolePolicy({ grantable: ["admin", "editor", "viewer"] });
 *   const result = roles.toggle({ current: member.role, role: "editor", may: { assign, revoke } });
 *   if ("refused" in result) …; else save result.roles
 *
 * The answer is for the server: a client that hides a button has decided nothing.
 */
export function rolePolicy(options: RolePolicyOptions): {
	toggle(request: RoleRequest): RoleChange;
	/** The roles someone with these permissions can toggle on a person with these roles: what the UI offers */
	offered(request: Omit<RoleRequest, "role">): string[];
} {
	const grantable = roleNames(options.grantable);
	const protectedRoles = roleNames(options.protectedRoles ?? ["owner"]);
	const overlap = grantable.filter((role) => protectedRoles.includes(role));
	if (overlap.length > 0) throw new Error(`@vonall/auth-policies: a role is grantable or protected, not both: ${overlap.join(", ")}`);

	function toggle({ current, role, may }: RoleRequest): RoleChange {
		const held = roleNames(current);
		const name = role.trim();
		const change = held.includes(name) ? "revoke" : "assign";
		if (protectedRoles.includes(name) || held.some((one) => protectedRoles.includes(one))) return { refused: "protected", change };
		if (!may[change]) return { refused: "not-allowed", change };
		if (change === "revoke") return { roles: held.filter((one) => one !== name), change };
		if (!grantable.includes(name)) return { refused: "not-grantable", change };
		return { roles: [...held, name], change };
	}

	return {
		toggle,
		offered: ({ current, may }) => {
			const held = roleNames(current);
			// What they hold beyond the grantable can still be taken away
			return [...new Set([...grantable, ...held])].filter((role) => !("refused" in toggle({ current, role, may })));
		},
	};
}
