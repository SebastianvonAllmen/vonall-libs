# @vonall/edu-id

SWITCH edu-ID as a login for [better-auth](https://better-auth.com). edu-ID wants the client proven by a signed JWT
(`private_key_jwt`) instead of a client secret; this is that, as one entry for `genericOAuth`.

```ts
import { genericOAuth } from "better-auth/plugins";
import { eduIdProvider } from "@vonall/edu-id";

genericOAuth({
	config: [
		eduIdProvider({
			clientId: env.SWITCH_CLIENT_ID,
			kid: env.SWITCH_KID,
			privateKey: () => readSecret("SWITCH_PRIVATE_KEY_BASE64"), // PEM, or the PEM in base64; read at the first login
			test: dev, // login.test.eduid.ch
		}),
	],
});
```

Options beyond those shown: `alg` (default `ES256`; `RS256` for an RSA key), `test: true` for the test instance
(`eduIdBaseUrl(test)` is its address), `scopes`, `providerId` and `fetch`.

The provider's id is `switch` (`EDU_ID_PROVIDER_ID`; another with `providerId`), so the callback to register in the Resource Registry is
`<origin>/api/auth/oauth2/callback/switch`. Scopes are `openid profile email` and `User.Read`; pass `scopes` for others.

## A person's ID at their organisation

```ts
uniqueIdFromClaims(claims, "bfh.ch"); // "13696309@bfh.ch", or null
```

Reads `swissEduIDLinkedAffiliationUniqueID`, `swissEduPersonUniqueID` and `eduPersonUniqueID`, as far as the Resource
Registry releases them.

## 2-step login

edu-ID requires its 2-step login when the app asks for it as an essential `acr` claim, for one login at a time (so
only some people, e.g. admins, need it). Whoever has no second factor yet is asked by edu-ID to set one up.

```ts
await authClient.signIn.social({ provider: "switch", callbackURL, additionalParams: eduIdMfaParams() });

// on the server, when the login's session is created: the ID token better-auth stored in the account
eduIdUsedMfa(account.idToken); // true: its acr is EDU_ID_MFA_ACR and it is at most 10 minutes old
```

Check `eduIdUsedMfa` on the server whatever the browser asked for: the parameter only asks. It reads the token without
checking its signature, so give it the one from the token endpoint (`account.idToken`), never one from a browser.
`acr_values` alone would not enforce anything; do not send it with `eduIdMfaParams()`.

## Without better-auth

`clientAssertion({ clientId, kid, privateKey, audience })` signs the JWT (ES256, valid a minute, its own `jti`);
`exchangeCode({ …, tokenUrl, code, redirectURI, codeVerifier })` trades the code for tokens with it.
