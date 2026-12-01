// The recipient and event come only from a committed, leased database job.
// Cloudflare Workers accept only redirect 'follow' or 'manual'; 'error' throws before any request is sent, which would leave
// every email queued forever. 'manual' never follows a redirect: a 3xx answer is not ok, so it is treated as a failure.
const QOQ_CONTACT_EMAIL = 'queenofquiapo@gmail.com';
const QOQ_EMAIL_FROM = 'Queen of Quiapo <applications@mail.queenofquiapo.com>';
const QOQ_STATUS_URL = 'https://www.queenofquiapo.com/apply/status/';
const EMAIL_KINDS = ['receipt','screening_passed'];
const singleMailbox = value => typeof value === 'string' && value.length <= 254 && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(value);
const applicationEmailEnabled = env => env.QOQ_APPLICATION_EMAIL_ENABLED === 'yes' && /^re_[A-Za-z0-9_-]+$/.test(env.QOQ_RESEND_API_KEY || '');
const applicationEmailRpc = (env, action, data) => qoqRpc(env,'qoq_application_email',{p_action:action,p_data:data});

function applicationEmailMessage(job) {
  if (!EMAIL_KINDS.includes(job.kind) || !REFERENCE.test(job.reference) || !singleMailbox(job.email)) return null;
  const passed = job.kind === 'screening_passed';
  const title = passed ? 'You passed initial screening' : 'We received your application';
  const body = passed
    ? ['Congratulations! The Queen of Quiapo 2027 organizing team has confirmed that you passed initial screening.',
       'We’ll contact you at this email address with next steps. This notice does not publish your name on the official roster.']
    : ['Your application for Queen of Quiapo 2027 has been received. The organizing team will review it and contact you at this email address if they need anything.',
       'This is a receipt only. It does not mean you have been invited to screening or selected.'];
  const text = [title,...body,`Application reference: ${job.reference}`,`Check application status: ${QOQ_STATUS_URL}`,
    `Questions? Reply to this email or write to ${QOQ_CONTACT_EMAIL}.`,'Queen of Quiapo 2027'].join('\n\n');
  // All interpolated text is static except the already-validated application reference.
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body style="margin:0;background:#f8efeb;color:#371825;font:16px/1.6 Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8efeb"><tr><td align="center" style="padding:20px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fffaf5;border:1px solid #e4cbc3"><tr><td style="padding:26px"><p style="margin:0 0 12px;color:#762646;font-size:13px;font-weight:bold;letter-spacing:1px">QUEEN OF QUIAPO · 2027</p><h1 style="margin:0 0 16px;font:normal 29px/1.2 Georgia,serif">${title}</h1>${body.map(p=>`<p style="margin:0 0 14px">${p}</p>`).join('')}<p style="padding:12px;background:#f5e6e2"><strong>Application reference</strong><br>${job.reference}</p><p><a href="${QOQ_STATUS_URL}" style="color:#fff;background:#7c2547;display:inline-block;padding:10px 16px;border-radius:6px">Check application status</a></p><p style="margin:18px 0 0">Questions? Reply to this email or write to <a href="mailto:${QOQ_CONTACT_EMAIL}" style="color:#762646">${QOQ_CONTACT_EMAIL}</a>.</p></td></tr></table></td></tr></table></body></html>`;
  return {from:QOQ_EMAIL_FROM,to:[job.email],reply_to:QOQ_CONTACT_EMAIL,
    subject:passed?'Queen of Quiapo 2027 | Application decision':'Queen of Quiapo 2027 | Application received',html,text};
}

async function deliverApplicationEmail(env, job) {
  const message = applicationEmailMessage(job);
  if (!message) return {outcome:'failed'};
  try {
    const response = await fetch('https://api.resend.com/emails',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(9500),
      headers:{Authorization:'Bearer '+env.QOQ_RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'qoq-application-v1/'+job.id},
      body:JSON.stringify(message)});
    if (response.ok) {
      const result=await response.json();
      return typeof result.id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(result.id) ? {outcome:'sent',providerId:result.id} : {outcome:'retry'};
    }
    if (response.status === 409) {
      const detail = await response.json().catch(()=>({}));
      if (detail.name === 'concurrent_idempotent_requests') return {outcome:'retry'};
    }
    return {outcome:response.status === 408 || response.status === 429 || response.status >= 500 ? 'retry' : 'failed'};
  } catch {
    return {outcome:'retry'};
  }
}

async function processApplicationEmail(env, reference, kind) {
  if (!applicationEmailEnabled(env)) return false;
  const job = await applicationEmailRpc(env,'claim',{reference,kind});
  if (!job?.id || !UUID.test(job.id) || !UUID.test(job.lease)) return false;
  const outcome = await deliverApplicationEmail(env,job);
  await applicationEmailRpc(env,'settle',{id:job.id,lease:job.lease,...outcome});
  return true;
}

function kickApplicationEmail(ctx, env, reference, kind) {
  if (!ctx?.waitUntil || !applicationEmailEnabled(env) || !REFERENCE.test(reference)) return;
  // No raw provider errors, recipients or references enter runtime logs.
  ctx.waitUntil(processApplicationEmail(env,reference,kind).catch(()=>{}));
}
