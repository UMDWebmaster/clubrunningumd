# Webmaster transition guide
Spencer Anthony1
Reviewed December 10, 2026 against commit `92b9930` on `master`.

This guide covers the repository, routine updates, external services, release checks, and the access that must transfer to the next webmaster. It describes the checked-in implementation; production account settings and service availability were not verified. Start here, then use the [repository README](../README.md) and folder guides for implementation details.

## 1. Complete the ownership handoff

The site depends on accounts and content outside Git. Before the outgoing webmaster leaves, fill in the missing details below and verify the incoming webmaster can use their own access. Transfer credentials and recovery information privately, never through this document or Git.

| Resource | What the next webmaster needs | Repository evidence / missing details |
| --- | --- | --- |
| GitHub | Repository access, release permissions, and an explanation of branch/review conventions | Origin is `https://github.com/UMDWebmaster/clubrunningumd.git`; checked-out branch is `master`. Confirm which branch actually deploys. |
| Website hosting | Provider, project/dashboard, build settings, environment variables, deployment logs, preview and rollback procedure | No checked-in deployment workflow or hosting configuration identifies the provider. A push must not be assumed to deploy automatically. |
| Domain and DNS | Registrar/DNS account, renewal owner/date, payment owner, redirects, HTTPS management | Pages refer to `umdclubrunning.com`; Open Graph metadata uses `umdclubrunning.org`. Confirm ownership and the canonical domain. |
| Firebase / Google Cloud | Project access, billing/quota owner, web-app configuration, Auth administration, rules and indexes | Realtime Database URL identifies `umd-club-running-ac2aa-default-rtdb`. Confirm the actual project ID using the web-app configuration. Rules, indexes, and backups are not versioned here. |
| Club Google account | Access/recovery arrangements for `umdclubrunning@gmail.com`, Calendar, Drive, Forms and Sheets | This address is used throughout the site and as the public calendar ID. Establish ownership of each linked resource separately. |
| Newsletter archive | Drive folder, Apps Script project/deployment, script owner, permissions, and the procedure for adding PDFs | Only the deployed Apps Script endpoint is in the repo; script source and folder ID are absent. |
| Other linked services | Relevant owners for GroupMe, Strava, social accounts, route submission form and fundraising site | Fundraising points to a separate Lovable site; its implementation is outside this repo. |
| Backups | Location, date, coverage, and restore instructions for code and external data | README records a July 30, 2026 backup fork at `https://github.com/holland-cw3/clubrunningumd-backup` and names `@holland-cw3` as a backup contact. Confirm it is accessible and current enough. |

Record before completing the handoff:

- [ ] Incoming webmaster and outgoing contact: **to fill in**.
- [ ] Hosting dashboard, production URL, deploy branch, build command and output folder: **to fill in**.
- [ ] DNS/registrar, renewal date and responsible officer: **to fill in**.
- [ ] Firebase project, access owner, rules/index backup and data backup location: **to fill in**.
- [ ] Newsletter Drive folder, Apps Script project and publishing procedure: **to fill in**.
- [ ] One supervised routine update, deployment and rollback walkthrough completed.

## 2. Understand what changes where

This is a React 18 single-page app built with Create React App (`react-scripts` 5.0.1). Most code is JavaScript, with some TypeScript. React Router defines the URLs. Styling combines Tailwind 3, global CSS, Material UI, and other component libraries.

`src/index.js` mounts `App.js`, which wraps the pages with the header/footer. Pages consume local data or call external services directly from the browser. `server.js` is an optional race-file editing API; the current pages do not call it.

| Content | Source of truth | When an edit appears |
| --- | --- | --- |
| Officers, records, routes, page text, images, training-plan links | `src/` files | After rebuilding and deploying |
| Race schedule and GPX downloads | `public/races-data.json`, `public/routes/` | After deploying the changed files; CRA copies them into `build/` |
| Home hero text and related content | Firestore `siteContent/home`, with code defaults | On the next Firebase snapshot; code defaults require deployment |
| Photo album entries | Firebase Realtime Database `archives/photos` | After saving and reloading the Photos page |
| Calendar events | Google Calendar | After the visitor reloads the calendar/event view |
| Newsletter list/PDFs | External Apps Script + Google Drive | According to the external publishing process, then page reload |

