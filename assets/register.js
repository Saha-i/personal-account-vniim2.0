(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const registerForm = $('registerForm');
  const loginForm = $('loginForm');
  const formTitle = $('formTitle');
  const switchNote = $('switchNote');

  const innInput = $('inn');
  const findBtn = $('find');
  const innError = $('innError');
  const innOk = $('innOk');
  const demoBox = $('demo');

  const nameInput = $('name');
  const kppInput = $('kpp');
  const ogrnInput = $('ogrn');
  const kppLabel = $('kppLabel');
  const ogrnLabel = $('ogrnLabel');

  const phoneInput = $('phone');
  const phoneBlock = $('phoneBlock');
  const phoneHint = $('phoneHint');

  const emailInput = $('email');
  const passwordInput = $('password');
  const confirmInput = $('confirmPassword');
  const consentInput = $('consent');
  const msg = $('msg');

  const mchdNumberInput = $('mchdNumber');
  const mchdDateInput = $('mchdDate');
  const mchdCenterInput = $('mchdCenter');
  const powerFileInput = $('powerFile');
  const powerFileError = $('powerFileError');
  const powerFileHint = $('powerFileHint');
  const POWER_HINT = powerFileHint.textContent;

  let filledInn = '';
  let selectedPdf = null;

  // зелёная рамка — поле заполнено автоматически
  function markAuto(input, on) {
    input.classList.toggle('is-valid', Boolean(on));
  }

  // ИНН

  const isValidInn = Store.isValidInn;

  function clearCompany() {
    nameInput.value = '';
    kppInput.value = '';
    ogrnInput.value = '';
    [nameInput, kppInput, ogrnInput].forEach((input) => markAuto(input, false));
    innOk.hidden = true;
    innOk.textContent = '';
    filledInn = '';
    innInput.classList.remove('is-valid');
  }

  function applyCompany(company) {
    const isEntrepreneur = company.kind === 'entrepreneur' || company.inn.length === 12;

    nameInput.value = company.name;
    kppInput.value = company.kpp || '';
    ogrnInput.value = company.ogrn;
    markAuto(nameInput, true);
    markAuto(kppInput, Boolean(company.kpp));
    markAuto(ogrnInput, true);
    kppLabel.textContent = isEntrepreneur ? 'КПП (у ИП нет)' : 'КПП';
    ogrnLabel.textContent = isEntrepreneur ? 'ОГРНИП' : 'ОГРН';

    filledInn = company.inn;
    innInput.classList.remove('is-invalid');
    innInput.classList.add('is-valid');

    innOk.hidden = false;
    innOk.textContent = 'Найдено: ' + company.fullName + '. Адрес: ' + company.address;

    phoneBlock.classList.add('need-phone');
    phoneHint.textContent = 'Телефон заполните сами — поле осталось свободным.';
    scrollToBlock(phoneBlock);
  }

  function scrollToBlock(el) {
    if (el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function showInnError(text) {
    innError.textContent = text;
    innInput.classList.add('is-invalid');
    innInput.classList.remove('is-valid');
  }

  function fillByInn() {
    const inn = innInput.value.replace(/\D/g, '');
    innInput.value = inn;
    innError.textContent = '';
    innInput.classList.remove('is-invalid');

    if (!inn) {
      showInnError('Введите ИНН организации или ИП.');
      innInput.focus();
      return;
    }
    if (inn === filledInn) {
      scrollToBlock(phoneBlock);
      return;
    }

    const result = Store.companyByInn(inn);
    if (!result.ok) {
      showInnError(result.error);
      if (result.demoInns) renderDemo(result.demoInns);
      return;
    }
    applyCompany(result.company);
  }

  function renderDemo(list) {
    if (!Array.isArray(list) || !list.length) return;
    demoBox.innerHTML = '';

    const label = document.createElement('span');
    label.className = 'small text-muted';
    label.textContent = 'Демо-ИНН:';
    demoBox.appendChild(label);

    list.forEach((item) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'btn btn-sm btn-outline-secondary rounded-pill';
      chip.textContent = item.inn;
      chip.title = item.name;
      chip.addEventListener('click', () => {
        innInput.value = item.inn;
        clearCompany();
        fillByInn();
      });
      demoBox.appendChild(chip);
    });
  }

  // телефон

  function formatPhone(raw) {
    let d = String(raw).replace(/\D/g, '');
    if (!d) return '';
    if (d[0] === '8') d = '7' + d.slice(1);
    if (d[0] !== '7') d = '7' + d;
    d = d.slice(0, 11);
    const rest = d.slice(1);
    let out = '+7';
    if (rest.length) out += ' (' + rest.slice(0, 3);
    if (rest.length >= 3) out += ')';
    if (rest.length > 3) out += ' ' + rest.slice(3, 6);
    if (rest.length > 6) out += '-' + rest.slice(6, 8);
    if (rest.length > 8) out += '-' + rest.slice(8, 10);
    return out;
  }

  // валидация формы

  // Зелёным подсвечиваются только автозаполненные поля, поэтому здесь — лишь красная рамка
  function setInvalid(input, invalid) {
    input.classList.toggle('is-invalid', invalid);
    if (invalid) input.classList.remove('is-valid');
  }

  function showMsg(el, text, type) {
    el.innerHTML = '';
    if (!text) return;
    const box = document.createElement('div');
    box.className = 'alert alert-' + type + ' mb-0';
    box.textContent = text;
    el.appendChild(box);
  }

  // события

  innInput.addEventListener('input', () => {
    const digits = innInput.value.replace(/\D/g, '').slice(0, 12);
    if (innInput.value !== digits) innInput.value = digits;
    innError.textContent = '';
    innInput.classList.remove('is-invalid');
    if (filledInn && digits !== filledInn) clearCompany();
  });

  innInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      fillByInn();
    }
  });

  findBtn.addEventListener('click', fillByInn);

  phoneInput.addEventListener('input', () => {
    const pos = phoneInput.selectionStart === phoneInput.value.length;
    phoneInput.value = formatPhone(phoneInput.value);
    if (pos) phoneInput.setSelectionRange(phoneInput.value.length, phoneInput.value.length);

    const digits = phoneInput.value.replace(/\D/g, '');
    setInvalid(phoneInput, false);
    if (digits.length === 11) {
      phoneBlock.classList.remove('need-phone');
      phoneHint.textContent = 'Телефон сохранён — по нему свяжутся по заявке.';
    } else {
      phoneHint.textContent = 'Номер нужен полностью: +7 (999) 123-45-67.';
    }
  });

  phoneInput.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && /[^\d]$/.test(phoneInput.value)) {
      e.preventDefault();
      phoneInput.value = formatPhone(phoneInput.value.replace(/[^\d]$/, ''));
    }
  });

  // МЧД и доверенность

  [mchdNumberInput, mchdDateInput, mchdCenterInput].forEach((input) => {
    input.addEventListener('input', () => input.classList.remove('is-invalid'));
  });

  function todayIso() {
    const now = new Date();
    return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  }
  mchdDateInput.max = todayIso();

  function setPowerError(text) {
    powerFileError.textContent = text || '';
    powerFileInput.classList.toggle('is-invalid', Boolean(text));
  }

  powerFileInput.addEventListener('change', async () => {
    selectedPdf = null;
    setPowerError('');
    powerFileHint.className = 'form-text';
    powerFileHint.textContent = POWER_HINT;

    const file = powerFileInput.files && powerFileInput.files[0];
    if (!file) return;

    const check = await Store.checkPdf(file);
    if (powerFileInput.files[0] !== file) return;
    if (!check.ok) {
      setPowerError(check.error);
      return;
    }
    selectedPdf = file;
    powerFileHint.className = 'form-text text-success';
    powerFileHint.textContent = 'Прикреплено: ' + file.name + ' (' + Math.max(1, Math.round(file.size / 1024)) + ' КБ)';
  });

  // все три поля МЧД заполняются вместе
  function validateMchd(invalid) {
    const number = mchdNumberInput.value.trim();
    const date = mchdDateInput.value;
    const center = mchdCenterInput.value.trim();
    [mchdNumberInput, mchdDateInput, mchdCenterInput].forEach((input) => setInvalid(input, false));
    if (!number && !date && !center) return;
    if (!number) invalid(mchdNumberInput);
    if (!date || date > todayIso() || date < '2000-01-01') invalid(mchdDateInput);
    if (!center) invalid(mchdCenterInput);
  }

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showMsg(msg, '', '');

    const email = emailInput.value.trim();
    const password = passwordInput.value;
    const confirm = confirmInput.value;
    const phoneDigits = phoneInput.value.replace(/\D/g, '');
    const personNameInput = $('personName');
    const positionInput = $('position');

    let firstInvalid = null;
    const invalid = (input) => {
      setInvalid(input, true);
      if (!firstInvalid) firstInvalid = input;
    };

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) invalid(emailInput);
    else setInvalid(emailInput, false);

    if (password.length < 8) invalid(passwordInput);
    else setInvalid(passwordInput, false);

    if (confirm !== password || !confirm) invalid(confirmInput);
    else setInvalid(confirmInput, false);

    const innDigits = innInput.value.replace(/\D/g, '');
    if (!isValidInn(innDigits)) {
      invalid(innInput);
      showInnError('ИНН должен содержать 10 или 12 цифр и проходить проверку контрольного числа.');
    } else if (!nameInput.value) {
      invalid(innInput);
      showInnError('Нажмите «Заполнить», чтобы подтянуть данные организации по ИНН.');
    }

    if (phoneDigits.length !== 11) invalid(phoneInput);

    if (personNameInput.value.trim().length < 3) invalid(personNameInput);
    else setInvalid(personNameInput, false);

    if (positionInput.value.trim().length < 2) invalid(positionInput);
    else setInvalid(positionInput, false);

    validateMchd(invalid);
    if (powerFileInput.classList.contains('is-invalid')) invalid(powerFileInput);

    if (!consentInput.checked) {
      showMsg(msg, 'Нужно согласие на обработку персональных данных.', 'danger');
      if (!firstInvalid) firstInvalid = consentInput;
    }

    if (firstInvalid) {
      if (!msg.firstChild) showMsg(msg, 'Проверьте выделенные поля.', 'danger');
      firstInvalid.focus();
      return;
    }

    const result = await Store.register({
      email,
      password,
      inn: innDigits,
      phone: phoneInput.value,
      personName: personNameInput.value,
      position: positionInput.value,
      mchdNumber: mchdNumberInput.value,
      mchdDate: mchdDateInput.value,
      mchdCenter: mchdCenterInput.value,
      consent: consentInput.checked
    });
    if (!result.ok) {
      showMsg(msg, result.error, 'danger');
      if (result.field && $(result.field)) {
        setInvalid($(result.field), true);
        $(result.field).focus();
      }
      if (result.demoInns) renderDemo(result.demoInns);
      return;
    }

    if (selectedPdf) {
      const submitBtn = $('submitBtn');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Сохраняю доверенность…';
      const saved = await Store.savePowerFile(selectedPdf);
      if (!saved.ok) {
        try {
          sessionStorage.setItem('poverka.notice', 'Аккаунт создан, но файл доверенности не сохранился: ' +
            saved.error + ' Прикрепите его ещё раз в карточке организации.');
        } catch { /* без уведомления */ }
      }
    }

    window.location.href = 'main.html';
  });

  // вход

  function showLogin(show) {
    registerForm.hidden = show;
    loginForm.hidden = !show;
    switchNote.hidden = show;
    formTitle.textContent = show ? 'Вход в личный кабинет' : 'Регистрация организации';
    showMsg(msg, '', '');
    showMsg($('loginMsg'), '', '');
    if (show) $('loginEmail').focus();
    else innInput.focus();
  }

  $('toLogin').addEventListener('click', () => showLogin(true));
  $('toRegister').addEventListener('click', () => showLogin(false));

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const loginMsg = $('loginMsg');
    showMsg(loginMsg, '', '');

    const email = $('loginEmail').value.trim();
    const password = $('loginPassword').value;

    if (!email || !password) {
      showMsg(loginMsg, 'Укажите почту и пароль.', 'danger');
      return;
    }

    const result = await Store.login(email, password);
    if (!result.ok) {
      showMsg(loginMsg, result.error, 'danger');
      return;
    }
    window.location.href = 'main.html';
  });

  /*  старт  */

  renderDemo(Store.demoCompanies());
})();
