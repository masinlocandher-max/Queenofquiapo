# Queen of Quiapo 2027 application-phase design

This release selectively adapts the visual work from PR #3. It does not change the production application window, public voting flag, payment settings, organizer credentials or email activation.

- The active public pages share a single navigation, footer and design system. Home keeps the existing Queen of Quiapo artwork and shows the application action without waiting for the availability API.
- Both supplied photo examples appear directly on Apply and again in Requirements and Terms. The full-body photo is not cropped. The sample people are not identified as candidates.
- Applicants review the requirements and terms before the form. The identity fields and optional passport-status question are unchanged.
- A reference-only receipt points applicants to status lookup. The private withdrawal key is available separately in a collapsed receipt panel. It is not printed, downloaded or emailed. Status lookup and self-service withdrawal work from another device with the required details.
- The About, Candidates, Voting and Results pages are still hidden for this application-only release. The vote-amount dialog and checkout implementation are retained for a later rollout. The draft Contact page and extra portrait hero were not brought into the release.
- Resend's transport does not follow redirects. The production sender setup and live email test are tracked separately. See `docs/APPLICATION-EMAIL.md`.

There are no database schema changes in this update. Before publishing, build and test in a disposable database and verify the public page and requirements popup in a browser. Test private organizer sign-in and production email independently of the visual release.
