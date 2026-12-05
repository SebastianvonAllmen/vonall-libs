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

## Without better-auth

`clientAssertion({ clientId, kid, privateKey, audience })` signs the JWT (ES256, valid a minute, its own `jti`);
`exchangeCode({ …, tokenUrl, code, redirectURI, codeVerifier })` trades the code for tokens with it.
