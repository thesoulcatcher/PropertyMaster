# Handover: PropertyMaster Part A

Date: 2026-11-17, updated 2026-12-01 (3D viewer, app icon, house price importer). Written on the owner's PC.

## Where the working copy is

- **Working copy: `C:\Users\User\Desktop\Property AI Brain\Files\Projects\Property Master\PropertyMaster`** (drive C:).
- Why C: this time: the Property AI Brain's write guard only allows edits inside the Brain folder, so the earlier copy on E: could not be edited from this session.
- C: had about 4 GB free at the start. If it runs short, clone again to E: (`git clone` from the master copy) and continue there.
- `E:\Property Master Build` is the earlier copy, at commit 4f73dc4. It is now **behind** and was not changed. It can be deleted once the new commits are pushed.
- Master copy: https://github.com/thesoulcatcher/PropertyMaster (branch `main`).
- **Not pushed.** The brief says push after each step; the owner's standing instruction for this session is "do not push without approval". The commits are local only, waiting for that yes.

## What is done

| Module | State | Tests |
|---|---|---|
| 1 Foundation | Sign-up, email verification, sign-in, sessions, password reset and change, lockout, four roles and two sections, append-only audit log, consent record, profile, settings, data export, account deletion | foundation (21) |
| 2 Pay and trial | 14-day trial (config), tiers in config, recommend-a-friend (one free month each, once, on the friend's first payment), one-step cancel and resume, refunds with cooling-off, trial reminders, revenue summary | billing (14) |
| 3 Property Mentor | Six courses (strategies by nation, auctions, marketing and ad rules, conveyancing, surveying, brokers), lessons, quizzes marked on the server, progress; seven strategy pages, each with a four-nation table | mentor (9) |
| 4 Law by nation | Purchase tax, tenancy type, ending a tenancy, rent increases, deposits, landlord registration, HMO licensing; Scotland first; every row with source, check date and source date | law (5) |
| 5 Calculators | From session one, now with tax tables and HMO rules checked at source | purchase-tax, investment, hmo |
| Area maps | UK HPI parser and trends, crime (police.uk for England, Wales, NI; Scottish Government for Scotland), flood results with each body's wording, SVG line graph, heat map and choropleth map | area-maps (12) |
| Developer Studio | Entry buttons, five tabs, 13 project types with draft scopes, 3D floorplan model, furnished and unfurnished walkthrough paths, watermarked plan preview, gated export, gated staging | studio (11) |
| API server | Every module above behind sign-in and role checks, `node:http`, no dependencies | api (9) |
| Owner outreach | From session one, unchanged | outreach |

Total: **167 tests, all passing** (2026-12-03).

## Website (added 2026-11-25)

- `web/`: React 18.3.1 and Vite 5.4.11, installed with the owner's yes on 2026-11-25. 62 packages, none from Google.
- Screens: sign-up, sign-in, email confirm, password reset; home for each section; Property Mentor courses, lessons with the nation tables, quizzes; law by nation; all five calculators; area charts (example data, labelled); Developer Studio (buttons, tabs, new project with a floor plan, draft scope, plan drawing, 3D model and walkthrough summaries, locked export); Off-Market Finder and Outreach menus with gated items; plan, trial, cancel and recommend-a-friend; settings, choices, data download, account deletion; admin (features and sign-offs, members, audit log, revenue).
- Brand colours from brief section 9, light and dark themes, large text option, system fonts only.
- Checked in the browser on 2026-11-25: sign-up, sign-in, tax and deal calculators (figures checked by hand), an HMO lesson, area charts, a Studio project with locked export, admin as owner, and phone width with no sideways scrolling.
- Production build passes (`npm --prefix web run build`).
- Not done: the AI chat and roleplay screens.

## 3D viewer (added 2026-12-01)

- `web/src/view3d.js` (maths, tested in `tests/view3d.test.js`) and `web/src/pages/Viewer3D.jsx`. No library downloaded (D-019).
- 3D floorplan: orbit round the model, room names on the floors. 3D walkthrough: stands in each room at eye height, Previous and Next room, furniture on or off (labelled as an illustration). Drag, buttons or arrow keys; DRAFT drawn on every picture.
- Furniture is now placed side by side along the walls, never overlapping (tested).
- Checked in the browser on 2026-12-01: both views, turning, room changes, furniture, phone width.

## App icon (added 2026-12-01)

- `desktop/build/icon.ico` and `icon.png`, drawn by `desktop/build/make-icon.mjs` from the website's icon design (D-020). Written into the program and the installer, checked by reading the icon back from both files.
- Needs `winCodeSign-2.6.0` in `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\`. If the firewall blocks the builder, fetch it with Node and check its sha512 against the builder's, as was done for NSIS.

## House price data (added 2026-12-01)

- Importer: `scripts/import-hpi.mjs`, store: `src/area/hpi-store.js`, database migration 3, routes under `/api/area/hpi/`, tests in `tests/hpi-store.test.js` (D-021).
- The area page shows real charts once figures are loaded, Scotland first, with the source, publication date and licence beside them. Until then it keeps the labelled EXAMPLE charts.
- **Downloaded 2026-12-02 with the owner's yes:** `Average-prices-2026-09.csv` (7.25 MB, 152,730 rows, figures to September 2026, published 2026-11-18 on gov.uk, from publicdata.landregistry.gov.uk). Loaded into the local test database only (`data/dev.db`, git-ignored) and checked against the raw file: City of Edinburgh £306,447 in 2026-09, up 3.7% on the year, as the file states; 32 Scottish council areas, 9 English regions, 22 Welsh and 11 Northern Ireland areas. Checked in the browser: area search, line chart, heat map, source line.
- **Windows app (2026-12-02):** `scripts/fetch-hpi.mjs` puts the file and an `hpi.json` (source, publication date) in `desktop/data/hpi`, which the installer ships. On first start the app loads it into the member's own database, about 1.5 seconds after the window opens, and again only when a newer file ships. Checked on the built program: 152,730 rows loaded by itself, City of Edinburgh £306,447 in 2026-09.
- `desktop/data/` is git-ignored: before building an installer on another machine, run `fetch-hpi.mjs` and `fetch-boundaries.mjs` (each a download, owner's yes first).

## Price map by council area (added 2026-12-02)

- Shapes: ONS "Local Authority Districts (May 2026) Boundaries UK BUC", downloaded 2026-12-02 with the owner's yes by `scripts/fetch-boundaries.mjs` (0.47 MB, 361 areas: Scotland 32, England 296, Wales 22, Northern Ireland 11). Saved to `data/boundaries` (local server) and `desktop/data/boundaries` (installer), both git-ignored.
- Licence checked 2026-12-02 at https://www.ons.gov.uk/methodology/geography/licences: Open Government Licence v3.0. The ONS and Ordnance Survey credit lines are shown under the map.
- Code: `src/area/boundaries.js`, route `/api/area/map`, map section on the area page, tests in `tests/boundaries.test.js`. Server setting `PM_BOUNDARIES` (default `./data/boundaries/boundaries.json`).
- 360 of 361 areas have prices; the Isles of Scilly has none (the price index counts it with Cornwall) and the page says so.
- Checked in the browser: Scotland (32 areas) and England (296 areas) draw, no errors. Checked the packaged copy's own files on a throwaway database: the map loads, City of Edinburgh +3.71%.

## Windows installer (added 2026-11-25)

- `desktop/`: Electron 35.7.5 (its Node is 22.16, so the built-in SQLite works) and electron-builder 25.1.8, installed with the owner's yes on 2026-11-25. No Google package.
- Built: `desktop/release/Propertymaster Setup 0.1.0.exe`, about 86 MB, not code-signed (Windows will show an "unknown publisher" warning until it is signed).
- The app starts the Propertymaster server inside itself on 127.0.0.1 and a free port, serves the built website from it, and keeps data in `%APPDATA%\Propertymaster`. Window is sandboxed, has no menu, refuses camera, microphone and location requests, and opens outside links in the computer's default browser. No telemetry, crash reporting or auto-update.
- Checked 2026-11-25: the built program started, its server answered, the home page and script loaded, and a sign-up was stored.
- **Build snag on this PC:** the firewall or antivirus blocks electron-builder's own downloader (`app-builder.exe`) from going online, so it cannot fetch NSIS. Fix used: download `nsis-3.0.4.1.7z` and `nsis-resources-3.4.1.7z` from the electron-builder-binaries releases with Node, check each against the sha512 electron-builder expects, and unpack both into `%LOCALAPPDATA%\electron-builder\Cache\nsis\` (folders `nsis-3.0.4.1` and `nsis-resources-3.4.1`). `electronDist` in `desktop/package.json` stops it downloading Electron a second time.
- Left behind by the test run: one example account (`example.desktop@example.com`) in `%APPDATA%\Propertymaster\propertymaster.db` on the owner's PC. The safety check stopped the session deleting it. Delete that file before first real use to start empty.

## Crime map by council area (added 2026-12-03)

- Downloaded 2026-12-02 with the owner's yes: Scottish Government "Recorded Crime in Scotland 2025-26" tables (0.77 MB, published 2026-06-23) and ONS "Crime in England and Wales, year ending March 2024, Community Safety Partnership tables" (0.61 MB, published 2024-07-24, the latest edition). Both Open Government Licence v3.0.
- `src/area/xlsx.js` reads the spreadsheets (no library). `src/area/crime-data.js` turns them into crimes per 1,000 residents by council; `scripts/build-crime.mjs` writes `data/crime/crime.json` and `desktop/data/crime/crime.json` (git-ignored, 44 KB). Route `/api/area/crime-map`, section on the area page, tests in `tests/crime.test.js`. Server setting `PM_CRIME`.
- Scotland: all 32 councils, Table 4 per 10,000 shown per 1,000. Checked: City of Edinburgh 74.4.
- England and Wales: 314 councils. Combined partnership areas give each council the shared figure, with a note. Barnsley and Sheffield were published under earlier codes. Cumberland, Westmorland and Furness and North Northamptonshire are worked out from the councils they replaced, weighted by population. East Suffolk is published as two areas and combined the same way. No figure: West Northamptonshire (two of its old councils are not in the table), City of London (not published), Babergh and Mid Suffolk (published inside "Western Suffolk", which is shown for West Suffolk with a note).
- Northern Ireland: the open data file stops in 2022, so no crime map; the page says so.
- Checked in the browser and on the packaged files: the map draws, the figures match the source.

## Flood section (added 2026-12-03)

- The area page links to each nation's official checker (addresses checked 2026-12-02: SEPA Flood Maps, GOV.UK check your long term flood risk, Natural Resources Wales flood maps, Flood Maps NI) and records the result the member reads there, with the body's own wording and the "low is not no risk" note.
- No open download of flood data was found for Scotland, Wales or Northern Ireland. The Environment Agency's postcode file (England, listed under the Open Government Licence but carrying Royal Mail and Ordnance Survey notices) is a later step: its site did not answer from this PC on 2026-12-02, and its use inside a paid product needs confirming before launch.

## Stubs

- The installer is not code-signed.
- Email: messages go to an `outbox` table. Nothing is sent.
- Payments: no provider connected. Stripe is the recorded choice (D-012).
- Area data: house prices to September 2026, council area shapes (May 2026) and crime rates (Scotland 2025-26, England and Wales year ending March 2024) are loaded and shipped with the installer. Northern Ireland crime and all flood data are not loaded (see above).
- Modules 6 to 12 (deal rooms, community, AI chat, roleplay, marketing templates beyond the course, lettings, admin screens) are not started, apart from the admin API routes.

## Gated (off, labelled, each opens only with a recorded sign-off)

Plan export, title splitting, virtual staging, paid subscriptions, referral emails, lettings, joint ventures, finder fees, member payments, insurance, conveyancing, sourcing for others, licensed property data, owner outreach (six channels), paid advertising. A flag cannot be switched on without a sign-off recorded against its compliance row.

## Exact commands

Node 22.13 or later (this PC has 24.22.2). Nothing to install.

```bash
cd "C:/Users/User/Desktop/Property AI Brain/Files/Projects/Property Master/PropertyMaster"
```

```bash
node --test
```

```bash
node src/server/start.js
```

The server listens on http://127.0.0.1:8787 only. To create the owner account on first start, set `PM_OWNER_EMAIL` and `PM_OWNER_PASSWORD` in the environment first.

Build: no build step yet. The website and Windows installer builds start with the UI.

## Owner decisions waiting

The brief allows three questions in QUESTIONS.md and all three are used, so these are listed here instead.

1. **Push**: each new set of commits needs the owner's yes. Session two's nine commits were pushed on 2026-11-25 (owner signed in through GitHub Desktop).
2. **Code signing** for the Windows installer: a code-signing certificate is a paid purchase, so it waits for the owner.
3. **Prices**: the price for each tier in `src/config/plans.js`. Until set, no plan can be bought.

Clean-up for the owner: two old copies on E: (`E:\Property Master Build` and `E:\PropertyMaster`) are out of date and safe to delete by hand. This PC's safety check stopped the build session deleting them.

## Next three tasks

1. Find a current Northern Ireland crime file by council (PSNI or NISRA), and retry the Environment Agency flood postcode file with its licence confirmed for a paid product.
2. A monthly refresh of the house price file when HM Land Registry publishes a new one (owner's yes for each download).
3. Check the open items marked "to check" in `src/data/law-by-nation.js` (Scotland short-term lets and rent control areas, Wales rent increases and HMO threshold, England database date, NI registration penalty), then start module 6, deal exchange rooms.
