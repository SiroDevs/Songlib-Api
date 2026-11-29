# Keycloak on Vercel

This service shares the SongLib API's Vercel deployment and domain:

- API: `https://songlive.vercel.app/api/v2`
- Keycloak realm issuer: `https://songlive.vercel.app/keycloak/realms/songlib`
- OIDC discovery: `https://songlive.vercel.app/keycloak/realms/songlib/.well-known/openid-configuration`

Keycloak uses PostgreSQL for its persistent data. The API continues using MongoDB for SongLib application data.

## Configure Vercel

1. In the Vercel project, set the Framework Preset to **Services**. Services must be enabled for the project. The root `vercel.json` routes `/api/v2` to the Express API and `/keycloak` to this container.
2. Create a managed PostgreSQL database with TLS enabled and add these Vercel environment variables for Production:

   | Variable | Value |
   | --- | --- |
   | `KC_HOSTNAME` | `https://songlive.vercel.app/keycloak` |
   | `KC_DB_URL` | `jdbc:postgresql://<host>:5432/<database>?sslmode=require` |
   | `KC_DB_USERNAME` | PostgreSQL username |
   | `KC_DB_PASSWORD` | PostgreSQL password (secret) |
   | `KC_BOOTSTRAP_ADMIN_USERNAME` | Initial Keycloak admin username |
   | `KC_BOOTSTRAP_ADMIN_PASSWORD` | Initial Keycloak admin password (secret) |
   | `KEYCLOAK_ISSUER_URL` | `https://songlive.vercel.app/keycloak/realms/songlib` |
   | `KEYCLOAK_AUDIENCE` | `songlib-api` |

   Keep the database and admin passwords in Vercel environment variables. Do not commit them to this repository. Use a PostgreSQL host that accepts connections from Vercel and configure connection limits appropriate for the Vercel service's scaling.
3. Set the Android app repository variables `KEYCLOAK_ISSUER_URL` and `KEYCLOAK_ANDROID_CLIENT_ID`. Use the issuer above and client ID `songlib-android`.
4. Deploy the Vercel project. Confirm the discovery URL above returns JSON and reports the exact issuer URL.

The API already reads `KEYCLOAK_ISSUER_URL` and `KEYCLOAK_AUDIENCE`. Its existing `ATLAS_URI` and `API_KEY` settings remain in place for MongoDB and admin content management.

## Realm and mobile clients

The container imports `songlib-realm.json` when the realm does not exist in PostgreSQL. The template creates a public Android OIDC client with Authorization Code flow, PKCE S256, production/debug redirect URIs, and the `songlib-api` audience mapper. Keycloak skips import when a realm with the same name already exists; manage later changes in the Admin Console or perform an explicit migration.

The realm allows sign-up and requires verified email. Configure SMTP in **Realm settings → Email** before enabling user registration for public use. The initial admin console is available at `https://songlive.vercel.app/keycloak/admin`; use the bootstrap admin credentials and restrict administrative access through your Vercel access controls after initial setup.

For iOS, add a separate public OIDC client to the same `songlib` realm using the iOS app's actual callback URI. Enable Standard Flow and PKCE S256, and attach the same `songlib-api` audience mapper. Do not use a client secret in a mobile app.
