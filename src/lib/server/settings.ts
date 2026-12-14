/**
 * The settings the app reads from its environment, which are set on the server (AGENTS.md,
 * "Deploy"). The app reads them when it starts and refuses to start without one. The database's
 * address, DATABASE_URL, is db.ts's.
 */
export interface Settings {
	/** The OAuth client the owner signs in to admin with, from Google Cloud Console */
	googleClientId: string;
	googleClientSecret: string;
	/** The site owner's Google account, the only one that can sign in to admin, in lowercase */
	adminEmail: string;
}

let loaded: Settings | undefined;

export function settings(): Settings {
	loaded ??= {
		googleClientId: required('GOOGLE_CLIENT_ID'),
		googleClientSecret: required('GOOGLE_CLIENT_SECRET'),
		adminEmail: required('ADMIN_EMAIL').toLowerCase()
	};
	return loaded;
}

function required(name: string): string {
	const value = process.env[name];
	if (!value) throw new Error(`${name} is not set`);
	return value;
}
