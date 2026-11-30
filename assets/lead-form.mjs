// Keep the domestic 8 in the input; send one international representation to the CRM.
function readPhone(value, national = false) {
  const raw = value.trim();
  const digits = raw.replace(/\D/g, '');
  if (!digits) return { text: raw, phone: '', addedPrefix: false };
  if (!/^\+?[\d\s().\-–—]+$/.test(raw) || (raw.startsWith('+') && digits[0] !== '7')) {
    return { text: value, phone: '', addedPrefix: false };
  }

  const hasPrefix = raw.startsWith('+') || (!national && /^[78]/.test(digits));
  const local = hasPrefix ? digits.slice(1) : digits;
  if (local.length > 10) return { text: value, phone: '', addedPrefix: false };
  let text = hasPrefix && digits[0] === '8' ? '8' : '+7';
  if (local.length) text += ' (' + local.slice(0, 3);
  if (local.length > 3) text += ') ' + local.slice(3, 6);
  if (local.length > 6) text += '-' + local.slice(6, 8);
  if (local.length > 8) text += '-' + local.slice(8);
  return { text, phone: local.length === 10 ? '+7' + local : '', addedPrefix: !hasPrefix };
}

function digitPosition(text, count) {
  if (count === 0) return 0;
  for (let i = 0; i < text.length; i++) {
    if (/\d/.test(text[i]) && --count === 0) return i + 1;
  }
  return text.length;
}

