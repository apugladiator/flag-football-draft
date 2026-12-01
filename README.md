# Flag Football Draft Manager

A division-independent web application foundation for the league's four youth flag-football divisions.

## Current milestone

The current build includes Firebase Email/Password sign-in, administrator detection using the `admins/{uid}` record, and live Firestore synchronization for each division at `divisions/{divisionId}/state/current`. Authenticated users can read shared division state; only active administrator records can write under the current starter rules. Authenticated player data is not cached in browser local storage.

This build still does not include coach/team registration, PIN access, or the draft engine.

The application foundation provides:
- Four separate division workspaces.
- CSV import using the agreed player spreadsheet headings.
- Player list, search, sort, filters, and player detail view.
- Player photo contact-sheet placeholders.
- Team score and roster views (ready for the draft engine).
- Browser-local demo data, isolated by division.

**This is not yet the live multi-coach draft.** Coach/team registration, team PINs, draft picks, cumulative catch-up logic, sibling/coach-child assignments, undo, audit history, and Google Drive photo access remain future implementation steps. Do not import real children's information until Firebase access rules and the photo access method are configured.

## Deploy with GitHub Pages

1. Open this repository's **Settings → Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select branch `main` and folder `/ (root)`, then save.
4. The site will be available at https://apugladiator.github.io/flag-football-draft/ after deployment finishes.

## Firebase plan

Target Firebase's free Spark plan for Firestore real-time draft state. We will verify current plan requirements when configuring the Firebase project. Avoid Firebase Storage for the first pass because new Storage buckets may require a billing plan; use a controlled Google Drive integration or another private photo delivery method instead.

## CSV headings

The importer recognizes these headings (case-insensitive):
1. Bib Number
2. First Name
3. Last Name
4. Day/Time CANNOT practice
5. Another Player that must be placed on same team
6. Pre-draft round ranking
7. rank
8. Assessment score out of 100
9. Speed score out of 100
10. Age
11. Height
12. Number of football season played
13. Notes

Blank rank, assessment score, and pre-draft round are permitted for players who missed assessment day.

## Privacy

The repository contains only application code and fictional sample data. Never commit real player spreadsheets, photographs, PINs, passwords, or Firebase service-account credentials.
