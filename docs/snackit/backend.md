# Snackit login and backend setup

## Test login locally without cloud credentials

With the Firebase CLI available, run `npm run preview:login`. Open [the local test profile](http://127.0.0.1:3100/profile) on this computer. Use **Log in → Continue with Google → Add new account → Auto-generate user information → Sign in with Google.com**. Enter an age and complete onboarding. Use fictional data only.

This separate preview uses the [Firebase Authentication emulator](https://firebase.google.com/docs/emulator-suite/connect_auth) on loopback port 9099 and an empty, temporary PostgreSQL database. No real sign-in or SMS occurs. Test data disappears when the process stops. The live configuration and the regular server remain separate.

## Secure the credentials first

If any database password has been shared, [change it in Cloud SQL → Users](https://docs.cloud.google.com/sql/docs/postgres/create-manage-users) and rotate it anywhere it was reused. Review recent database access and retire unused sessions. Remove the old `DATABASE_URL`, `SQL_PASSWORD` and `SQL_ADMIN_PASSWORD` entries from the runtime environment after rotation. Do not reuse an administrator password for the app.

Keep secrets in a managed secret store or a local, ignored `.env` file. Use [.env.example](../../.env.example) for field names. Never share a password, private key, OTP, service-account file or connection URI in chat, client code or logs. Only browser configuration can use the `VITE_` prefix. Keep credential files outside the project directory and the Vite serving root.

## Configure Google Cloud

### Current local setup

Snackit uses automatic IAM database authentication with the Cloud SQL Node.js connector. The database is `postgres` on `snacitdata`. The local backend uses Application Default Credentials to impersonate `snackit-runtime@snacit-fccf8.iam.gserviceaccount.com`. The PostgreSQL username omits the `.gserviceaccount.com` suffix. Keep `CLOUD_SQL_AUTH_TYPE=IAM` and leave `CLOUD_SQL_PASSWORD` empty. The runtime has permissions to connect and log in to Cloud SQL, read instance metadata and look up Firebase users. The local operator can obtain short-lived access tokens for this service account.

On this database, the table owner must run [the runtime grants](../../scripts/grant-snackit-runtime.sql) once in Cloud SQL Studio. These grants use the existing tables and sequences. Run `npm run check:backend` to check access. An already running server picks up SQL grants on the next request. Skip the password-based role creation example below for this setup.

If local authorization expires, run the following command with the same Google account that has permission to impersonate the runtime service account.

```powershell
gcloud auth application-default login --impersonate-service-account=snackit-runtime@snacit-fccf8.iam.gserviceaccount.com --disable-quota-project
```

The local Windows settings disable metadata server detection. For deployment on Google Cloud use the attached runtime service account and omit `METADATA_SERVER_DETECTION`. Do not upload the development ADC file or local `.env`. Use an authorized HTTPS host for phone verification.

### Other environments

1. Enable the Cloud SQL Admin API. Use a dedicated service account with Cloud SQL Client access to the instance and permission to look up Firebase Auth users for token revocation checks (`firebaseauth.users.get`). Scope these grants to the required resources. [Connector setup](https://github.com/GoogleCloudPlatform/cloud-sql-nodejs-connector) and [Firebase permissions](https://firebase.google.com/docs/projects/iam/permissions) describe the two services.
2. In hosted environments attach the runtime service account to the service. For development use [Application Default Credentials](https://cloud.google.com/docs/authentication/set-up-adc-local-dev-environment). One option with the Google Cloud CLI and permission to impersonate the runtime service account is `gcloud auth application-default login --impersonate-service-account=SERVICE_ACCOUNT_EMAIL`. If using end-user ADC instead, follow the [Firebase-specific desktop OAuth instructions](https://firebase.google.com/docs/admin/setup#test-with-gcloud-end-user-credentials). The default gcloud OAuth client cannot authorize Firebase Authentication. The backend also accepts a separate Firebase Admin credential pair. The SQL connector still needs ADC.
3. Set `CLOUD_SQL_INSTANCE` to the instance connection name, `SQL_DB_NAME` to the database name, and `CLOUD_SQL_USER` and `CLOUD_SQL_PASSWORD` to the restricted database login. Use `CLOUD_SQL_IP_TYPE=PRIVATE` only with a route to the private network. The default is public IP through the authenticated connector. Avoid opening PostgreSQL to the internet.
4. The app ignores direct database credentials while a connector instance is configured. For a separate PostgreSQL installation leave the instance empty and set `DATABASE_URL`. URL-encode credentials in URIs. Remote connections require certificate verification. Supply `SQL_CA_FILE` when the database uses a private CA. Unencrypted direct connections are limited to loopback.

## Provision a restricted database role

Cloud SQL can give [elevated privileges to new built-in users](https://docs.cloud.google.com/sql/docs/postgres/users). Have the database owner create a dedicated, non-owner role in PostgreSQL. The connector checks for elevated privileges before sharing the pool with request handlers. Review the following example against the staging schema first. Use a secure interactive password prompt such as `\password snackit_app` in psql. Keep schema ownership and migration permissions separate.

```sql
CREATE ROLE snackit_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO snackit_app;
GRANT SELECT, INSERT, UPDATE ON
  public.users, public.customer_profiles, public.vendors, public.vendor_documents,
  public.reviews, public.complaints TO snackit_app;
GRANT SELECT, INSERT ON
  public.review_audit_history, public.vendor_engagement_events,
  public.verified_visits, public.website_reviews TO snackit_app;
GRANT SELECT, INSERT, DELETE ON public.saved_favourites TO snackit_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.menu_items TO snackit_app;
GRANT USAGE ON SEQUENCE
  public.users_id_seq, public.customer_profiles_id_seq, public.vendors_id_seq,
  public.vendor_documents_id_seq, public.reviews_id_seq, public.complaints_id_seq,
  public.review_audit_history_id_seq, public.vendor_engagement_events_id_seq,
  public.verified_visits_id_seq, public.website_reviews_id_seq,
  public.saved_favourites_id_seq, public.menu_items_id_seq TO snackit_app;
```

Check database CONNECT privileges, existing PUBLIC grants, role memberships, and actual sequence names. Use a schema owner to apply any reviewed schema changes first. In connector mode the migration CLI requires a separate `MIGRATION_DATABASE_URL`, for example through a loopback Cloud SQL Auth Proxy in a migration job. Back up existing data and review the proposed changes before applying any database migration. The runtime never creates demo users or tables. Check legacy demo accounts, old QR codes and vendor approvals separately. Schema defaults for new vendor approvals are pending. Existing rows need a separate review.

## Configure Firebase and test on staging

Google is the primary sign-in method. The mobile OTP form loads Firebase's managed reCAPTCHA Enterprise configuration. The production phone flow omits the interactive v2 verifier. The verifier in the separate local emulator is for mock SMS only.

The project uses [Identity Platform phone bot protection](https://docs.cloud.google.com/identity-platform/docs/recaptcha-enterprise) with phone enforcement set to ENFORCE, SMS bot scoring enabled and a BLOCK threshold of 0.5. Lower scores are denied before SMS delivery. Review blocked requests and legitimate user complaints before changing this threshold. Disabling Enterprise without updating the web client will stop OTP requests. The browser's 30-second resend timer is a convenience. Firebase enforces its own quotas and abuse protections.

- Use the same Firebase project for `VITE_FIREBASE_PROJECT_ID` and `FIREBASE_PROJECT_ID`. Copy the web app settings into the corresponding browser variables. Check the [Firebase API restrictions](https://firebase.google.com/docs/projects/api-keys). Rebuild after changing the web configuration.
- Enable [Google login](https://firebase.google.com/docs/auth/web/google-signin) and [Phone login](https://firebase.google.com/docs/auth/web/phone-auth). Add the staging hostname to authorized domains and set `APP_URL` to the HTTPS origin. Configure India in the SMS region policy. Check reCAPTCHA, [Blaze billing and SMS limits](https://firebase.google.com/docs/auth/limits). Use Firebase fictional phone numbers first. Real web phone auth requires an authorized hosted domain. Localhost is unsuitable for this check.
- Existing app accounts must map to the verified Firebase UID. An email match alone never grants access. Use an independently reviewed migration for old records. An admin must be provisioned separately by an authorized operator. New partners require identity and document approvals before discovery.
- Maps and Gemini are optional for login. Restrict the browser Maps key by API and referrer. Enabling Gemini sends submitted review or complaint text to that service. Review consent and data handling before enabling it.

## Run and verify

Use npm and a compatible Node runtime, preferably Node 24.12 or newer. The development machine used Node 22.14 and reported dependency engine warnings.

```powershell
npm ci
npm run lint
npm test
npm run check:backend
npm run build
npm start
```

`npm test` uses a disposable PostgreSQL database and simulated Firebase identities. `npm run check:backend` performs read-only account schema and permission checks and asks the server credential provider for an access token. It prints no credential values. A failed prerequisite exits with a non-zero code. Restart the server after changing secrets. For hot reload use `npm run dev`.

The login sheet checks `/api/auth/ready` before offering sign-in. Readiness cannot confirm provider settings, all IAM grants or SMS delivery. Verify sign-in, customer onboarding, repeat login, reload, logout, account suspension and revocation on staging. Next test partner registration, document review and identity approval using separate staging users. Verify saved stalls, QR visits, reviews, complaints and moderation.

Before scaling out, configure HTTPS, proxy trust for the actual deployment and shared rate limits across instances. The built-in per-IP limits are process-local and cover the Snackit API. Firebase handles SMS delivery and its own abuse controls. Keep the Firebase popup and reCAPTCHA working when testing a page-level content security policy. API responses already have a restrictive policy and use `no-store`.

