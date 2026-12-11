// The rules around a login, as pure functions: nothing here reads a request, a database or the environment.
export { sessionPolicy, type SessionPolicy, type SessionPolicyOptions } from "./session.js";
export { twoFactorPolicy, type TwoFactorPolicy, type TwoFactorPolicyOptions, type TwoFactorState } from "./twoFactor.js";
export { emailProven, isAdminEmail, linksProvingAddress, maskEmail, owesEmailVerification, parseAdminEmails, withRole, type EmailProof } from "./email.js";
export { impersonationPolicy, type ImpersonationPolicyOptions } from "./impersonation.js";
export { appAuthEntry, authEvents, clientAddress, type AuthCall, type AuthEventEntry, type AuthEventName, type AuthEventsOptions, type LoginMethod } from "./events.js";
export { IMPERSONATION_SIGN_OUT, IMPERSONATION_STOP, impersonationLog, type ImpersonationEndReason, type ImpersonationLogEntry, type ImpersonationLogOptions, type ImpersonationSession } from "./impersonationLog.js";
export { rolePolicy, roleNames, type RoleChange, type RolePolicyOptions, type RoleRequest } from "./roles.js";
export { accessLinks, resetPasswordTokens, type AccessLinkPorts, type AccessLinkState, type AccessLinks, type VerificationStore } from "./accessLink.js";
export { secondFactorPolicy, type LoginEvidence, type SecondFactor, type SecondFactorPolicy, type SecondFactorPolicyOptions } from "./secondFactor.js";
export { adminLoginChange, type AdminChangeCall, type AdminLoginChange } from "./adminChange.js";
