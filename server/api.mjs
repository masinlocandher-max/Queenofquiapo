const PHOTO_LIMIT = 5 * 1024 * 1024;
const REQUEST_LIMIT = PHOTO_LIMIT * 2 + 65536;
const CONSENT_VERSION = 'screening-2027-v2';
// Organizer age is measured on the Manila screening date, not on the date the form was opened.
const SCREENING_DATE = '2027-01-04';
const MIN_BIRTH_DATE = '1900-01-01';
const MANILA_DATE = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REFERENCE = /^QOQ-[A-F0-9]{16}$/;
const APPLICATIONS = '/api/reviewer/applications';
const SAFE_RESPONSE = {
  'Cache-Control': 'private, no-store, max-age=0',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin'
};

class IntakeError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function reject(status, message) { throw new IntakeError(status, message); }
function json(data, status = 200) {
  return Response.json(data, {status, headers: SAFE_RESPONSE});
}

function requireSameOrigin(request) {
  const target = new URL(request.url).origin;
  const origin = request.headers.get('origin');
  let caller = origin;
  if (!origin && request.headers.get('referer')) {
    try { caller = new URL(request.headers.get('referer')).origin; } catch {}
  }
  if (caller !== target || request.headers.get('sec-fetch-site') === 'cross-site') {
    reject(403, 'Please open the form on the Queen of Quiapo website and try again.');
  }
}

function requireReviewer(request, env) {
  const {actor, email, organizer} = eventIdentity(request, env);
  if (!actor || !email) reject(401, 'Sign in to review applications.');
  if (!organizer) reject(403, 'This area is reserved for the pageant organizer.');
}

const encode = new TextEncoder();
async function digest(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
}

async function readMultipart(request) {
  const contentType = request.headers.get('content-type') || '';
  if (!/^multipart\/form-data\s*;/i.test(contentType)) reject(415, 'Use the candidate application form.');
  if (Number(request.headers.get('content-length')) > REQUEST_LIMIT) reject(413, 'Each photograph must be 5 MB or smaller.');
  const reader = request.body?.getReader();
  if (!reader) reject(400, 'The application is empty.');
  const parts = [];
  let length = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > REQUEST_LIMIT) {
      await reader.cancel().catch(() => {});
      reject(413, 'Each photograph must be 5 MB or smaller.');
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of parts) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    return await new Response(bytes, {headers: {'Content-Type': contentType}}).formData();
  } catch {
    reject(400, 'The upload is incomplete. Select both photographs and try again.');
  }
}

function field(form, name, max, optional = false) {
  const entries = form.getAll(name);
  if (!entries.length && optional) return '';
  if (entries.length !== 1 || typeof entries[0] !== 'string') reject(422, 'Check the application fields and try again.');
  const value = entries[0].trim();
  if ((!value && !optional) || value.length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) {
    reject(422, 'Check the application fields and their character limits.');
  }
  return value;
}

// Plausibility bounds only: they catch a slipped decimal or the wrong unit, not a judgement about any applicant.
const MEASURE_RANGE = {heightCm:[100,250], bustIn:[10,80], waistIn:[10,80], hipsIn:[10,80]};
function measurement(form, name) {
  const value = field(form, name, 8);
  const [min, max] = MEASURE_RANGE[name];
  if (!/^\d{1,3}(\.\d)?$/.test(value) || Number(value) < min || Number(value) > max) {
    reject(422, name === 'heightCm' ? 'Enter your height in centimeters, for example 168.' : 'Enter your bust, waist and hips in inches, for example 34.');
  }
  return Number(value);
}

