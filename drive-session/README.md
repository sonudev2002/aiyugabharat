# Drive session service

The two galleries share the same Google Web client. Each installation has its own random session scoped to an app. D1 holds a hash of that handle and the encrypted Google refresh token. Idle records expire after 180 days. Logout removes the local grant and requests server deletion. If offline, the unreachable record expires later. Google may cancel authorization sooner. Do not log request or response bodies.

## Setup

Run from this directory with the Cloudflare account that owns the intended Worker. Check that the Worker name is unused before deploying. Keep all credentials outside the GitHub Pages repository.

1. Run `node test.mjs` with Node 24. Tests use local SQLite and a simulated Google endpoint.
2. Run `npx wrangler login` and `npx wrangler whoami` to verify the account.
3. Run `npx wrangler d1 create ayb-drive-sessions`. Set database_id in wrangler.toml, then run `npx wrangler d1 execute ayb-drive-sessions --remote --file=schema.sql`.
4. Run `npx wrangler deploy`. The service rejects requests until both secrets exist.
5. Set GOOGLE_CLIENT_SECRET using `npx wrangler secret put GOOGLE_CLIENT_SECRET` with the secret for the existing Google Web client. Generate SESSION_KEY using a secure random generator for 32 bytes encoded in standard base64 and set it via `npx wrangler secret put SESSION_KEY`. Store a protected copy. Changing this key invalidates existing grants.
6. Verify the deployed HTTPS origin belongs to this Worker. Set sessionHost in both auth.js files to that origin without a trailing slash and increment both service worker cache versions. Never enter secrets in the web apps.
7. Verify that Google permits https://aiyugabharat.com as the JavaScript origin for this client. Connect each app once. Test a browser restart, sync after expiry, and separate logouts. If Google returns no refresh token, temporary access is preserved. Renewing consent can affect both apps because the Google project is shared. Avoid revoking permissions with unsynced work.

When sessionHost is empty the apps only reuse short-lived access until it expires. Both modes require a trusted browser profile. Same-origin scripts can use browser credentials. No app login data belongs in image backups.
