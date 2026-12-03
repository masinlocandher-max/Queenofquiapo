(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const form = el('candidate-form');
  if (!form) return;
  const button = el('submit-application'), progress = el('submit-progress'), error = el('submit-error'), receipt = el('receipt');
  const steps = [...form.querySelectorAll('.form-part')];
  const links = [...document.querySelectorAll('.form-index a')];
  const photos = [...form.querySelectorAll('input[type=file]')];
  const previews = new Map(), prepared = new Map(), preparing = new Map();
  const formIndex = document.querySelector('.form-index'), meter = el('submit-meter');
  let current = 0, available = false, started = false, sending = false, touched = false, pendingBody = null;
  const titles = ['Candidate details', 'Height and vital stats', 'Your pageant profile', 'Required photographs', 'Review and send'];
  const requirements = el('application-requirements'), requirementsForm = el('requirements-form');
  const agreement = el('requirements-agreement'), termsContinue = el('requirements-continue');
  const startApplication = el('application-start'), readRequirements = el('application-requirements-read'), resumeApplication = el('application-resume');
  let requirementsTrigger = null, agreementMode = false;
  const termsVersion = 'screening-2027-v2';
  const screeningDate = '2027-01-04', earliestBirthDate = '1900-01-01';
  const manilaCalendar = new Intl.DateTimeFormat('en-PH',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Manila'});
  const todayParts = Object.fromEntries(manilaCalendar.formatToParts().map(part => [part.type,part.value]));
  const today = [todayParts.year,todayParts.month,todayParts.day].join('-');
  const birthLimit = today < screeningDate ? today : screeningDate;
  const birthInput = el('birth-date');
  birthInput.max = birthLimit;
  function ageAtScreening(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < earliestBirthDate || value > birthLimit) return null;
    const born = new Date(value + 'T00:00:00Z');
    if (!Number.isFinite(born.getTime()) || born.toISOString().slice(0,10) !== value) return null;
    return 2027 - Number(value.slice(0,4)) - (value.slice(5) > '01-04' ? 1 : 0);
  }
  function showAge() {
    const age = ageAtScreening(birthInput.value);
    el('screening-age').textContent = age === null ? 'Age is calculated on January 4, 2027, the screening date.' : 'Age on January 4, 2027: ' + age + ' years.';
  }
  birthInput.addEventListener('input',showAge);
  birthInput.addEventListener('change',showAge);
  const acceptedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const referencePattern = /^QOQ-[A-F0-9]{16}$/;
  const tab = {
    get(key) { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } },
    set(key,value) { try { sessionStorage.setItem(key,JSON.stringify(value)); } catch {} },
    drop(key) { try { sessionStorage.removeItem(key); } catch {} }
  };
  tab.drop('qoq-apply-draft');
  const marker = 'qoq-apply-attempt', savedReceipt = 'qoq-apply-receipt';
  const savedToken = tab.get(marker);
  let submissionToken = uuid.test(savedToken || '') ? savedToken : crypto.randomUUID();
  form.elements.submissionId.value = submissionToken;
  const formatTime = value => {
    const time = new Date(value);
    return value && Number.isFinite(time.getTime()) ? new Intl.DateTimeFormat('en-PH',{dateStyle:'long',timeStyle:'short',timeZone:'Asia/Manila'}).format(time) : '';
  };
  form.noValidate = true;

  function clearPreview(input) {
    if (previews.has(input.id)) URL.revokeObjectURL(previews.get(input.id));
    previews.delete(input.id);
    prepared.delete(input.id);
    const preview = el(input.id + '-preview');
    preview.hidden = true; preview.removeAttribute('src');
    document.querySelector('[data-remove-photo="' + input.id + '"]').hidden = true;
    el(input.id + '-ready').textContent = '';
  }
  function photoError(input,message) {
    input.setCustomValidity(message);
    input.setAttribute('aria-invalid', String(Boolean(message)));
    el(input.id + '-error').textContent = message;
  }
  async function preparePhoto(file) {
    if (!file.size || file.size > 40*1024*1024) throw Error('Choose a non-empty photo under 40 MB.');
    if (file.type ? !acceptedTypes.includes(file.type) : !/\.(jpe?g|png|webp)$/i.test(file.name)) {
      throw Error('Choose a JPG, PNG or WebP photo. On iPhone, export an HEIC photo as JPEG first.');
    }
    let image, imageUrl;
    try {
      if (typeof createImageBitmap === 'function') {
        try { image = await createImageBitmap(file); } catch {}
      }
      if (!image) {
        imageUrl = URL.createObjectURL(file);
        image = await new Promise((resolve,reject) => {
          const element = new Image();
          element.onload = () => resolve(element);
          element.onerror = () => reject(Error('This photo could not be opened. Choose another JPG, PNG or WebP photo.'));
          element.src = imageUrl;
        });
      }
      const width = image.naturalWidth || image.width, height = image.naturalHeight || image.height;
      if (!width || !height || width*height > 55_000_000) throw Error('This photo is too large to prepare. Choose a smaller copy.');
      const canvas = document.createElement('canvas'), context = canvas.getContext('2d');
      if (!context) throw Error('This browser cannot prepare the photo. Try another browser.');
      for (let attempt = 0; attempt < 4; attempt++) {
        const scale = Math.min(1, 2400 * .8**attempt / Math.max(width,height));
        canvas.width = Math.max(1,Math.round(width*scale)); canvas.height = Math.max(1,Math.round(height*scale));
        context.fillStyle = '#fff'; context.fillRect(0,0,canvas.width,canvas.height);
        context.drawImage(image,0,0,canvas.width,canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',.9-.05*attempt));
        if (blob && blob.type === 'image/jpeg' && blob.size <= 5*1024*1024) return blob;
      }
      throw Error('This photo could not be resized. Choose a smaller copy.');
    } finally {
      image?.close?.();
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    }
  }
  for (const input of photos) {
    input.addEventListener('change', () => {
      clearPreview(input);
      photoError(input,'');
      const file = input.files[0];
      if (!file) return;
      el(input.id + '-ready').textContent = 'Preparing your photo…';
      document.querySelector('[data-remove-photo="' + input.id + '"]').hidden = false;
      const job = preparePhoto(file).then(blob => {
        if (input.files[0] !== file) return;
        const url = URL.createObjectURL(blob);
        prepared.set(input.id,blob); previews.set(input.id,url);
        el(input.id + '-preview').src = url; el(input.id + '-preview').hidden = false;
        photoError(input,''); el(input.id + '-ready').textContent = 'Ready to send.';
      }).catch(failure => {
        if (input.files[0] !== file) return;
        el(input.id + '-ready').textContent = '';
        photoError(input,failure.message || 'This photo could not be prepared. Choose it again.');
      }).finally(() => { if (preparing.get(input.id) === job) preparing.delete(input.id); });
      preparing.set(input.id,job);
    });
    document.querySelector('[data-remove-photo="' + input.id + '"]').addEventListener('click', () => {
      input.value = ''; preparing.delete(input.id); clearPreview(input); photoError(input,''); input.focus();
    });
  }

  function validate(scope) {
    for (const input of scope.querySelectorAll('input,textarea,select')) {
      if (input.type === 'file' && input.files[0] && !prepared.has(input.id)) {
        if (!input.validity.customError) photoError(input,preparing.has(input.id) ? 'Wait for the photo to finish preparing.' : 'Choose this photo again.');
      }
      else {
        input.setCustomValidity('');
        if (input.required && ['text','email'].includes(input.type) && !input.value.trim()) input.setCustomValidity('Please complete this field.');
        else if (input.name === 'birthDate' && input.value && ageAtScreening(input.value) === null) input.setCustomValidity('Enter a valid date of birth that is not in the future.');
        else if (input.type === 'email' && input.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim())) input.setCustomValidity('Enter a complete email address, such as name@example.com.');
      }
      input.setAttribute('aria-invalid', String(!input.validity.valid));
    }
    return scope.querySelector('input:invalid,textarea:invalid,select:invalid');
  }
  form.addEventListener('input', event => {
    touched = true;
    const input = event.target;
    if (input.setCustomValidity && input.type !== 'file') { input.setCustomValidity(''); input.removeAttribute('aria-invalid'); }
    el('step-error').hidden = true;
  });
  function checkStep(index) {
    const invalid = validate(steps[index]);
    if (!invalid) return true;
    showStep(index, false);
    el('step-error').textContent = 'Please check the highlighted field before continuing.'; el('step-error').hidden = false;
    invalid.focus(); invalid.reportValidity();
    return false;
  }
  function review() {
    const host = el('application-review'); host.replaceChildren();
    const groups = [
      [['Legal name','legalName'],['Pageant name','femaleName'],['Email address','email'],['Mobile number','mobile'],['City or municipality','locality'],['Nationality','nationality'],['Date of birth','birthDate'],['Passport status','passportStatus']],
      [['Height (cm)','heightCm'],['Bust (in)','bustIn'],['Waist (in)','waistIn'],['Hips (in)','hipsIn']],
      [['Talent or skill','talent'],['Pageants or titles','experience'],['Why you want to join','motivation']],
      [['Close-up portrait','portrait'],['Full-body swimsuit photo','swimsuit']]
    ];
    groups.forEach((fields, index) => {
      const section = document.createElement('section'), heading = document.createElement('h3'), edit = document.createElement('button'), list = document.createElement('dl');
      section.className = 'review-group'; heading.textContent = titles[index];
      edit.type = 'button'; edit.className = 'journey-secondary'; edit.textContent = 'Edit ' + titles[index].toLowerCase(); edit.addEventListener('click', () => showStep(index));
      for (const [label, name] of fields) {
        const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'), input = form.elements.namedItem(name);
        dt.textContent = label;
        const age = name === 'birthDate' ? ageAtScreening(input.value) : null;
        dd.textContent = input.type === 'file' ? (input.files[0]?.name || 'No photo selected')
          : name === 'birthDate' && age !== null ? input.value + ' · Age on screening day: ' + age
          : name === 'passportStatus' && input.value ? input.selectedOptions[0].textContent
          : (input.value.trim() || 'Not provided');
        row.append(dt, dd); list.append(row);
      }
      section.append(heading, list, edit); host.append(section);
    });
  }
  function showStep(index, focus = true) {
    current = index;
    steps.forEach((part, i) => { part.hidden = i !== current; });
    links.forEach((link, i) => { if (i === current) link.setAttribute('aria-current','step'); else link.removeAttribute('aria-current'); });
    el('step-label').textContent = 'Step ' + (current + 1) + ' of 5 · ' + titles[current];
    el('step-progress').value = current + 1;
    el('step-back').hidden = current === 0;
    el('step-next').hidden = current === 4;
    el('step-next').textContent = current === 2 ? 'Continue to photographs' : current === 3 ? 'Review application' : 'Continue';
    el('step-error').hidden = true;
    if (current === 4) review();
    if (focus) { const heading = steps[current].querySelector('legend'); heading.tabIndex = -1; heading.focus(); heading.scrollIntoView({block:'start',behavior:'auto'}); }
  }
  links.forEach((link, index) => link.addEventListener('click', event => {
    event.preventDefault(); if (!started || sending || pendingBody) return;
    for (let i = current; i < index; i++) if (!checkStep(i)) return;
    showStep(index);
  }));
  el('step-back').addEventListener('click', () => showStep(Math.max(0, current - 1)));
  el('step-next').addEventListener('click', () => { if (checkStep(current)) showStep(current + 1); });
  formIndex.setAttribute('aria-disabled','true');

  function syncApplicationControls() {
    startApplication.hidden = !available || started || !receipt.hidden || !el('withdrawn').hidden;
    resumeApplication.hidden = !started || !receipt.hidden || !el('withdrawn').hidden;
    readRequirements.hidden = false;
    const mayAgree = agreementMode && available && !started && receipt.hidden && el('withdrawn').hidden;
    el('requirements-consent-area').hidden = !mayAgree;
    const preview = el('requirements-preview');
    preview.hidden = mayAgree;
    preview.textContent = !available
      ? 'This is a read-only preview. The form and consent step are available only when applications are open.'
      : 'This is a read-only preview. No information is collected here.';
    termsContinue.disabled = !mayAgree || !agreement.checked;
  }
  function openRequirements(trigger, canAgree) {
    if (requirements.open) return;
    requirementsTrigger = trigger;
    agreementMode = canAgree;
    agreement.checked = false;
    requirements.returnValue = '';
    syncApplicationControls();
    requirements.showModal();
    requirements.scrollTop = 0;
    el('requirements-title').focus({preventScroll:true});
  }
  readRequirements.addEventListener('click', () => openRequirements(readRequirements,false));
  startApplication.addEventListener('click', () => { if (available && !started && receipt.hidden) openRequirements(startApplication,true); });
  el('requirements-close').addEventListener('click', () => requirements.close());
  agreement.addEventListener('change',syncApplicationControls);
  requirementsForm.addEventListener('submit', event => {
    event.preventDefault();
    if (termsContinue.disabled || !available || !agreementMode || !agreement.checked || started || !receipt.hidden) return;
    form.elements.termsVersion.value = termsVersion;
    form.elements.consent.value = 'yes';
    started = true;
    form.hidden = formIndex.hidden = false;
    formIndex.removeAttribute('aria-disabled');
    el('journey-navigation').hidden = el('journey-progress').hidden = el('application-guide').hidden = false;
    el('step-next').disabled = button.disabled = false;
    showStep(0,false);
    syncApplicationControls();
    requirements.close('continue');
  });
  requirements.addEventListener('close', () => {
    if (requirements.returnValue === 'continue') showStep(0);
    else (requirementsTrigger?.hidden ? readRequirements : requirementsTrigger)?.focus({preventScroll:true});
    requirementsTrigger = null;
    agreementMode = false;
    agreement.checked = false;
    syncApplicationControls();
  });

  function showReceipt(result, note = '', focus = true) {
    tab.set(savedReceipt,{reference:result.reference,edition:result.edition || null,submittedAt:result.submittedAt || null,key:submissionToken});
    tab.drop(marker);
    el('receipt-reference').textContent = result.reference;
    el('receipt-key').textContent = submissionToken;
    el('receipt-edition').textContent = result.edition || 'Queen of Quiapo 2027';
    el('receipt-time').textContent = formatTime(result.submittedAt) || 'Recorded by the screening team';
    el('receipt-note').textContent = note; el('receipt-note').hidden = !note;
    photos.forEach(clearPreview); form.reset(); form.elements.submissionId.value = submissionToken; showAge();
    el('application-review').replaceChildren();
    pendingBody = null; touched = false;
    form.hidden = formIndex.hidden = true; receipt.hidden = false; syncApplicationControls();
    if (focus) { el('receipt-title').focus(); receipt.scrollIntoView({block:'start'}); }
  }
  async function recoverReceipt() {
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(),8000);
    try {
      const response = await fetch('/api/applications/receipt', {
        method:'POST', credentials:'same-origin', cache:'no-store', signal:controller.signal,
        headers:{Accept:'application/json','X-Application-Token':submissionToken}
      });
      if (response.status === 404) return false;
      const result = await response.json();
      if (!response.ok || !referencePattern.test(result?.reference || '')) throw Error('Receipt could not be confirmed.');
      showReceipt(result);
      return true;
    } finally { clearTimeout(timeout); }
  }
  const availabilityPanel = el('application-state');
  const availabilityTitle = el('availability-title'), availabilityMessage = el('availability-message');
  const pauseTitle = availabilityTitle.textContent, pauseMessage = availabilityMessage.textContent;
  const setAvailability = (state, title, message) => {
    availabilityPanel.dataset.state = state;
    availabilityTitle.textContent = title;
    availabilityMessage.textContent = message;
    el('availability-pause-details').hidden = state !== 'paused';
  };
  let checking = false;
  async function checkAvailability() {
    if (checking) return;
    checking = true;
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 15000);
    available = false; button.disabled = el('step-next').disabled = true; el('availability-retry').hidden = true;
    availabilityPanel.setAttribute('aria-busy','true');
    syncApplicationControls();
    try {
      const response = await fetch('/api/applications/availability', {credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal:controller.signal});
      const data = await response.json();
      if (!response.ok || typeof data?.open !== 'boolean') throw Error();
      available = data.open;
      if (typeof data.screeningVenue === 'string' && data.screeningVenue.trim()) el('receipt-venue').textContent = 'Screening venue: ' + data.screeningVenue + '.';
      const opens = formatTime(data.opensAt), closes = formatTime(data.closesAt);
      if (available) {
        setAvailability('open','Online applications are open',
          'Review and agree to the Application Terms before starting.' + (closes ? ' Applications close on ' + closes + ' (Philippine time).' : ''));
      } else if (opens && new Date(data.opensAt) > new Date()) {
        setAvailability('scheduled','Online applications are not yet open','Applications are scheduled to open on ' + opens + ' (Philippine time).');
      } else if (closes && new Date(data.closesAt) <= new Date()) {
        setAvailability('closed','Online applications are closed','New submissions are no longer accepted. You can still check the status of an existing application.');
      } else {
        setAvailability('paused',pauseTitle,pauseMessage);
      }
      el('availability-retry').hidden = available;
    } catch {
      setAvailability('unavailable','Application status could not be checked','The online form is unavailable in this tab. You can still review the requirements and photo samples, or check again.');
      el('availability-retry').hidden = false;
    } finally {
      checking = false; clearTimeout(timeout);
      availabilityPanel.removeAttribute('aria-busy');
      el('step-next').disabled = !started || sending || Boolean(pendingBody);
      button.disabled = sending || !started || (!available && !pendingBody);
      syncApplicationControls();
    }
  }
  el('availability-retry').addEventListener('click', checkAvailability);
  const earlier = tab.get(savedReceipt);
  if (referencePattern.test(earlier?.reference || '') && uuid.test(earlier?.key || '')) {
    submissionToken = earlier.key;
    showReceipt(earlier,'',false);
    checkAvailability();
  } else if (uuid.test(savedToken || '')) {
    recoverReceipt().catch(() => false).finally(checkAvailability);
  } else checkAvailability();
  function lock(locked) {
    steps.forEach(part => { part.disabled = locked; });
    el('step-back').disabled = el('step-next').disabled = locked;
    // Leave the submit button usable for an exact retry after a lost acknowledgement.
    steps[4].disabled = false;
    el('application-review').querySelectorAll('button').forEach(b => { b.disabled = locked; });
    formIndex.setAttribute('aria-disabled', String(locked));
  }
  function upload(body) {
    return new Promise((resolve,reject) => {
      const request = new XMLHttpRequest();
      request.open('POST',form.action); request.setRequestHeader('Accept','application/json'); request.timeout = 300000;
      request.upload.onprogress = event => {
        if (!event.lengthComputable) return;
        const percent = Math.round(event.loaded / event.total * 100);
        meter.value = percent; meter.hidden = false;
        progress.textContent = percent < 100 ? 'Sending your application… ' + percent + '%' : 'Saving your application…';
      };
      request.onload = () => {
        let data = null; try { data = JSON.parse(request.responseText); } catch {}
        resolve({status:request.status,data});
      };
      request.onerror = request.ontimeout = request.onabort = () => reject(Error('The connection was interrupted.'));
      request.send(body);
    });
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!started || sending || form.elements.consent.value !== 'yes' || form.elements.termsVersion.value !== termsVersion) return;
    if (current < 4) { if (checkStep(current)) showStep(current + 1); return; }
    const retrying = Boolean(pendingBody);
    if (!pendingBody) {
      for (let i = 0; i < steps.length; i++) if (!checkStep(i)) return;
      if (!available) { el('application-state').scrollIntoView({block:'center'}); return; }
      pendingBody = new FormData(form);
      for (const input of photos) pendingBody.set(input.name,prepared.get(input.id),input.id + '.jpg');
    }
    sending = true; lock(true); button.disabled = true; form.setAttribute('aria-busy','true');
    tab.set(marker,submissionToken);
    error.hidden = true; progress.textContent = 'Uploading both photos and sending your application. Keep this page open…';
    try {
      if (retrying && await recoverReceipt().catch(() => false)) return;
      const {status,data:result} = await upload(pendingBody);
      const changedRetry = status === 409 && result?.alreadyReceived === true;
      if ((!changedRetry && ![200,201].includes(status)) || !referencePattern.test(result?.reference || '')) {
        // Only definitive rejection allows editing. Ambiguous failures retry the identical payload and key.
        if (status >= 400 && status < 500 && status !== 408 && status !== 429) { pendingBody = null; lock(false); }
        let message = typeof result?.error === 'string' ? result.error : 'Receipt could not be confirmed. Keep this page open and retry the same submission.';
        if (status === 413) message = 'Choose smaller photos, up to 5 MB each, then try again.';
        if (status === 429) {
          error.textContent = 'Several requests came from this connection. Wait a few minutes, then retry the same submission.';
          error.hidden = false; error.focus(); return;
        }
        if (status === 409 && /applications are not open/i.test(result?.error || '')) {
          available = false; syncApplicationControls();
          setAvailability('closed','Online applications are not open','Nothing was submitted. Your entries remain in this tab.');
          el('availability-retry').hidden = false;
          availabilityPanel.scrollIntoView({block:'center'});
        }
        throw Error(message);
      }
      showReceipt(result,changedRetry ? result.error : '');
    } catch (failure) {
      error.textContent = pendingBody
        ? 'We could not confirm receipt. Your entries are held in this tab. Use “Retry same submission” to check safely without creating another entry. Keep this page open.'
        : (failure.message || 'Please check your details and try again.');
      error.hidden = false; error.focus();
    } finally {
      sending = false; meter.hidden = true; progress.textContent = ''; form.removeAttribute('aria-busy');
      button.disabled = !available && !pendingBody; button.textContent = pendingBody ? 'Retry same submission' : 'Submit application';
      if (!pendingBody) lock(false);
    }
  });
  window.addEventListener('beforeunload', event => { if (touched && !form.hidden) { event.preventDefault(); event.returnValue = ''; } });
  el('receipt-print').addEventListener('click', () => window.print());
  el('receipt-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(el('receipt-reference').textContent); el('receipt-feedback').textContent = 'Reference copied.'; }
    catch { el('receipt-feedback').textContent = 'Copy is unavailable. Select the reference number above, or download your receipt.'; }
  });
  el('receipt-clear').addEventListener('click', () => {
    if (!window.confirm('Clear this receipt from this tab? Save your reference number and, separately, your private withdrawal key first. Your application will not be withdrawn.')) return;
    tab.drop(savedReceipt); tab.drop(marker);
    el('receipt-reference').textContent = el('receipt-key').textContent = el('receipt-feedback').textContent = '';
    el('withdraw-options').open = false;
    el('withdraw-error').hidden = true; el('withdraw-key-copy').textContent = 'Copy private key';
    submissionToken = crypto.randomUUID(); form.elements.submissionId.value = submissionToken;
    started = false; available = false;
    steps.forEach(part => { part.hidden = true; });
    el('journey-navigation').hidden = el('journey-progress').hidden = el('application-guide').hidden = true;
    receipt.hidden = form.hidden = formIndex.hidden = true;
    formIndex.setAttribute('aria-disabled','true');
    checkAvailability();
    el('application-state').scrollIntoView({block:'start'});
  });
  el('withdraw-key-copy').addEventListener('click', async () => {
    const key = el('receipt-key'), control = el('withdraw-key-copy');
    try { await navigator.clipboard.writeText(key.textContent); control.textContent = 'Private key copied'; }
    catch { const range = document.createRange(); range.selectNodeContents(key); getSelection().removeAllRanges(); getSelection().addRange(range); control.textContent = 'Select and copy the key'; }
  });
  el('receipt-download').addEventListener('click', () => {
    // Explicit fields only. Private receipt controls never enter the downloadable file.
    const text = ['QUEEN OF QUIAPO 2027 — APPLICATION RECEIPT', 'Reference: ' + el('receipt-reference').textContent, 'Received: ' + el('receipt-time').textContent, 'Status: Submitted for screening', el('receipt-next-steps').textContent.trim(), 'Check status (reference + email): https://www.queenofquiapo.com/apply/status/', 'Schedule: https://www.queenofquiapo.com/schedule/'].join('\n\n');
    const url = URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})), link = document.createElement('a');
    link.href = url; link.download = el('receipt-reference').textContent + '-receipt.txt'; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url),1000);
    el('receipt-feedback').textContent = 'Receipt download requested. Keep the file with your application reference.';
  });

  const options = el('withdraw-options'), withdraw = el('withdraw-confirm'), cancel = el('withdraw-cancel'), withdrawError = el('withdraw-error');
  cancel.addEventListener('click', () => { options.open = false; withdrawError.hidden = true; options.querySelector('summary').focus(); });
  withdraw.addEventListener('click', async () => {
    const reference = el('receipt-reference').textContent;
    if (withdraw.disabled || receipt.hidden || !reference) return;
    withdraw.disabled = cancel.disabled = true; withdraw.textContent = 'Withdrawing…'; withdrawError.hidden = true;
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(),30000);
    try {
      const response = await fetch(form.action + '/' + encodeURIComponent(reference), {method:'DELETE',signal:controller.signal,credentials:'same-origin',headers:{Accept:'application/json','X-Application-Token':submissionToken}});
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) throw Error(result?.error || 'We could not confirm withdrawal. Please try again.');
      tab.drop(savedReceipt); tab.drop(marker); el('receipt-key').textContent = '';
      receipt.hidden = true; el('withdrawn').hidden = false; syncApplicationControls(); el('withdrawn-title').focus();
    } catch (failure) {
      withdrawError.textContent = failure.name === 'AbortError' || failure instanceof TypeError ? 'Your connection was interrupted. Please try again to confirm withdrawal.' : failure.message;
      withdrawError.hidden = false; withdrawError.focus();
    } finally { clearTimeout(timeout); withdraw.disabled = cancel.disabled = false; withdraw.textContent = 'Confirm withdrawal'; }
  });
})();
