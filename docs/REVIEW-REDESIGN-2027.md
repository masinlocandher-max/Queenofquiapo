# Redesign and launch-readiness review: Queen of Quiapo 2027

Review branch only. Nothing here has been deployed, merged, or applied to production Supabase. Voting and payments stay off.

## Route inventory (application-only mode, `QOQ_PUBLIC_VOTING_ENABLED` unset)

| Route | State | What changed |
|---|---|---|
| `/` | Changed | New hero with the single ML Tucay portrait (resized only, never cropped or edited) and the caption "ML Tucay · Reigning Queen of Quiapo". Portrait beside the copy from 700px up, above it on phones. Compact Jan 4 / Jan 6 strip. "Start an application" appears only when intake is open; otherwise "View application requirements". Share tags kept. |
| `/about/` | Changed, restored | The Quiapo story with its verified sources, kept word for word. Past-queens gallery renders only for entries with confirmed names and permissions. None are confirmed yet, so it is empty. |
| `/schedule/` | Changed | Event cards plus the Screening Guide (`#guide`). Unannounced details stay "To be announced". |
| `/apply/` | Changed | Requirements and Terms dialog before the form, with an unchecked agreement box. Framing diagrams labelled "Photo guide · not a candidate" replace the sample photos. The receipt shows the reference only, with no withdrawal key. |
| `/apply/status/` | Changed | Lookup by reference and email; works from a new tab or device. Withdrawals go by email to queenofquiapo@gmail.com. |
| `/contact/` | New | queenofquiapo@gmail.com, plus what to include. |
| `/privacy/`, `/terms/` | Reviewed, restyled | Shared layout. The privacy text no longer mentions a withdrawal key. |
| `/organizer/`, `/judge/` | Reviewed, restyled | Brand colours only; access rules unchanged. |
| `/vote/`, `/voting-rules/`, `/candidates/`, `/results/` | Hidden | 302 to `/apply/`, including old links with query strings or `#checkout`. Removed from all navigation. |
| Vote host `/`, `/vote/` | Hidden | 302 to `/apply/`. |
| `order.create`, `order.status`, `public.catalog`, `public.results`, `public.peoplesChoice` | Hidden | 404 on every host, so no checkout can start. |

## Production checks (not done from this environment)

These need someone with access to Sites and to production Supabase:

1. **Deployment.**
   - Confirm which Sites version is live and which commit and artifact it serves.
   - Neither v17 nor `release-verification` can be assumed to be production.
2. **Migrations.**
   - Run `select version, name from supabase_migrations.schema_migrations order by version` on production. This is a read-only query.
   - List every file in `supabase/migrations/` that is not yet applied, in filename order.
   - Flag any whose version matches an applied migration but whose name differs. `20261114183420_20261114100000_…` is an example of this double-timestamp naming.
3. **Backup.** Take a backup and prove it restores, into a scratch project, before any migration.
4. **Rollback.**
   - Run `QOQ_ROLLBACK_WORKER=<the real production bundle> node --test tests/release-compatibility.mjs` against a staging database.
   - Against a reconstruction of the earlier Worker (not confirmed to be the production artifact), password sign-in returns 404 after rollback and new sessions are rejected. Only the ChatGPT-authenticated organizer path still works.
   - Confirm that queenofquiapo@gmail.com can use that path before relying on rollback.

## Email setup (Resend)

See `docs/APPLICATION-EMAIL.md` and `docs/ORGANIZER-EMAIL.md`. In short:

1. Verify `mail.queenofquiapo.com` in Resend: add the SPF, DKIM and MX records it gives to DNS.
2. Store the API key as the secret `QOQ_RESEND_API_KEY`. Never commit it.
3. Set `QOQ_APPLICATION_EMAIL_ENABLED=yes` in staging first.
4. Send to a test inbox, then to production.

The sender is `applications@mail.queenofquiapo.com`, with Reply-To queenofquiapo@gmail.com.
