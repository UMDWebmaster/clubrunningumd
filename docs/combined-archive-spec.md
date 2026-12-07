# Combined Archive page specification

Status: draft. This specification covers combining Photos and Email Archive only. Implementation and live-system changes are outside the current task.

## Purpose and scope

Replace the two existing Photos and Email Archive pages with one Archive page containing both views. This reduces the public content page count by one, leaving room for a future standalone Alumni page with a net page-count change of zero.

The Alumni page is separate future work. About, Join Us, officers, signup, Google Doc integration, and other site content are outside this specification. Their routes and content remain unchanged.

## Verified current state

- `src/App.js` registers `/photos` and `/emails` as separate pages.
- `src/pages/Photos.js` reads Firebase Realtime Database `archives/photos`, sorts records newest first, and displays dates, race names, and album links. Records can contain multiple album links.
- `src/internalTools/photoUpload.js` adds records to that same database location. Preserve this mechanism and record schema.
- `src/pages/EmailArchive.js` fetches newsletter metadata from its existing Google Apps Script endpoint. Selecting Read opens a Google Drive PDF preview iframe; Close dismisses the preview.
- `src/components/Header.js` separately defines desktop/mobile navigation. Both currently link to Photos and Newsletters; existing links use `/Photos` and `/Emails` casing.

## Routes and navigation

| Destination | Behavior |
| --- | --- |
| `/archive` | Combined Archive page; Photos selected by default |
| `/archive#photos` | Photos view |
| `/archive#newsletters` | Newsletters view |
| `/photos` | Redirect to `/archive#photos` |
| `/emails` | Redirect to `/archive#newsletters` |

Use replacement navigation for legacy redirects and retain support for the casing used by existing navigation. Unknown Archive hashes select Photos safely. View changes must participate in browser history so Back/Forward restores the previous view.

Replace the separate Photos and Newsletters items with one Archive item in both desktop and mobile Team navigation. Keep all other navigation destinations unchanged. Update controlled internal links to the canonical Archive URLs; old external bookmarks remain supported through redirects.

Page count for this change: two content pages become one. Legacy redirect URLs are aliases, not additional content pages. No Alumni route or placeholder page is introduced here.

## Page experience

- One shared page heading, Archive, and a short introduction describing photo albums and past newsletters.
- Two clearly labeled view links: Photos and Newsletters. Use URL hashes as the source of truth for the selected view.
- Reuse the existing album table and newsletter list/reader as content components without nested page shells, duplicate page titles, or separate full-page banners.
- Retain the site's existing typography, colors, spacing, and table styles. Do not add unrelated redesign work.
- Photos retains dates, race names, newest-first sorting, and all album links, opening albums as before.
- Newsletters retains displayed subjects/dates, Read/Close behavior, and the existing PDF preview iframe. Removing that iframe is outside scope.
- Preserve the selected newsletter while switching views during the same visit. The preview is visible only in Newsletters; do not encode the selected newsletter in the URL or promise persistence after reload.

## Data and state

- Preserve the Firebase and Google Apps Script data sources, schemas, and read behavior. Do not migrate data, edit archive records, or modify the photo upload tool.
- Fetch a source on first opening its view and retain successful data while switching views. Avoid unnecessary repeat requests on view changes.
- Give each source independent loading, empty, and error states, with a Retry action on failure. A failed source must not block the other view.
- Treat non-success HTTP responses and malformed newsletter payloads as errors rather than empty results. Treat an absent photo snapshot or an empty valid newsletter list as an empty archive.
- Handle asynchronous completion safely if the visitor leaves the page. Do not let a stale response overwrite a newer retry result.
- Keep external-service failure handling local to this page; no new backend or scheduled job is required.

## Accessibility and responsive behavior

- Prefer ordinary links with an accessible current-view indication. If ARIA tabs are used instead, implement their complete keyboard behavior.
- Support keyboard activation, visible focus, labeled Read/Close/Retry controls, and a titled newsletter iframe.
- Ensure only the selected view's controls/content are available to keyboard and screen-reader users.
- Tables may scroll within their container on narrow screens; the full page must not overflow horizontally. The PDF preview must fit its container.

## Implementation boundaries

Expected changes: `src/App.js`, `src/components/Header.js`, a combined Archive page, reusable photo/newsletter content components extracted from the existing pages, and narrowly necessary styling/documentation.

Remove obsolete standalone page shells after migration, while retaining legacy route redirects. Do not perform unrelated routing cleanup, alter other pages, or change live Firebase/Firestore content. No new dependencies are expected; justify one if implementation reveals a need.

## Acceptance criteria

1. `/archive` and unknown hashes show Photos; explicit Photos/Newsletters hashes select their respective views on direct load, reload, and client navigation.
2. Switching views updates the URL; browser Back/Forward restores the correct view.
3. `/photos`, `/emails`, `/Photos`, and `/Emails` redirect to the corresponding Archive view using replacement navigation.
4. Both navigation menus show one Archive link in place of Photos and Newsletters; other menu links remain unchanged.
5. All photo records, dates, names, ordering, and multiple album links remain available. The existing photo upload mechanism still targets the same database path/schema.
6. Newsletter subjects, date formatting, Read/Close, and PDF previews continue to work. Selected-reader state survives view switching during the visit; a hidden view exposes no interactive preview controls.
7. Verify independent loading, empty, error, and retry behavior for both sources, including HTTP/payload errors for newsletters. One source's failure does not block the other.
8. Switching back to a successfully loaded view does not refetch its data. Leaving the page or retrying cannot cause stale updates.
9. Verify keyboard navigation, view labels, mobile layout, and contained table/preview widths.
10. Run the production build and focused checks for redirects, URL/history selection, and independent source failures. Verify direct-route refresh support in the eventual deployment preview before rollout.
11. Two existing content pages become one; no Alumni/About/Join Us changes or Google Doc infrastructure are included.

## Rollout

Implement and review the combined page, verify the acceptance criteria, then deploy through the existing site process. No credentials, hosting changes, database writes, or new external service setup are required by the design. Confirm the actual hosting preview/direct-route behavior before declaring rollout complete.

## Review record

The earlier broader draft received independent scope/UX and technical reviews. Applicable findings retained here include legacy-route compatibility, consistent desktop/mobile navigation, and explicit page-count accounting.

This document supersedes that draft and removes About, Alumni implementation, and Google Doc syncing from scope. The standalone Alumni page is future work, enabled by the one-page reduction from this consolidation. This narrowed version has not yet received a new independent review.
