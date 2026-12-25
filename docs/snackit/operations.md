# Snackit operations

## First administrator

Sign in on Snackit with a dedicated Google account and finish customer setup. Keep the vendor account separate. In an interactive terminal on the trusted application host, run `npm run admin:grant`. Verify the environment and email before typing `GRANT ADMIN`. This changes the live user role. The command needs Firebase Admin user lookup and database access. Sign out and back in with Google, then visit /admin.

## Listing review

Under Stalls, search by vendor ID. Verify ownership independently before selecting Approve identity and Confirm decision. Open Review documents and check the actual certificate, registration number, business and validity. A portal link alone does not establish validity. Use Verify document and Confirm decision for valid evidence. Otherwise reject with a clear reason. Both checks must pass for publication. The partner manages open status separately.

## Media and QR

Marketing and Menu share a limit of 36 assets per stall, with up to six published photos per dish, each up to 16 MiB. Only upload content suitable for public display. Files retain original metadata. Remove sensitive metadata first. Drafts are owner-only. Once a stall passes review, its published media appears without separate moderation. A published header can contain several slides. Use Move to first to choose the lead. Autoplay is muted and respects reduced motion and data saving. Use a widely supported video codec as uploads are not transcoded.

Storage defaults to ~/.snackit/media under the server account. Set SNACKIT_MEDIA_DIR to a dedicated persistent directory outside the web root, unique per environment. Back up the full directory including gallery.json alongside the database. This implementation assumes a single server with persistent disk. Before scaling to multiple instances, migrate to shared object storage with coordinated metadata updates.

Customers select a stall before entering the four digits shown on its stand. A code is stable for that stall and QR secret. It is not a globally unique identifier. Replacing a QR secret requires reprinting the stand. The app checks the same publication status, location and cooldown for scans and manual entries. After five failed manual verifications in 15 minutes the customer can still scan. This limiter uses server memory and resets on restart.

QR design preferences and background photos stay in the current browser. Save a downloadable copy and test the printed stand with a phone before display.