**Local development connects to the Firebase configuration you provide. There is no emulator or separate development backend configured in this repo. A localhost save can change production data. Git rollback does not undo those changes.**

## 3. Run the project locally

```bash
git clone https://github.com/UMDWebmaster/clubrunningumd.git
cd clubrunningumd
npm ci
```

The repository includes both `package-lock.json` and `yarn.lock`. This guide uses npm and its lockfile. Avoid switching package managers during routine content updates. There is no pinned Node version; this review used Node `22.9.0` and npm `11.6.0`, but did not establish a successful clean installation/build on those versions. Obtain the known-working versions from the outgoing webmaster or hosting dashboard.

Create `.env.local` at the repository root using the Firebase web-app values transferred privately:

```dotenv
REACT_APP_FIREBASE_API_KEY=
REACT_APP_FIREBASE_AUTH_DOMAIN=
REACT_APP_FIREBASE_PROJECT_ID=
REACT_APP_FIREBASE_STORAGE_BUCKET=
REACT_APP_FIREBASE_MESSAGING_SENDER_ID=
REACT_APP_FIREBASE_APP_ID=
REACT_APP_FIREBASE_MEASUREMENT_ID=
```

`.env` and `.env.local` are ignored by Git. CRA embeds `REACT_APP_*` values in the browser bundle; do not place service-account keys or passwords there. `src/firebaseConfig.js` hard-codes the Realtime Database URL. The Calendar API key is embedded in `src/pages/Home.js`. Restart the dev server after changing environment values; hosted builds need their own environment configuration and a rebuild.

Firebase initializes when the app imports its configuration. Missing or invalid values can prevent startup; do not rely on all static pages working without them.

```bash
npm start
```

Open `http://localhost:3000`. The private tools require the hostname **exactly `localhost`**; `127.0.0.1` and LAN addresses do not pass the check.

| Command | Purpose |
| --- | --- |
| `npm start` | React development server, normally port 3000 |
| `npm run build` | Production output in ignored `build/` |
| `npm test` | CRA/Jest runner; no test files are currently checked in |
| `npm run start-server` | Optional Express races API on port 3001 |
| `npm run dev` | React and the optional API together |

The optional API exposes `GET/POST /api/races` and `GET /api/races-updates`. POST overwrites `public/races-data.json`. It has no authentication, allows cross-origin requests, and does not explicitly bind to loopback. Keep it off public hosting and untrusted networks; it is unnecessary for normal site editing.

## 4. Find the right code

| Location | Responsibility |
| --- | --- |
| [`src/App.js`](../src/App.js) | All route registrations and localhost tool gates |
| [`src/pages/`](../src/pages/README.md) | Individual pages and inline content |
| [`src/components/`](../src/components/README.md) | Header/footer, home mosaic, calendar events and route cards |
| [`src/data/`](../src/data/README.md) | Officers, race fallback, records and route metadata |
| [`src/cms/`](../src/cms/README.md) | Home Firestore listener and defaults |
| [`src/hooks/`](../src/hooks/README.md) | Email/password authentication and GPX-to-SVG previews |
| [`src/internalTools/`](../src/internalTools/README.md) | Photo entry and records table editor |
| [`src/Pictures/`](../src/Pictures/README.md) | Imported image assets |
| [`src/CSS/`](../src/CSS/README.md), `src/App.css` | Page-specific and global styling |
| [`public/`](../public/README.md) | HTML shell, favicon, race JSON and GPX files |
| `package.json`, lockfiles, `tsconfig.json`, `tailwind.config.js` | Dependencies, commands, compilation and theme |

Public routes currently include:

| URLs | Purpose |
| --- | --- |
| `/`, `/home` | Home |
| `/joinus`, `/signup`, `/about` | New-member guide, email-list form, officers |
| `/calendar`, `/races`, `/workouts`, `/routes` | Calendar, race schedule, training library, running routes |
| `/records`, `/home-meet-records` | Club records and Terrapin Invite records |
| `/home-meet`, `/old-bay-invite` | Hosted meet information |
| `/photos`, `/emails` | Photo and newsletter archives |

`/private` and `/private/recordManager` render tools only on localhost; elsewhere they render Home. These are browser checks, not backend authorization. Unknown paths can also render Home because of the router's wildcard definitions.