function preparePhone(input) {
  let startedWithBarePrefix = false;
  let replacedNumber = false;
  let lastDisplay = '';
  function update(finish = false, wholeNumber = false) {
    const raw = input.value;
    const digits = raw.replace(/\D/g, '');
    if (replacedNumber || !lastDisplay || wholeNumber || /^\d*$/.test(raw) || raw === '+') {
      startedWithBarePrefix = /^[78](?![ (])/.test(raw.trim());
    }
    replacedNumber = false;
    // With ten digits a leading 8 can be part of a city code (e.g. 863).
    // Keep showing 8 while typing; with an eleventh digit it is the domestic prefix.
    const compact = raw.trim();
    const bulkNational = !compact.startsWith('+') && !/^[78]\s*\(/.test(compact) &&
      (wholeNumber || /^\d{10}$/.test(compact) || compact.startsWith('('));
    const tenNational = digits.length === 10 && /^\+?[\d\s().\-–—]+$/.test(compact) &&
      (startedWithBarePrefix || bulkNational);
    const caret = input.selectionStart ?? raw.length;
    const { text, phone, addedPrefix } = tenNational && (finish || bulkNational)
      ? readPhone(digits, true)
      : readPhone(raw);
    if (text !== raw) {
      const count = raw.slice(0, caret).replace(/\D/g, '').length;
      const position = caret === raw.length ? text.length : digitPosition(text, count + Number(addedPrefix && caret > 0));
      input.value = text;
      input.setSelectionRange(position, position);
    }
    lastDisplay = text;
    input.setCustomValidity(raw.trim() && !phone && !tenNational ? 'Введите 10 цифр номера после +7 или 8.' : '');
    return phone;
  }
  input.addEventListener('input', event => {
    update(false, event.inputType === 'insertFromPaste' || event.inputType === 'insertReplacementText' || event.data?.length >= 10);
  });
  input.addEventListener('beforeinput', event => {
    const pos = input.selectionStart;
    replacedNumber = event.inputType.startsWith('insert') && pos === 0 && input.selectionEnd === input.value.length;
    if (!event.cancelable || pos === null || pos !== input.selectionEnd) return;
    // Backspace/Delete next to a separator should remove the adjacent digit in one press.
    const value = input.value;
    if (event.inputType === 'deleteContentBackward' && pos > 0 && /[ ()-]/.test(value[pos - 1])) {
      let left = pos - 1;
      while (left > 0 && /[ ()-]/.test(value[left])) left--;
      input.setSelectionRange(left, pos);
    } else if (event.inputType === 'deleteContentForward' && pos < value.length && /[ ()-]/.test(value[pos])) {
      let right = pos;
      while (right < value.length && /[ ()-]/.test(value[right])) right++;
      input.setSelectionRange(pos, Math.min(right + 1, value.length));
    }
  });
  input.addEventListener('change', () => update(true));
  input.addEventListener('blur', () => update(true));
  return update;
}

export function setupLeadForm(form) {
  const fields = form.elements;
  const button = form.querySelector('button[type="submit"]');
  const status = form.querySelector('#form-status');
  const fallback = form.querySelector('[data-contact-fallback]');
  const endpoint = '/domlider-demo/assets/lead-status.json';
  const unavailableMessage = 'Сейчас форма недоступна. Свяжитесь с офисом по телефону.';
  const uncertainMessage = 'Не удалось подтвердить приём заявки. Уточните её статус по телефону офиса.';
  const updatePhone = preparePhone(fields.phone);
  let sending = false;
  let lastPayload;
  let requestId;
  let ambiguous = false;
  let readiness;
  let readinessCheck;

  function showStatus(text, showPhone = false) {
    status.textContent = text;
    if (fallback) fallback.hidden = !showPhone;
  }
  function checkAvailability() {
    if (readinessCheck) return readinessCheck;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    readinessCheck = fetch(endpoint, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: controller.signal })
      .then(async response => {
        if (!response.ok) return;
        const result = await response.json();
        if (typeof result.available !== 'boolean') return;
        readiness = result.available;
        if (!readiness) {
          button.disabled = true;
          if (!sending) showStatus(unavailableMessage, true);
        }
      }).catch(() => {}).finally(() => clearTimeout(timeout));
    return readinessCheck;
  }
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        checkAvailability();
      }
    }, { rootMargin: '180px' });
    observer.observe(form);
  }
  form.addEventListener('focusin', checkAvailability, { once: true });

  const url = new URL(location.href);
  if (/^\/contacts\/?$/.test(url.pathname) && !fields.message.value) {
    const service = url.searchParams.get('service');
    if (service) fields.message.value = 'Интересует услуга «' + service.slice(0, 200) + '».';
    else if (url.hash === '#contact-form') {
      try { fields.message.value = sessionStorage.getItem('domlider-brief') || ''; } catch {}
    }
    try { sessionStorage.removeItem('domlider-brief'); } catch {}
  }
  fields.name.addEventListener('input', () => fields.name.setCustomValidity(''));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending) return;
    if (readiness === false) {
      showStatus(unavailableMessage, true);
      return;
    }
    const name = fields.name.value.trim();
    fields.name.setCustomValidity(fields.name.required && !name ? 'Укажите ваше имя.' : '');
    const phone = updatePhone(true);
    if (!form.reportValidity()) return;
    const brief = fields.estimateBrief?.value.trim() || '';
    const payload = {
      name, phone, consent: fields.consent.checked,
      message: [brief, fields.message.value.trim()].filter(Boolean).join('\n\n'),
      path: location.pathname,
      website: fields.website?.value || '',
    };
    const signature = JSON.stringify(payload);
    if (signature !== lastPayload) {
      lastPayload = signature;
      requestId = crypto.randomUUID();
      ambiguous = false;
    }
    if (ambiguous) {
      showStatus(uncertainMessage, true);
      return;
    }
    sending = true;
    button.disabled = true;
    showStatus('Отправляем заявку…');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      await checkAvailability();
      if (readiness === false) {
        showStatus(unavailableMessage, true);
        return;
      }
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...payload, requestId }), signal: controller.signal,
      });
      if (response.status === 404 || response.status === 405) {
        showStatus(unavailableMessage, true);
        return;
      }
      const result = await response.json();
      if (response.ok && result.ok === true) {
        form.reset();
        lastPayload = undefined;
        showStatus('Заявка принята. Команда «Дом Лидер» свяжется с вами.');
        form.dispatchEvent(new CustomEvent('lead:accepted', { bubbles: true }));
      } else if (result.code === 'unknown') {
        ambiguous = true;
        showStatus(uncertainMessage, true);
      } else if (result.code === 'invalid') {
        showStatus('Проверьте имя, номер телефона и текст заявки.');
      } else if (result.code === 'busy' || response.status === 429) {
        showStatus('Попробуйте отправить заявку чуть позже.', true);
      } else {
        showStatus(unavailableMessage, true);
      }
    } catch {
      ambiguous = true;
      showStatus(uncertainMessage, true);
    } finally {
      clearTimeout(timeout);
      sending = false;
      button.disabled = readiness === false;
    }
  });
}
