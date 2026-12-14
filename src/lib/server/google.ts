import { createHash, randomBytes } from 'node:crypto';
import { settings } from './settings.ts';

// Signing in with Google, as Meals does: OAuth's authorization code flow, with PKCE.

const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
// If Google's token endpoint stalls, the sign-in gives up after this long and says it failed,
// rather than hanging until nginx answers with its own error page.
const TIMEOUT_MS = 10_000;

/** The Google account someone signed in with */
export interface GoogleAccount {
	email: string;
	/** Whether Google has checked that the account's owner has this address */
	emailVerified: boolean;
}

/** Where Google sends the browser back to. It must be one of the OAuth client's redirect URIs. */
function redirectUri(origin: string): string {
	return `${origin}/admin/login/google/callback`;
}

/** A random value for the state check or the PKCE code verifier */
export function randomToken(): string {
	return randomBytes(32).toString('base64url');
}

/** Google's sign-in page, which sends the browser back to redirectUri with a code */
export function authorizationUrl(origin: string, state: string, codeVerifier: string): URL {
	const url = new URL(AUTHORIZE_URL);
	url.search = new URLSearchParams({
		response_type: 'code',
		client_id: settings().googleClientId,
		redirect_uri: redirectUri(origin),
		scope: 'openid email',
		state,
		code_challenge: createHash('sha256').update(codeVerifier).digest('base64url'),
		code_challenge_method: 'S256',
		// Lets someone signed in to several Google accounts pick the owner's.
		prompt: 'select_account'
	}).toString();
	return url;
}

/**
 * Exchanges the code from Google's redirect for the account that signed in. The ID token comes
 * straight from Google's token endpoint over TLS, so OpenID Connect (Core 3.1.3.7) doesn't require
 * checking its signature; its issuer, audience and expiry are still checked.
 */
export async function exchangeCode(
	origin: string,
	code: string,
	codeVerifier: string
): Promise<GoogleAccount> {
	const { googleClientId, googleClientSecret } = settings();
	const response = await fetch(TOKEN_URL, {
		method: 'POST',
		headers: { accept: 'application/json' },
		body: new URLSearchParams({
			grant_type: 'authorization_code',
			code,
			code_verifier: codeVerifier,
			redirect_uri: redirectUri(origin),
			client_id: googleClientId,
			client_secret: googleClientSecret
		}),
		signal: AbortSignal.timeout(TIMEOUT_MS)
	});
	if (!response.ok) {
		throw new Error(`Google's token endpoint answered ${response.status}: ${await response.text()}`);
	}
	const { id_token: idToken } = (await response.json()) as { id_token?: unknown };
	const payload = typeof idToken === 'string' ? idToken.split('.')[1] : undefined;
	if (!payload) throw new Error('Google sent no ID token');

	const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Record<string, unknown>;
	if (!ISSUERS.includes(String(claims.iss))) throw new Error('The ID token is from another issuer');
	if (claims.aud !== googleClientId) throw new Error('The ID token is for another client');
	if (typeof claims.exp !== 'number' || claims.exp * 1000 <= Date.now()) {
		throw new Error('The ID token has expired');
	}
	if (typeof claims.email !== 'string' || typeof claims.email_verified !== 'boolean') {
		throw new Error('The ID token has no email address');
	}
	return { email: claims.email, emailVerified: claims.email_verified };
}