## 5. Make routine updates

### Officers and member information

1. Collect approved bios and compressed headshots.
2. Update `src/data/officers.js`, preserving the exported `officers` array and `{ position, name, image, description }` shape. Array order controls display order.
3. Also update the officer list and named Sprint Chair in `src/pages/NewMemberInfo.js`; they are separate hard-coded text.
4. Review Join Us practice times, dates, fees, GroupMe links, signup links and the cost-chart image. The page is static JSX despite its `gdoc-*` class names; it does not sync from Google Docs.
5. Check `/about` and `/joinus` on desktop and mobile, then build and deploy.

### Race schedule and hosted meets

- Update `public/races-data.json`: `{ "scheduleTitle": "…", "races": [...] }`. Each race has `date`, `name`, `location`, `type`.
- Copy the race array into `src/data/races.js` for fallback. Also update the fallback title in `src/pages/Races.js`; it currently says Fall 2026.
- `src/cms/racesDefaults.js` is unused and is not the live schedule.
- Terrapin Invite details are in `src/pages/HomeMeet.js`: dates appear in multiple places; also review track/field schedules, registration, awards, poster and archived results.
- Old Bay details are in `src/pages/XCHomeMeet.js`: review overview cards, date, registration/deadline, fees, schedule and external links. Confirm new details with the meet organizers.

### Club and meet records

Edit `src/data/records.json` directly or open `http://localhost:3000/private/recordManager`.

The tool's row Save changes only browser state. Use **Download JSON**, replace `src/data/records.json` with the downloaded file, inspect the diff, build and deploy. Reloading before downloading loses edits. The tool uses text inputs and can export numeric fields as strings; restore numbers before committing.

Club records have `season`, `event`, `gender`, `true_distance`, `time`, `seconds`, `athlete`, `date`, `meet`. Preserve season labels (`Indoor`, `Outdoor`, `Cross Country`, `Special`) and genders (`M`, `F`). `true_distance` is meters; `seconds` must match the displayed time and stay numeric. For field-event rows, follow the existing representation rather than forcing a running-time conversion.

Terrapin Invite records are a separate file, `src/data/terp-invite-records.json`, using `event`, `gender`, `true_distance`, `time`, `seconds`, `athlete`, `team`, `year`.

On `/records`, select **both season and gender** to display the table. Home previews the first ten matching records: Cross Country in September–December, Outdoor/Track in January–August. It does not calculate the newest or fastest ten and does not preview Indoor records.

### Running routes

1. Add metadata to `src/data/routes.json`, following an existing row: unique `slug`, `name`, `distance` in miles, map `link`, `rating` out of four, `surface`, boolean `lit`, `elevationGain` in feet, and `gpx` filename.
2. Place the matching file in `public/routes/`. Track points (`trkpt`) and route points (`rtept`) work.
3. Check the preview, map link and download on `/routes`. Home selects the four highest-rated routes, with shorter distance breaking ties.

GPX previews are generated locally as SVG outlines, without a map API. A missing/malformed GPX leaves a blank preview. The submission form only collects suggestions; accepted routes still require repository edits.

### Workout plans

Edit the `seasons` array near the top of `src/pages/Workouts.js`. The first entry is featured; older entries become the archive. Preserve `year`, `xc`, `sprints`, and `midDistance`; each link uses `{ label, href }`. Empty group arrays display a pending state. Verify that the linked Sheet/file is viewable while signed out. Editing an existing Sheet's contents does not require deployment; changing its URL does.

### Photo albums

Open `http://localhost:3000/private`, enter a parseable date, race name and album URL, then click **SAVE DATA** once. It appends a Realtime Database entry immediately, not a Git change. Confirm the success message and reload `/photos`.

The stored shape is `{ date, raceName, links: [url] }` under a generated key at `archives/photos`. The tool adds one link per new entry; the public page supports multiple links. Use the Firebase console to correct/delete an entry or add more links, preserving the `links` array. This tool stores album links; it does not upload image files. There is no login form in the tool; a denied write requires checking Firebase permissions/auth state, not making database rules public.

### Home text, calendar and newsletters

