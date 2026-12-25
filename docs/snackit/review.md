# Snackit UI and release review

[Motion preview](motion.webm) · [Mobile](mobile.png) · [Mobile at night](dark-mobile.png) · [Appearance](appearance.png) · [Desktop](desktop.png) · [Desktop at night](dark-desktop.png) · [Images and prompts](artwork.md)

## Appearance and motion

Choose Light, Dark or System in **Account → Appearance**. On desktop, guests can open My account in the footer. System follows the device by default. Snackit saves the choice on this browser, including for guests, and reads it before the app renders.

**Animations** is independent of the colour theme. System follows the device's reduced-motion preference by default. Choose Full to enable motion in Snackit or Reduced to switch it off. This setting applies only to Snackit in the current browser.

The banner slides every 4.2 seconds. Swipe or select a dot to change slides. The timer restarts after a manual change. Use Pause to hold a slide. The timer also stops offscreen, in a hidden tab, when keyboard focus is on a slide's action, or while a dialog is open.

On phones, the floating tab bar and separate Account button hide on downward scroll and return when you scroll up. Drag a sheet's handle down to dismiss it. Scroll up partway through a long list to bring up **Back to top**.

Opening a dish shows a [short illustration](dish-loading.png) while its details render. Returning to the list restores the scroll position. With reduced motion enabled, the introduction, automatic rotation, moving search hints, animated theme changes and page animations stop. The recording shows a Chrome mobile viewport with the app's offline sample menus.

## Product decisions

Snackit is a walk-to-stall food finder. Prices come from the menu, travel times on cards are estimates and payment takes place at the counter. The Android experience uses an installable progressive web app with a standalone window. This release does not include a signed APK or a Play Store submission.

- Guests can explore without signing in. Hearts save a stall, including when tapped on a dish. Customer history and actions require a registered account.
- Discovery includes categories, budget, distance, opening status, dietary preference and sorting. Browser Back restores the results and filters.
- Mobile uses a five-item bottom bar, scrollable food categories and sheets. Desktop has a sticky search header. Reduced motion follows the device preference.
- Help uses a structured report form and a status history. Site reviews live under About and Help. Stall reviews still require a check-in.
- Partner signup submits an FSSAI number for manual review. The previous simulated DigiLocker step, placeholder identity numbers, automatic verification and demo account switching were removed. Real DigiLocker integration is outside this release.
- Customer, partner and admin sessions now require verified Firebase identities. Existing accounts need a matching Firebase UID. Legacy test accounts or mismatched records require a reviewed migration. No account data was migrated.
- The app loads a labelled read-only snapshot of 9 stalls and 29 dishes while live menus are unavailable. It contains no customer history. The service worker precaches versioned build assets and excludes API responses. Camera and device location are requested for QR verification.

## Running the project

Follow the [login and backend guide](backend.md) for database access, Firebase credentials and staging checks.

Use npm with the updated package-lock.json. Node 22.14 on the development machine passed the build. Some installed Firebase packages reported engine warnings. Use a compatible Node version such as 24.12 or newer when preparing a release.

```powershell
npm ci
npm run lint
npm test
npm run build
npm start
```

The default port is 3000. Set PORT to change it and SNACKIT_HOST to choose the bind address. For hot reload, run `npm run dev`. For offline or installation checks use the production build on a separate origin from the development server. Android needs an HTTPS deployment accessible to the device. Open the site in Chrome and use **Install app** in the menu or footer. A desktop localhost URL is local to that computer.

## Verification

| Check | Result |
| --- | --- |
| TypeScript, production build and 8 unit tests | Passed |
| 25 guest paths at 320, 390, 768 and 1440 CSS pixels with fixture responses | No uncaught page errors or document overflow detected |
| Appearance and system changes, including reload and reduced motion | Checked in Chrome |
| Carousel looping with a stationary pointer, manual swipe and resume, Pause and Play | Checked with Chrome mouse and touch inputs |
| Directional navigation visibility, sheet dismissal, tab changes, related dishes and scroll restoration | Checked in Chrome with a mobile viewport |
| Tablet and laptop home at 768 and 1366 pixels | Visually inspected |
| Search, price filter, Back, menu, directions mode, guest sign-in prompt and invalid phone validation | Checked in Chrome |
| Offline reload and navigation | Saved theme, sample menus and dish details available after cache installation |
| Chrome installability in a fresh regular profile | No reported errors |
| Isolated PGlite database with generated schema | Seeded 9 stalls, checked returning account, edited profile, partner registration, pending document state and dashboard queries |
| Partner and admin dashboards with test fixtures | 5 partner tabs and 4 admin tabs rendered at 360 pixels |

## Before public launch

1. The configured PostgreSQL connection timed out. Restore database connectivity and check the schema in staging. Automatic demo seeding was removed. Review previously seeded content and accounts before enabling public traffic.
2. Verify Google login, real SMS and reCAPTCHA, the allowed Firebase host, account migration and all three roles against staging. Check saved stalls, reports, edits and moderation with live test accounts.
3. Check both travel modes and scan a physical stall QR on a phone with HTTPS, GPS and camera access. Check permission denial and manual code entry.
4. Install on a physical Android device over HTTPS and measure load times on a mobile network. Verify business contacts, location coverage, policies and menu imagery with the owner before publishing.

No external deployment, real account creation, SMS delivery or physical QR check-in was performed.

## In-app directions

Set `VITE_GOOGLE_MAPS_API_KEY` at build time for Google Maps. The browser key is visible to clients. Restrict it to Maps JavaScript API and Routes API and allow only the app origins. Use separate development and production keys. Configure `VITE_GOOGLE_MAP_ID` for production advanced markers. Rebuild after changes. GPS updates the marker locally. Google receives endpoints for routes and traffic data. Movement-triggered route calls wait at least 30 seconds on foot or 10 seconds when driving. Map loads and routes can incur charges.

Without a browser key the Leaflet view loads [OpenStreetMap tiles](https://operations.osmfoundation.org/policies/tiles/) on demand. The public [FOSSGIS OSRM service](https://routing.openstreetmap.de/about.html) receives route endpoints and logs requests. The browser spaces requests by at least 1.1 seconds per tab. GPS rerouting requires meaningful movement and waits at least ten seconds between updates. The walking estimate uses 80 metres per minute along the returned path. Driving time uses the route estimate without live traffic.

The public services are suitable for low-volume testing. Before a larger rollout, provision routing and tiles for the expected aggregate traffic. Set VITE_ROUTING_BASE_URL to an OSRM-compatible endpoint with /routed-foot and /routed-car paths, update the tile provider and attribution as needed, and review the location disclosure. Do not cache maps for offline downloads.
