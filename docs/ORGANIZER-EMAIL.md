# Add the event's organizer login

**Use `queenofquiapo@gmail.com` as the login ID and a separate Queen of Quiapo site password.** Do not use the Gmail password or put a password in chat.

## One-time setup in the organizer desk

1. Keep the existing `REVIEWER_EMAIL` and its current sign-in method. The technical administrator applies migration `20261201091000_qoq_organizer_alias_setup.sql`, publishes the corresponding Worker and sets `QOQ_ORGANIZER_EMAIL` to `queenofquiapo@gmail.com`.
2. Sign in at [the organizer desk](https://org.queenofquiapo.com/) with the original organizer account. Its current verified hosting sign-in or existing site password both work.
3. Under **Overview → Your sign-in → Event account sign-in**, check the displayed email, choose the event site's password and confirm it. **Set event account password** creates the new credential only once. There is no option to replace an existing password from this section.
4. Keep the original desk open and use a private browser window to verify the event email and its site password at [organizer sign-in](https://org.queenofquiapo.com/access/). Continue using the existing organizer account as before.

The event email cannot authorize itself through hosting-provider sign-in unless it is already the legacy verified reviewer. The setup panel only appears to the original organizer when a distinct event email is configured. If one address is both accounts, use the existing **Your sign-in** controls. After setup each password account can use that same, separate **Your sign-in** control to change its own password.

## Technical administration

- The organizer desk continues to depend on the existing Sites verified identity integration or an existing password session. Preserve the hosting-owned identity boundary on the custom domain and only use the hosting fallback where that boundary applies.
- To withdraw the additional organizer access, remove only `QOQ_ORGANIZER_EMAIL` and apply the environment change. The legacy reviewer is unaffected. The event account no longer has organizer privileges, including through existing cookies.
- If the desk setup is unavailable, the technical administrator can run `node scripts/organizer-password.mjs queenofquiapo@gmail.com` in a private terminal. Only the salted hash is printed. Replace the script's generated `on conflict (email,role) do update ...` clause with `on conflict (email,role) do nothing;` for first-time provisioning. Run the statement directly in the authenticated production SQL editor. Keep passwords and the statement out of source control, tickets, screenshots, and chat.