- **Home:** edit Firestore `siteContent/home` for live content. See `src/cms/contentDefaults.js` for `heroTitle`, HTML subtitle, CTAs, pills and section titles. The Firestore document overrides code defaults; editing defaults alone will not replace an existing override. Keep defaults useful for outages. No in-app CMS editor currently calls `saveContentDoc`.
- **Practice changes:** review both the Home content/defaults and Join Us, plus Calendar. They are independent sources.
- **Calendar:** edit the club's Google Calendar. `/calendar` embeds it; Home uses the Calendar API. Home currently shows four events despite receiving `maxResults={6}` because `GoogleCalendarEvents.js` uses `.slice(0,4)`. Practice-event filtering is commented out.
- **Newsletters:** obtain the outgoing webmaster's Drive/Apps Script procedure. `EmailArchive.js` expects a JSON array with `date`, `name` and `driveId`, then previews `https://drive.google.com/file/d/<driveId>/preview`. Confirm PDF sharing works while signed out. The script source and its publishing automation are outside this repository.

## 6. Change layout or add a page

Create the page in `src/pages/`, register it in `src/App.js`, then update **both** desktop and mobile link lists in `src/components/Header.js`. The menu changes at 1120px. Preserve older URLs when replacing pages.

Use `src/App.css` for shared layout and `src/CSS/` for page rules. Imported CSS is global; generic selectors such as `table`, `label` or `.container` can affect other pages. Prefer page-prefixed classes. Tailwind scans `.html` and `.js` under `src`, not `.ts`/`.tsx`. `src/App.css` supplies the imported Tailwind styles; `src/index.css` is not currently imported by `index.js`.

Compress new photos before importing them and preserve filename casing. Prefer JPEG/PNG for browser images; the existing HEIC is not a suitable web asset. `src/Pictures/` totals about 191 MB in this checkout, including unused photos. Imported assets are emitted into the build; the eager Home mosaic references several large images. Do not delete images solely because they look old—check imports first.

`public/index.html` owns page title, metadata, favicon and Google Fonts. Preserve its Google verification tag until ownership is understood. Header fonts additionally load from `static.umterps.com` via `src/CSS/umd-fonts.css`.

## 7. Verify, deploy and recover

There is no checked-in deployment procedure. Obtain the real host settings before the first release; the generic steps below must be completed through that provider.

1. Make a focused change on a branch. Review `git diff`, including JSON and image changes.
2. Run locally with valid configuration and check the affected feature.
3. Run `npm run build`. A build does not verify Firebase permissions or external content.
4. Review the hosting preview if available, then commit/push through the team's branch/review process. Publish through the confirmed hosting workflow. CRA's output directory is `build/`.
5. Check the deployment logs and confirm the expected commit went live.
6. Open the public site while signed out, on mobile and desktop. Refresh deep links such as `/records` and `/routes` directly. The host must serve `index.html` for client routes while still serving JSON, GPX and assets normally.

Before declaring a release complete:

- [ ] Desktop dropdowns, mobile menu and keyboard navigation work.
- [ ] Home text, events, images and top-route outlines render.
- [ ] Schedule title/rows are current; records appear after both filters are selected.
- [ ] Route previews, GPX downloads and external links work.
- [ ] Signup, calendar, photo albums and newsletter PDFs are usable while signed out.
- [ ] No unexpected browser-console or failed network requests were introduced.

For a code regression, use the host's previous successful deployment if supported, or revert the offending Git commit and redeploy. Reverting source does not restore Firestore, Realtime Database, Drive, Calendar or Forms. Before changing external content, preserve the affected records/files and their IDs in the team's backup location. Record an actual backup/restore procedure during account handoff; Git and the historical fork cover source only.

## 8. Troubleshoot common problems

| Symptom | First checks |
| --- | --- |
| Blank app / Firebase initialization error | All required `.env.local` or hosting variables; correct Firebase app/project; restart/rebuild after changes |
| Source edit does not appear publicly | Correct deployment branch/commit, build logs, published output, browser cache; pushing alone is not proof of deployment |
| Home ignores edited defaults | Existing `siteContent/home` overrides; inspect live fields and Firebase listener errors |
| Photo page stays on loading | Database URL, `archives/photos`, read permissions and console errors; empty data and failures do not have distinct UI states |
| Photo Save fails | Write rules and auth state; the localhost route gate grants no Firebase permission |
| Calendar embed works but Home events fail | API key restrictions/quota, public calendar access, Calendar API response; Home and the iframe use separate loading paths |
| Newsletters empty or PDF blocked | Apps Script response and deployment access, then Drive file sharing; fetch errors can appear as an empty table |
| Records table missing | Select both season and gender; verify exact stored labels |
| Route outline missing | Matching case-sensitive GPX filename, HTTP response, XML track/route points |
| Refreshing a nested URL fails | Hosting single-page-app fallback; verify actual files still bypass that fallback |
| Build reports `ENOSPC` | Free disk space through normal machine maintenance, then rerun; the review build failed this way |

