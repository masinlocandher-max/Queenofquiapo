# Queen of Quiapo applicant email

Applicant questions and replies go to `queenofquiapo@gmail.com`. Resend sends as `Queen of Quiapo <applications@mail.queenofquiapo.com>` from the verified `mail.queenofquiapo.com` subdomain. Verification uses the DNS records in the Resend dashboard. The website and Gmail inbox do not use that subdomain’s return-path records.

| Email | Trigger | What it does not do |
| --- | --- | --- |
| Application received | A new application commits successfully. | Invite the applicant to Screening Day or promise selection. |
| Initial screening acceptance | An organizer changes **Screening completed** to **Approved (screening passed)**. | Publish the candidate, expose review notes, or send an invitation before screening. |

Each message has a plain-text version and includes only the applicant's email address as the recipient and their application reference in the message. Leave open and click tracking off. Photos, legal name, date of birth, contact number, internal notes and withdrawal keys are never sent. There is no backfill. A withdrawn application’s pending notices are cancelled. Repeated attempts to send receipts to one address are bounded to prevent abuse.

## Enable live delivery

1. Apply the tested `qoq_application_email_outbox` migration and deploy its Worker. This alone does not send any mail, change application availability or affect voting.
2. In Resend, ensure `mail.queenofquiapo.com` is **Verified** and sending is enabled. Use a sending-only key scoped to that subdomain in the hosting secret `QOQ_RESEND_API_KEY`. Do not put the key in source, logs or the organizer browser.
3. Confirm that live email sending works with a mailbox approved for testing, then set `QOQ_APPLICATION_EMAIL_ENABLED=yes` and apply the environment change. Verify one new application receipt and one screening pass in a rehearsal. Never approve a real applicant for testing.
4. Check **Application emails** in a private application record. **Accepted by Resend** means the email service accepted the request, not proof the applicant has read or received it. A transient failure stays queued for a bounded backoff. **Check and retry queued emails** attempts eligible jobs without creating new ones. If an email needs attention, verify the address and Resend activity before contacting the applicant manually. The application itself remains saved.

Setting `QOQ_APPLICATION_EMAIL_ENABLED` to any value other than `yes` pauses new send attempts without modifying application or review records. Initial sends start after the write commits. The worker uses one stable idempotency key per outbox record and does not retry an ambiguous attempt outside Resend’s deduplication window.