function manilaToday() {
  const parts = Object.fromEntries(MANILA_DATE.formatToParts().map(({type,value})=>[type,value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
}

function realBirthDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value<MIN_BIRTH_DATE || value>manilaToday() || value>SCREENING_DATE) return false;
  const date = new Date(value+'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value;
}

function ageOnScreeningDate(value) {
  if (!realBirthDate(value)) return null;
  const years=Number(SCREENING_DATE.slice(0,4))-Number(value.slice(0,4));
  return years-Number(value.slice(5)>SCREENING_DATE.slice(5));
}

function starts(bytes, sequence, at = 0) {
  return sequence.every((value, i) => bytes[at + i] === value);
}

function imageType(bytes) {
  // Accept closed JPEG and PNG containers; match RIFF size and known WebP codecs.
  if (bytes.length >= 16 && starts(bytes, [255,216,255]) && starts(bytes, [255,217], bytes.length - 2)) return 'image/jpeg';
  if (bytes.length >= 45 && starts(bytes, [137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]) &&
      starts(bytes, [0,0,0,0,73,69,78,68,174,66,96,130], bytes.length - 12)) return 'image/png';
  if (bytes.length >= 26 && starts(bytes,[82,73,70,70]) && starts(bytes,[87,69,66,80,86,80,56],8) &&
      [32,76,88].includes(bytes[15]) && new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(4,true) + 8 === bytes.length) return 'image/webp';
  return '';
}

async function photo(form, key) {
  const files = form.getAll(key);
  const file = files[0];
  if (files.length !== 1 || typeof file?.arrayBuffer !== 'function' || !file.size) {
    reject(422, key === 'portrait' ? 'Attach a close-up photograph.' : 'Attach a full-body swimsuit photograph.');
  }
  if (file.size > PHOTO_LIMIT) reject(413, 'Each photograph must be 5 MB or smaller.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = imageType(bytes);
  if (!type) reject(415, 'Upload a complete JPEG, PNG or WebP photograph.');
  return {bytes, type};
}

function objectKey(reference, kind) {
  return 'candidate-applications/' + reference + '/' + kind;
}
function keys(reference) {
  return [objectKey(reference, 'portrait'), objectKey(reference, 'swimsuit')];
}

function applicationReceipt(row) {
  return {reference:row.reference,submittedAt:row.submittedAt || null,edition:row.edition || null};
}

function receiptForRetry(row, fingerprint) {
  // Only the browser holding this form's private id can reach this. If its first attempt already arrived (for example the
  // reply was lost and the applicant changed something before retrying), tell her so and show that receipt.
  if (row.fingerprint !== fingerprint) {
    return json({error: 'Your application from this form had already arrived. Changes made after that were not sent; contact the organizers to correct anything.',
      ...applicationReceipt(row), alreadyReceived: true}, 409);
  }
  return json(applicationReceipt(row));
}

// Transitional adapter for the current private site. Selection is explicit and never depends on an RPC failure.
async function legacyIntakeRpc(db, action, d) {
  if (!db) throw Error('Legacy application database unavailable');
  let sql, bindings;
  switch (action) {
  case 'find':
    sql='SELECT reference,fingerprint,submitted_at AS submittedAt FROM applications WHERE request_key=?';bindings=[d.requestKey];break;
  case 'withdrawal':
    sql='SELECT reference,storage_key AS storageKey FROM applications WHERE reference=? AND request_key=?';bindings=[d.reference,d.requestKey];break;
  case 'details':
    sql='SELECT reference,storage_key AS storageKey,submitted_at AS submittedAt,legal_name AS legalName,female_name AS femaleName,email,mobile,locality,height_cm AS heightCm,bust_in AS bustIn,waist_in AS waistIn,hips_in AS hipsIn,talent,experience,motivation,consent_version AS consentVersion,portrait_type AS portraitType,swimsuit_type AS swimsuitType FROM applications WHERE reference=?';bindings=[d.reference];break;
  case 'remove':
    await db.prepare('DELETE FROM applications WHERE reference=? AND storage_key=?').bind(d.reference,d.storageKey).run();
    return {ok:true};
  case 'list': {
    const result=await db.prepare('SELECT id,reference,female_name AS femaleName,locality,submitted_at AS submittedAt FROM applications WHERE id < ? ORDER BY id DESC LIMIT ?').bind(d.cursor||Number.MAX_SAFE_INTEGER,d.limit+1).all();
    const rows=result.results.slice(0,d.limit);
    return {applications:rows.map(({id,...value})=>value),nextCursor:result.results.length>d.limit?rows.at(-1).id:null};
  }
  default: throw Error('Unknown intake operation');
  }
  return await db.prepare(sql).bind(...bindings).first() || {};
}

function intakeRpc(env, action, data) {
  if (env.QOQ_INTAKE_BACKEND === 'legacy') return legacyIntakeRpc(env.DB,action,data);
  return qoqRpc(env,'qoq_intake',{p_action:action,p_data:data});
}

async function applicationAvailability(env) {
  if (env.QOQ_INTAKE_PAUSED === 'yes') return {open:false};
  if (env.QOQ_INTAKE_BACKEND === 'legacy') reject(503,'Applications are temporarily unavailable. Please try again shortly.');
  // A worker deployed ahead of the additive migration must not offer an intake it cannot record.
  const window = await qoqRpc(env,'qoq_intake_2027',{p_action:'availability',p_data:{}});
  if (typeof window?.open !== 'boolean') reject(503,'Applications are temporarily unavailable. Please try again shortly.');
  return {open:window.open,opensAt:window.opensAt,closesAt:window.closesAt,edition:window.edition,
    screeningStartsAt:window.screeningStartsAt,screeningEndsAt:window.screeningEndsAt,screeningVenue:window.screeningVenue};
}

async function recoverApplication(request, env, ctx) {
  requireSameOrigin(request);
  const token = request.headers.get('x-application-token') || '';
  if (!UUID.test(token)) reject(404,'No receipt was found for this form.');
  const requestKey = await digest(encode.encode(token));
  const row = await intakeRpc(env,'find',{requestKey});
  if (!row.reference) reject(404,'No receipt was found for this form.');
  kickApplicationEmail(ctx,env,row.reference,'receipt');
  return json(applicationReceipt(row));
}

async function submit(request, env, ctx) {
  requireSameOrigin(request);
  const form = await readMultipart(request);
  const allowed = new Set(['legalName','femaleName','email','mobile','locality','heightCm','bustIn','waistIn','hipsIn',
    'talent','experience','motivation','consent','portrait','swimsuit','submissionId','birthDate','nationality','passportStatus','termsVersion']);
  for (const key of form.keys()) if (!allowed.has(key)) reject(422, 'The application includes an unsupported field.');
  const id = field(form,'submissionId',36);
  if (!UUID.test(id)) reject(422, 'Reload the application form and try again.');
  const version = field(form,'termsVersion',40,true);
  const requestKey = await digest(encode.encode(id));
  const find = () => intakeRpc(env,'find',{requestKey});
  // Existing tabs can recover a previously committed v1 submission with the same private key.
  // An outdated form must reload before it can create a new application.
  if (version!==CONSENT_VERSION) {
    const prior = await find();
    if (prior.reference) return json(applicationReceipt(prior));
    reject(422,'The screening terms have changed. Reload the application form and review the current terms.');
  }
  if (field(form,'consent',3) !== 'yes') reject(422, 'Please confirm the screening consent.');
  const legalName = field(form,'legalName',120), femaleName = field(form,'femaleName',120);
  const birthDate = field(form,'birthDate',10,true);
  if (!realBirthDate(birthDate)) reject(422,'Enter a valid date of birth that is not in the future.');
  const nationality = field(form,'nationality',100,true);
  if (!nationality || /[\x00-\x1f\x7f]/.test(nationality)) reject(422,'Enter your nationality, using 100 characters or fewer.');
  const passportStatus = field(form,'passportStatus',3,true);
  if (passportStatus && !['yes','no'].includes(passportStatus)) reject(422,'Choose Yes or No for passport status, or leave it blank.');
  const email = field(form,'email',254).toLowerCase(), mobile = field(form,'mobile',32,true);
  const locality = field(form,'locality',120);
  if (!singleMailbox(email)) reject(422, 'Check your email address.');
  const profile = {legalName,femaleName,email,mobile,locality,heightCm:measurement(form,'heightCm'),bustIn:measurement(form,'bustIn'),
    waistIn:measurement(form,'waistIn'),hipsIn:measurement(form,'hipsIn'),talent:field(form,'talent',160,true),
    experience:field(form,'experience',240,true),motivation:field(form,'motivation',600,true),consentVersion:CONSENT_VERSION,
    birthDate,nationality,...(passportStatus?{passportStatus}:{})};
  const portrait = await photo(form,'portrait'), swimsuit = await photo(form,'swimsuit');
  const [portraitHash, swimsuitHash] = await Promise.all([digest(portrait.bytes),digest(swimsuit.bytes)]);
  const fingerprint = await digest(encode.encode(JSON.stringify([
    Object.values(profile),portraitHash,swimsuitHash,''
  ])));
  const prior = await find();
  if (prior.reference) {
    kickApplicationEmail(ctx,env,prior.reference,'receipt');
    return receiptForRetry(prior, fingerprint);
  }
  if (!(await applicationAvailability(env)).open) reject(409,'Applications are not open.');

  const reference = 'QOQ-' + crypto.randomUUID().replaceAll('-','').slice(0,16).toUpperCase();
  const storageKey = crypto.randomUUID();
  const owned = keys(storageKey);
  // A distinct storage prefix for each concurrent attempt keeps losing retries from overwriting a winner.
  let inserting = false;
  try {
    await mediaStore(env).put(owned[0], portrait.bytes, {httpMetadata:{contentType:portrait.type}});
    await mediaStore(env).put(owned[1], swimsuit.bytes, {httpMetadata:{contentType:swimsuit.type}});
    inserting = true;
    const result = await qoqRpc(env,'qoq_intake_2027',{p_action:'create',p_data:{reference,requestKey,fingerprint,storageKey,profile,portraitType:portrait.type,swimsuitType:swimsuit.type}});
    if (result.reference) {
      kickApplicationEmail(ctx,env,result.reference,'receipt');
      return json(applicationReceipt(result),201);
    }
  } catch (err) {
    if (inserting) {
      // A database acknowledgement can be lost after commit. Preserve a committed record and its uploads.
      const saved = await find();
      if (saved?.reference === reference) {
        kickApplicationEmail(ctx,env,saved.reference,'receipt');
        return receiptForRetry(saved, fingerprint);
      }
    }
    await mediaStore(env).delete(owned);
    throw err;
  }
  await mediaStore(env).delete(owned);
  const winner = await find();
  if (winner.reference) {
    kickApplicationEmail(ctx,env,winner.reference,'receipt');
    return receiptForRetry(winner,fingerprint);
  }
  reject(503, 'The application could not be saved. Please retry.');
}

async function removeApplication(env, row, actor) {
  await mediaStore(env).delete(keys(row.storageKey));
  await intakeRpc(env,'remove',{reference:row.reference,storageKey:row.storageKey,actor});
  return json({ok:true});
}

// What an applicant may learn about her own application: that it arrived, and a coarse stage. Screening decisions are not
// disclosed here; the organizers contact applicants directly. Needs both the reference number and the email used.
const APPLICANT_STAGES = {submitted:'received', under_review:'review', correction_requested:'correction', qualified:'reviewed',
  screened:'reviewed', approved:'reviewed', not_selected:'reviewed', withdrawn:'withdrawn'};
async function applicantStatus(request, env) {
  requireSameOrigin(request);
  const input = await smallJson(request);
  const reference = typeof input.reference === 'string' ? input.reference.trim() : '';
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const notFound = 'No application matches that reference number and email address. Check both and try again.';
  if (!/^QOQ-[A-F0-9]{16}$/i.test(reference) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) reject(404, notFound);
  const canonicalReference = reference.toUpperCase();
  const legacy = env.QOQ_INTAKE_BACKEND === 'legacy';
  const row = legacy ? await intakeRpc(env,'details',{reference:canonicalReference})
    : await qoqRpc(env,'qoq_intake_2027',{p_action:'status',p_data:{reference:canonicalReference,email}});
  if (!row.reference || (legacy && String(row.email || '').toLowerCase()!==email)) reject(404,notFound);
  return json({reference: row.reference, submittedAt: row.submittedAt, stage: APPLICANT_STAGES[row.status] || 'received'});
}

async function withdraw(request,env,reference) {
  requireSameOrigin(request);
  const token = request.headers.get('x-application-token') || '';
  if (!REFERENCE.test(reference) || !UUID.test(token)) reject(404,'Application not found.');
  const key = await digest(encode.encode(token));
  const row = await intakeRpc(env,'withdrawal',{reference,requestKey:key});
  if (!row.reference) reject(404,'Application not found.');
  return removeApplication(env,row,'applicant');
}

const APPLICATION_STATUSES = ['submitted','under_review','correction_requested','qualified','screened','approved','not_selected','withdrawn'];
async function review(request, env, pathname, ctx) {
  requireReviewer(request,env);
  const reviewer = eventIdentity(request, env).email;
  if (pathname === '/api/reviewer/export.csv') {
    if (request.method !== 'GET') reject(405, 'Method not allowed.');
    const {rows} = await intakeRpc(env,'export',{actor:reviewer});
    return csvResponse('qoq-applications.csv', csv(rows, [['Reference',r=>r.reference],['Received',r=>r.submittedAt],['Status',r=>r.status],['Legal name',r=>r.legalName],
      ['Pageant name',r=>r.femaleName],['Email',r=>r.email],['Mobile',r=>r.mobile],['Locality',r=>r.locality],['Height (cm)',r=>r.heightCm],['Bust (in)',r=>r.bustIn],
      ['Waist (in)',r=>r.waistIn],['Hips (in)',r=>r.hipsIn],['Talent',r=>r.talent],['Experience',r=>r.experience],['Motivation',r=>r.motivation]]));
  }
  const suffix = pathname.slice(APPLICATIONS.length);
  if (!suffix && request.method === 'GET') {
    const params = new URL(request.url).searchParams;
    const cursor = params.get('cursor'), rawLimit = params.get('limit') || '25';
    const status = params.get('status') || '', q = (params.get('q') || '').trim(), sort = params.get('sort') || 'newest';
    if ((cursor != null && (!/^\d{1,15}$/.test(cursor) || Number(cursor)<1)) ||
        !/^\d{1,2}$/.test(rawLimit) || Number(rawLimit)<1 || Number(rawLimit)>50 ||
        (status && !APPLICATION_STATUSES.includes(status)) || q.length>120 || !['newest','oldest'].includes(sort)) reject(400, 'Invalid page parameters.');
    if (env.QOQ_INTAKE_BACKEND === 'legacy' && (status || q || sort !== 'newest')) reject(409, 'Search and status filters need the current application service.');
    const limit = Number(rawLimit);
    return json(await intakeRpc(env,'list',{cursor:cursor?Number(cursor):null,limit,status,q,sort}));
  }
  const parts = suffix.split('/').slice(1);
  const [reference, kind] = parts;
  if (!REFERENCE.test(reference || '') || parts.length>2) reject(404, 'Application not found.');
  if (request.method === 'POST' && kind === 'email') {
    requireSameOrigin(request);
    if (!applicationEmailEnabled(env)) reject(409,'Application email delivery is not enabled.');
    await edgeLimit(request,env,'application-email',30,60);
    await processApplicationEmail(env,reference,'receipt');
    await processApplicationEmail(env,reference,'screening_passed');
    return json({applicationEmails: await applicationEmailRpc(env,'summary',{reference})});
  }
  if (request.method === 'POST' && ['status','note','promote'].includes(kind)) {
    // Review decisions. The reviewer identity comes from the verified sign-in, never from the request body.
    requireSameOrigin(request);
    if (env.QOQ_INTAKE_BACKEND === 'legacy') reject(409, 'Status tracking needs the current application service.');
    const input = await smallJson(request);
    const note = typeof input.note === 'string' ? input.note.slice(0,1000) : '';
    if (kind === 'status') {
      if (!APPLICATION_STATUSES.includes(input.status)) reject(422, 'Choose a valid status.');
      const result = await intakeRpc(env,'setStatus',{reference,status:input.status,note,actor:reviewer});
      if (input.status === 'approved') kickApplicationEmail(ctx,env,reference,'screening_passed');
      return json(result);
    }
    if (kind === 'note') return json(await intakeRpc(env,'note',{reference,note,actor:reviewer}));
    return json(await intakeRpc(env,'promote',{reference,actor:reviewer}));
  }
  if (parts.length===2 && !['portrait','swimsuit'].includes(kind)) reject(404, 'Application not found.');
  if (request.method !== 'GET' && !(request.method==='DELETE' && parts.length===1)) reject(405, 'Method not allowed.');
  if (request.method==='DELETE') requireSameOrigin(request);
  const row = await intakeRpc(env,'details',{reference});
  if (!row.reference) reject(404,'Application not found.');
  if (request.method==='DELETE') return removeApplication(env,row,reviewer);
  if (kind) {
    const object = await mediaStore(env).get(objectKey(row.storageKey,kind));
    if (!object) reject(404,'Photograph not found.');
    return new Response(object.body, {headers:{...SAFE_RESPONSE,
      'Content-Type': kind==='portrait' ? row.portraitType : row.swimsuitType,
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Disposition': 'inline'
    }});
  }
  const {storageKey,portraitType,swimsuitType,...application} = row;
  if (application.termsVersion===CONSENT_VERSION) application.ageAtScreening=ageOnScreeningDate(application.birthDate);
  if (applicationEmailEnabled(env)) {
    application.applicationEmails = await applicationEmailRpc(env,'summary',{reference}).catch(()=>null);
  }
  return json({application});
}

export async function handleApi(request,env,ctx) {
  try {
    const path = new URL(request.url).pathname;
    if (path === '/api/applications') {
      if (request.method !== 'POST') reject(405,'Method not allowed.');
      return await submit(request,env,ctx);
    }
    if (path === '/api/applications/status') {
      if (request.method !== 'POST') reject(405,'Method not allowed.');
      return await applicantStatus(request,env);
    }
    if (path === '/api/applications/availability') {
      if (request.method !== 'GET') reject(405,'Method not allowed.');
      return json(await applicationAvailability(env));
    }
    if (path === '/api/applications/receipt') {
      if (request.method !== 'POST') reject(405,'Method not allowed.');
      return await recoverApplication(request,env,ctx);
    }
    if (request.method==='DELETE' && path.startsWith('/api/applications/')) {
      return await withdraw(request,env,path.slice('/api/applications/'.length));
    }
    if (path===APPLICATIONS || path.startsWith(APPLICATIONS+'/') || path==='/api/reviewer/export.csv') return await review(request,env,path,ctx);
    reject(404,'Not found.');
  } catch (error) {
    if (error instanceof IntakeError) return json({error:error.message},error.status);
    // Keep applicant details, raw files and backend errors out of responses and logs.
    return json({error:'The service is temporarily unavailable. Please try again.'},503);
  }
}