## 9. Known gaps and pending work

These are findings to carry forward, not changes made during this documentation task.

1. **Ownership/deployment knowledge is incomplete.** Host, DNS, renewal/billing, deploy branch and external publishing details need the outgoing webmaster's confirmation.
2. **Firebase operations are not reproducible from Git.** Firestore/Storage rules and indexes for the blog are versioned (see [`blog.md`](blog.md)); Realtime Database rules and backup settings are absent. Review live rules; authenticated UI and hostname checks are not authorization policies.
3. **Content is duplicated.** Officer names and practice details appear in multiple places. Signup uses a different Forms shortlink in Join Us than on `/signup`; confirm whether both target the intended form. Join Us still says Fall 2026 training is not finalized, while Workouts already links a Fall 2026 plan. Hosted meet pages still show 2026 details.
4. **Performance needs attention.** Several imported images exceed 10 MB. Compressing the used images would reduce page downloads; unused assets also enlarge the repository.
5. **Router cleanup remains.** Duplicate `/routes`, overlapping `/records/:season` and `/records/:gender`, and multiple wildcard routes exist. Records does not read URL parameters. Footer text links to `/contact`, which has no dedicated page.
6. **Error handling is uneven.** Photo failures/empty results can remain in a loading state. Newsletter failures resemble an empty archive. Races does not check HTTP status or validate JSON shape before rendering it.
7. **Toolchain verification remains.** Both lockfiles exist, Node is unpinned, and there are no checked-in automated tests or CI workflows. The attempted build warned about stale Browserslist data and an undeclared Babel plugin dependency before failing for disk space. Resolve and verify toolchain changes separately from routine content edits.
8. **Archive consolidation is a draft only.** [`combined-archive-spec.md`](combined-archive-spec.md) proposes `/archive` with Photos/Newsletters views and legacy redirects. Current code still has separate pages. A standalone Alumni page is future work, not implemented here.
9. **Legacy files remain.** `dist/output.css`, `tmp_before.txt`, committed `.vs/` workspace files, `src/CSS/Admin.css`, and unused `BioCard`, `HeroMedia`, `TextEditor` components are not the active implementation. `BioCard.js` carries an old “DO NOT EDIT” comment. The HTML shell also references a nonexistent public `index.css` and loads jQuery without a current React use.
10. **Seasonal Home behavior is intentional code.** The April 1 YouTube embed and month-based records preview are in `Home.js`; they are not Firebase settings.

## 10. Maintenance rhythm and review evidence

At each board transition, refresh officers in both locations and verify account access. Before each semester, review schedule, practice info, training links, fees and signup destinations. Before each hosted meet, confirm every date/deadline/registration link with organizers; afterward archive results and update records. During the semester, process record corrections and album submissions, check external embeds, and monitor hosting/Firebase errors and renewal notices.

This review inspected the application pages, shared components, data layers, hooks, internal tools, styles/configuration, existing documentation, static-data schemas, GPX assets, image inventory and tracked repository structure. Dependency installations and generated/vendor/cache contents were not audited as application source.

Verified locally:

- 101 club records and 40 Terrapin Invite records parse as JSON; club-record sorting fields are numeric.
- 36 route entries reference existing GPX files. All 40 GPX files parse as XML and contain track/route points; four are not referenced by route metadata.
- No checked-in test files, CI workflows, Firebase rules/index definitions or hosting configuration were found.
- `npm run build` was attempted with existing dependencies and failed with `ENOSPC: no space left on device, write`. The ignored `build/` output may be incomplete; rerun successfully before using it for deployment.

Live accounts, production behavior, database permissions, external link availability, a clean dependency installation and a successful production build remain unverified.
