(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const formPanel = $('formPanel');
  const ordersPanel = $('ordersPanel');
  const tabForm = $('tabForm');
  const tabOrders = $('tabOrders');

  const itemsList = $('itemsList');
  const itemsSummary = $('itemsSummary');
  const rowTemplate = $('itemRow');
  const itemsMsg = $('itemsMsg');
  const orderMsg = $('orderMsg');
  const ordersList = $('ordersList');

  const WORK_TYPES = { poverka: 'Поверка', kalibrovka: 'Калибровка' };
  const REQUEST_TYPES = { once: 'Разовые работы', contract: 'Договор', offer: 'Коммерческое предложение' };
  const TRANSFER_TYPES = { pickup: 'В филиалах', transport: 'На территория ВНИИМ', onsite: 'Выезд исполнителя' };
  const URGENCY = { normal: 'обычная', 1: '1 день', 2: '2 дня', 4: '4 дня', 10: '10 дней' };
  const STATUS = { new: 'Новая', in_progress: 'В работе', done: 'Выполнена', cancelled: 'Отменена' };

  const MAX_SERIALS = Store.maxSerials;
  const SERIAL_HINT = 'по одному, до ' + MAX_SERIALS + ' на позицию';

  let services = { areas: [], methods: [] };

  const AREA_HINTS = [
    ['система автоматизированная', 'systems'], ['аиис', 'systems'], ['измерительная система', 'systems'], ['измерительный канал', 'systems'],
    ['комплекс', 'systems'], ['программно-техническ', 'systems'], ['измерительный комплекс', 'systems'],
    ['частотомер', 'time-frequency'], ['стандарт частоты', 'time-frequency'], ['счётчик импульсов', 'time-frequency'], ['таймер', 'time-frequency'],
    ['тонометр', 'medical'], ['глюкометр', 'medical'], ['пульсоксиметр', 'medical'], ['медицинск', 'medical'],
    ['шумомер', 'acoustic'], ['виброметр', 'acoustic'], ['вибростенд', 'acoustic'], ['акустическ', 'acoustic'], ['ультразвуков', 'acoustic'],
    ['дозиметр', 'ionizing'], ['радиометр', 'ionizing'], ['спектрометр излучени', 'ionizing'], ['рентген', 'ionizing'],
    ['манометр', 'pressure'], ['дифманометр', 'pressure'], ['напоромер', 'pressure'], ['барометр', 'pressure'],
    ['давлен', 'pressure'], ['вакуум', 'pressure'], ['калибратор давления', 'pressure'],
    ['счётчик', 'flow'], ['счетчик', 'flow'], ['расходомер', 'flow'], ['уровнемер', 'flow'], ['ротаметр', 'flow'],
    ['мерник', 'flow'], ['топливораздаточн', 'flow'], ['колонка', 'flow'],
    ['термометр', 'thermophysics'], ['пирометр', 'thermophysics'], ['термопар', 'thermophysics'], ['термопреобразовател', 'thermophysics'],
    ['терморегулятор', 'thermophysics'], ['калориметр', 'thermophysics'], ['термостат', 'thermophysics'],
    ['нивелир', 'geometry'], ['тахеометр', 'geometry'], ['штанген', 'geometry'], ['микрометр', 'geometry'], ['дальномер', 'geometry'],
    ['линейка', 'geometry'], ['рулетк', 'geometry'], ['угломер', 'geometry'], ['профилометр', 'geometry'], ['шероховат', 'geometry'],
    ['координатно-измерительн', 'geometry'],
    ['весы', 'mechanics'], ['гир', 'mechanics'], ['динамометр', 'mechanics'], ['твёрдомер', 'mechanics'], ['твердомер', 'mechanics'],
    ['моментомер', 'mechanics'], ['плотномер', 'mechanics'], ['пресс', 'mechanics'],
    ['мультиметр', 'electrical'], ['ваттметр', 'electrical'], ['амперметр', 'electrical'], ['вольтметр', 'electrical'], ['омметр', 'electrical'],
    ['трансформатор тока', 'electrical'], ['трансформатор напряжения', 'electrical'], ['шунт', 'electrical'], ['тесламетр', 'electrical'],
    ['магазин сопротивлен', 'electrical'], ['анализатор качества электроэнергии', 'electrical'],
    ['люксметр', 'optical'], ['яркомер', 'optical'], ['пламенный', 'physicochemical'], ['фотометр', 'optical'], ['спектрофотометр', 'optical'],
    ['рефрактометр', 'optical'], ['поляриметр', 'optical'], ['колориметр', 'optical'], ['микроскоп', 'optical'],
    ['газоанализатор', 'physicochemical'], ['хроматограф', 'physicochemical'], ['ph-метр', 'physicochemical'], ['влагомер', 'physicochemical'],
    ['титратор', 'physicochemical'], ['кондуктометр', 'physicochemical'], ['солемер', 'physicochemical'], ['анализатор жидкости', 'physicochemical']
  ];

  function guessArea(name) {
    const text = String(name || '').toLowerCase();
    const hit = AREA_HINTS.find(([keyword]) => text.includes(keyword));
    return hit ? hit[1] : '';
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function showMsg(container, text, type) {
    container.innerHTML = '';
    if (!text) return null;
    const box = el('div', 'alert alert-' + type + ' mb-0', text);
    container.appendChild(box);
    return box;
  }

  // Зелёная рамка (.is-valid Bootstrap) — поле заполнено автоматически
  function markAuto(input, on) {
    input.classList.toggle('is-valid', Boolean(on));
  }

  const money = (value) => Number(value || 0).toLocaleString('ru-RU') + ' ₽';

  function formatDateTime(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('ru-RU', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }

  function formatDate(isoDate) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ''));
    return m ? m[3] + '.' + m[2] + '.' + m[1] : '';
  }

  function formatPhoneDisplay(value) {
    const d = String(value || '').replace(/\D/g, '');
    if (d.length !== 11) return value || '—';
    return '+7 (' + d.slice(1, 4) + ') ' + d.slice(4, 7) + '-' + d.slice(7, 9) + '-' + d.slice(9, 11);
  }

  // маска ввода телефона, как на странице регистрации
  function formatPhoneInput(raw) {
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

  async function fetchArshin(number) {
    if (!/^https?:$/.test(location.protocol)) return null;
    try {
      const res = await fetch('/api/arshin?number=' + encodeURIComponent(number), {
        headers: { Accept: 'application/json' }
      });
      const data = await res.json().catch(() => ({}));
      return { status: res.status, data };
    } catch {
      return null;
    }
  }

  /* ---------- организация ---------- */

  let powerUrl = '';

  function renderOrg(user) {
    const isIp = user.kind === 'entrepreneur' || String(user.inn).length === 12;
    $('topOrgName').textContent = user.name;
    $('orgName').textContent = user.name;
    $('orgKind').textContent = isIp
      ? 'Индивидуальный предприниматель'
      : 'Юридическое лицо · ' + (user.address || '');
    $('orgInn').textContent = user.inn;
    $('orgKpp').textContent = user.kpp || '—';
    $('orgOgrn').textContent = user.ogrn || '—';
    $('orgPerson').textContent = user.personName || '—';
    $('orgPosition').textContent = user.position || '—';
    $('orgPhone').textContent = formatPhoneDisplay(user.phone);
    $('orgEmail').textContent = user.email;

    // МЧД (до версии 15 — одной строкой в поле authority)
    if (user.mchdNumber) {
      $('orgMchd').textContent = '№ ' + user.mchdNumber + (user.mchdDate ? ' от ' + formatDate(user.mchdDate) : '');
    } else {
      $('orgMchd').textContent = user.authority || '—';
    }
    $('orgMchdCenterRow').hidden = !user.mchdCenter;
    $('orgMchdCenter').textContent = user.mchdCenter || '—';

    renderPowerFile(user);
  }

  async function renderPowerFile(user) {
    const box = $('orgPowerFile');
    box.innerHTML = '';
    $('powerFileBtn').textContent = user.powerFile ? 'Заменить PDF' : 'Прикрепить PDF';
    if (powerUrl) {
      URL.revokeObjectURL(powerUrl);
      powerUrl = '';
    }
    if (!user.powerFile) {
      box.textContent = '—';
      return;
    }

    box.textContent = user.powerFile.name;
    const record = await Store.powerFile();
    if (!record) {
      box.textContent = user.powerFile.name + ' (файл недоступен в этом браузере)';
      return;
    }
    powerUrl = URL.createObjectURL(record.blob);
    const link = el('a', 'brand', record.name);
    link.href = powerUrl;
    link.target = '_blank';
    link.rel = 'noopener';
    link.title = 'Открыть доверенность, ' + Math.max(1, Math.round(record.size / 1024)) + ' КБ';
    box.innerHTML = '';
    box.appendChild(link);
  }

  $('powerFileInput').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    const msgBox = $('powerFileMsg');
    if (!file) return;
    msgBox.className = 'small mt-1 text-muted';
    msgBox.textContent = 'Сохраняю…';
    const result = await Store.savePowerFile(file);
    e.target.value = '';
    if (!result.ok) {
      msgBox.className = 'small mt-1 text-danger';
      msgBox.textContent = result.error;
      return;
    }
    msgBox.className = 'small mt-1 text-success';
    msgBox.textContent = 'Доверенность сохранена.';
    const me = Store.me();
    if (me) renderPowerFile(me);
  });

  /*  карточки СИ  */

  function fillAreaSelect(select) {
    select.appendChild(new Option('—', ''));
    services.areas.forEach((area) => select.appendChild(new Option(area.title, area.id)));
  }

  function cards() {
    return [...itemsList.querySelectorAll('.item-card')];
  }

  function serialInputs(card) {
    return [...card.querySelectorAll('.serial-input')];
  }

  function cardSerials(card) {
    return serialInputs(card).map((input) => input.value.trim()).filter(Boolean);
  }

  function cardPrice(card) {
    return Store.priceFor(card.querySelector('.item-area').value, card.querySelector('.item-service').value);
  }

  function renumber() {
    cards().forEach((card, i) => {
      card.querySelector('.row-num').textContent = i + 1;
    });
    updateSummary();
  }

  function updateSummary() {
    const list = cards();
    const count = list.reduce((sum, card) => sum + cardSerials(card).length, 0);
    const total = list.reduce((sum, card) => sum + cardSerials(card).length * cardPrice(card), 0);
    itemsSummary.textContent = list.length
      ? list.length + ' поз. · ' + count + ' СИ · ' + money(total)
      : '0 позиций';
    const selectAll = $('selectAll');
    const checked = itemsList.querySelectorAll('.row-select:checked').length;
    selectAll.checked = list.length > 0 && checked === list.length;
    selectAll.indeterminate = checked > 0 && checked < list.length;
  }

  function syncHead(card) {
    const name = card.querySelector('.item-name').value.trim();
    const type = card.querySelector('.item-type').value.trim();
    card.querySelector('.item-head-name').textContent = (name + (name && type ? ' ' : '') + type).slice(0, 90);
  }

  // Тип СИ выбран: подтянулся из Аршина по рег. номеру или введён вручную
  function typeChosen(card) {
    return card.querySelector('.item-type').value.trim().length > 0 ||
      card.querySelector('.item-name').value.trim().length >= 2;
  }

  function updatePrice(card) {
    const price = cardPrice(card);
    const priceInput = card.querySelector('.item-price');
    priceInput.value = price ? price.toLocaleString('ru-RU') : 'по согласованию';
    markAuto(priceInput, price > 0);

    const count = cardSerials(card).length;
    card.querySelector('.item-total').textContent = count
      ? count + ' СИ × ' + money(price) + ' = ' + money(count * price)
      : '—';
  }

  function updateSerialControls(card) {
    const inputs = serialInputs(card);
    const filled = cardSerials(card).length;
    const full = inputs.length >= MAX_SERIALS;

    card.querySelector('.serial-counter').textContent = inputs.length ? filled + ' из ' + MAX_SERIALS : '';
    card.querySelector('.add-serial').disabled = full;
    card.querySelector('.add-serial-hint').textContent = full
      ? 'Это предел — ' + MAX_SERIALS + ' номеров. Для остальных СИ этого типа добавьте ещё одну позицию.'
      : SERIAL_HINT;

    inputs.forEach((input, i) => {
      const cell = input.closest('.serial-cell');
      cell.querySelector('.serial-idx').textContent = i + 1;
      cell.querySelector('.serial-remove').hidden = inputs.length === 1;
      input.setAttribute('aria-label', 'Заводской номер ' + (i + 1));
    });

    updatePrice(card);
    updateSummary();
  }

  function syncSerials(card) {
    const ready = typeChosen(card) || cardSerials(card).length > 0;
    card.querySelector('.serials-hint').hidden = ready;
    card.querySelector('.serials-box').hidden = !ready;
    if (ready && !serialInputs(card).length) addSerialInput(card, false);
    updateSerialControls(card);
  }

  function clearSerialNote(card) {
    const note = card.querySelector('.serial-note');
    note.hidden = true;
    note.textContent = '';
  }

  function addSerialInput(card, focus) {
    if (serialInputs(card).length >= MAX_SERIALS) return null;

    const cell = el('div', 'col-12 col-sm-6 col-lg-4 col-xl-3 serial-cell');
    const group = el('div', 'input-group input-group-sm');
    const idx = el('span', 'input-group-text serial-idx', '');
    const input = el('input', 'form-control serial-input');
    input.type = 'text';
    input.maxLength = 60;
    input.placeholder = 'Заводской №';
    input.autocomplete = 'off';
    const remove = el('button', 'btn btn-outline-secondary serial-remove', '×');
    remove.type = 'button';
    remove.setAttribute('aria-label', 'Удалить заводской номер');
    group.append(idx, input, remove);
    cell.appendChild(group);
    card.querySelector('.serials').appendChild(cell);

    input.addEventListener('input', () => {
      input.classList.remove('is-invalid');
      clearSerialNote(card);
      updateSerialControls(card);
    });

    // Enter — следующий номер, а не отправка заявки
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const inputs = serialInputs(card);
      const next = inputs[inputs.indexOf(input) + 1];
      if (next) next.focus();
      else if (input.value.trim()) addSerialInput(card, true);
    });

    // вставка столбца номеров из Excel или списка
    input.addEventListener('paste', (event) => {
      const text = (event.clipboardData || window.clipboardData).getData('text');
      if (!text || !/[\r\n\t;]/.test(text.trim())) return;
      event.preventDefault();
      pasteSerials(card, input, text);
    });

    remove.addEventListener('click', () => {
      const inputs = serialInputs(card);
      const index = inputs.indexOf(input);
      cell.remove();
      clearSerialNote(card);
      updateSerialControls(card);
      const rest = serialInputs(card);
      if (rest.length) rest[Math.min(index, rest.length - 1)].focus();
    });

    updateSerialControls(card);
    if (focus) input.focus();
    return input;
  }

  function pasteSerials(card, startInput, text) {
    const values = text.split(/[\r\n\t;]+/).map((value) => value.trim()).filter(Boolean);
    let index = serialInputs(card).indexOf(startInput);
    let skipped = 0;

    values.forEach((value) => {
      if (index >= MAX_SERIALS) {
        skipped += 1;
        return;
      }
      let inputs = serialInputs(card);
      if (index >= inputs.length) {
        addSerialInput(card, false);
        inputs = serialInputs(card);
      }
      inputs[index].value = value.slice(0, 60);
      inputs[index].classList.remove('is-invalid');
      index += 1;
    });

    const note = card.querySelector('.serial-note');
    if (skipped) {
      note.hidden = false;
      note.textContent = 'Не поместилось номеров: ' + skipped + '. На позицию — не больше ' + MAX_SERIALS +
        ', для остальных добавьте ещё одну позицию.';
    } else {
      clearSerialNote(card);
    }
    updateSerialControls(card);
  }

  function addRow(focus) {
    const card = rowTemplate.content.firstElementChild.cloneNode(true);
    fillAreaSelect(card.querySelector('.item-area'));
    card.querySelector('.item-service').value = $('workType').value;
    itemsList.appendChild(card);
    renumber();

    const regInput = card.querySelector('.item-reg');
    regInput.addEventListener('input', () => {
      const digits = regInput.value.replace(/\D/g, '').slice(0, 7);
      regInput.value = digits.length > 5 ? digits.slice(0, 5) + '-' + digits.slice(5) : digits;
      if (/^\d{5}-\d{2}$/.test(regInput.value)) lookupRow(card);
      else {
        card.dataset.lookup = '';
        const note = card.querySelector('.reg-note');
        note.hidden = true;
        regInput.classList.remove('is-valid', 'is-invalid');
      }
    });

    const nameInput = card.querySelector('.item-name');
    const typeInput = card.querySelector('.item-type');
    const manufacturerInput = card.querySelector('.item-manufacturer');
    const areaSelect = card.querySelector('.item-area');

    nameInput.addEventListener('input', () => {
      nameInput.classList.remove('is-invalid');
      markAuto(nameInput, false);
      syncHead(card);
      syncSerials(card);
    });
    typeInput.addEventListener('input', () => {
      markAuto(typeInput, false);
      syncHead(card);
      syncSerials(card);
    });
    manufacturerInput.addEventListener('input', () => markAuto(manufacturerInput, false));
    areaSelect.addEventListener('change', () => {
      markAuto(areaSelect, false);
      updateSerialControls(card);
    });
    card.querySelector('.item-service').addEventListener('change', () => updateSerialControls(card));
    card.querySelector('.item-transfer').addEventListener('change', () => syncItemTransport(card));
    ['.item-transport-company', '.item-transport-edo', '.item-transport-delivery', '.item-transport-pickup'].forEach((selector) => {
      const input = card.querySelector(selector);
      input.addEventListener('input', () => input.classList.remove('is-invalid'));
    });

    card.querySelector('.add-serial').addEventListener('click', () => {
      const inputs = serialInputs(card);
      const empty = inputs.find((input) => !input.value.trim());
      if (empty) {
        empty.focus();
        return;
      }
      addSerialInput(card, true);
    });

    const toggle = card.querySelector('.toggle-extra');
    toggle.addEventListener('click', () => {
      const extra = card.querySelector('.item-extra');
      extra.hidden = !extra.hidden;
      toggle.textContent = extra.hidden ? 'Дополнительно' : 'Свернуть';
      toggle.setAttribute('aria-expanded', String(!extra.hidden));
    });

    card.querySelector('.remove-row').addEventListener('click', () => {
      card.remove();
      if (!cards().length) addRow(false);
      renumber();
    });

    card.querySelector('.row-select').addEventListener('change', updateSummary);

    syncSerials(card);
    syncItemTransport(card);
    if (focus) regInput.focus();
    return card;
  }

  async function lookupRow(card) {
    const input = card.querySelector('.item-reg');
    const note = card.querySelector('.reg-note');
    const value = input.value.trim();
    if (!/^\d{5}-\d{2}$/.test(value)) return;

    const token = String(Date.now()) + Math.random();
    card.dataset.lookup = token;

    note.hidden = false;
    note.className = 'form-text text-muted reg-note';
    note.textContent = 'Ищу в ФГИС «Аршин»…';

    const result = await fetchArshin(value);
    if (card.dataset.lookup !== token || !card.isConnected) return;

    if (result && result.status === 200 && result.data.item) {
      applyItemToRow(card, result.data.item, 'ФГИС «Аршин»');
      return;
    }
    if (result && result.status === 404) {
      input.classList.remove('is-valid');
      input.classList.add('is-invalid');
      note.className = 'form-text text-danger reg-note';
      note.textContent = result.data.error || 'Номер не найден в реестре.';
      return;
    }

    const demo = Store.approvedType(value);
    if (demo) {
      applyItemToRow(card, demo, 'офлайн-копия Аршина');
      return;
    }
    note.className = 'form-text text-danger reg-note';
    note.textContent = 'Сервер не запущен — данные по номеру недоступны. Заполните наименование и тип вручную.';
  }

  function applyItemToRow(card, item, source) {
    const name = item.name || item.title || '';
    const type = item.type || item.notation || '';
    const regInput = card.querySelector('.item-reg');
    const nameInput = card.querySelector('.item-name');
    const typeInput = card.querySelector('.item-type');
    const manufacturerInput = card.querySelector('.item-manufacturer');
    const areaSelect = card.querySelector('.item-area');

    nameInput.value = name;
    nameInput.classList.remove('is-invalid');
    markAuto(nameInput, Boolean(name));
    typeInput.value = type;
    markAuto(typeInput, Boolean(type));
    if (item.manufacturer) {
      manufacturerInput.value = item.manufacturer;
      markAuto(manufacturerInput, true);
    }

    const guess = item.areaId || guessArea(name);
    if (guess) {
      areaSelect.value = guess;
      markAuto(areaSelect, true);
    }

    regInput.classList.remove('is-invalid');
    regInput.classList.add('is-valid');
    syncHead(card);
    syncSerials(card);

    const note = card.querySelector('.reg-note');
    note.hidden = false;
    note.className = 'form-text text-success reg-note';
    note.textContent = source + (item.mpi ? ' · МПИ ' + item.mpi : '') +
      (guess ? ' · область по наименованию' : ' · область выберите вручную');

    // рег. номер найден — курсор сразу в первый заводской номер
    if (document.activeElement === regInput) {
      const firstEmpty = serialInputs(card).find((input) => !input.value.trim());
      if (firstEmpty) firstEmpty.focus();
    }
  }

  function collectItems() {
    return cards()
      .map((card) => ({
        name: card.querySelector('.item-name').value.trim(),
        type: card.querySelector('.item-type').value.trim(),
        modification: card.querySelector('.item-mod').value.trim(),
        qtySets: card.querySelector('.item-sets').value,
        serials: cardSerials(card),
        service: card.querySelector('.item-service').value,
        year: card.querySelector('.item-year').value.trim(),
        regNumber: card.querySelector('.item-reg').value.trim(),
        areaId: card.querySelector('.item-area').value,
        accuracyClass: card.querySelector('.item-class').value.trim(),
        range: card.querySelector('.item-range').value.trim(),
        completeness: card.querySelector('.item-completeness').value.trim(),
        verificationType: card.querySelector('.item-vtype').value,
        etalon: card.querySelector('.item-etalon').checked,
        attested: card.querySelector('.item-attested').checked,
        transferMethod: card.querySelector('.item-transfer').value,
        transport: {
          company: card.querySelector('.item-transport-company').value.trim(),
          deliveryDate: card.querySelector('.item-transport-delivery').value,
          pickupDate: card.querySelector('.item-transport-pickup').value,
          edoId: card.querySelector('.item-transport-edo').value.trim()
        },
        urgency: card.querySelector('.item-urgency').value,
        manufacturer: card.querySelector('.item-manufacturer').value.trim()
      }))
      .filter((item) => item.name || item.serials.length || item.regNumber);
  }

  /* ---------- транспортная компания: своя для каждой позиции ---------- */

  // блок транспорта показывается для позиции со способом «На территория ВНИИМ»
  function syncItemTransport(card) {
    const isTransport = card.querySelector('.item-transfer').value === 'transport';
    card.querySelector('.item-transport').hidden = !isTransport;
  }

  /*  приложение к договору (Word)  */

  function saveBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function downloadAnnex(order) {
    let customer = order.customer;
    if (!customer) {
      // заявки до версии 15 — реквизиты из текущего профиля
      const me = Store.me() || {};
      customer = {
        name: me.name, fullName: me.fullName || me.name, kind: me.kind, inn: me.inn, kpp: me.kpp, ogrn: me.ogrn,
        address: me.address, personName: me.personName, position: me.position,
        mchdNumber: me.mchdNumber, mchdDate: me.mchdDate, mchdCenter: me.mchdCenter
      };
    }
    const blob = Docx.contractAnnex(Object.assign({}, order, {
      customer,
      contactPhone: order.contactPhone || (Store.me() || {}).phone || ''
    }), EXECUTOR);
    saveBlob(blob, 'Приложение к договору ' + order.number + '.docx');
  }

  function annexButton(order, className) {
    const button = el('button', className || 'btn btn-outline-primary btn-sm', 'Приложение к договору (Word)');
    button.type = 'button';
    button.addEventListener('click', () => downloadAnnex(order));
    return button;
  }

  /*  заявки  */

  function itemServices(item) {
    const list = [];
    if (item.verificationType === 'primary') list.push('первичная');
    if (item.etalon) list.push('эталон + протокол');
    if (item.attested) list.push('аттестовано');
    if (item.transferMethod && item.transferMethod !== 'pickup') list.push(TRANSFER_TYPES[item.transferMethod]);
    if (item.urgency && item.urgency !== 'normal') list.push('срочно: ' + URGENCY[item.urgency]);
    return list;
  }

  function renderOrders(orders) {
    ordersList.innerHTML = '';
    $('ordersCount').textContent = orders.length ? '· ' + orders.length : '';
    $('tabOrdersCount').textContent = orders.length ? '(' + orders.length + ')' : '';

    if (!orders.length) {
      ordersList.appendChild(el('div', 'alert alert-light border text-center small mb-0', 'Заявок пока нет. Заполните форму.'));
      return;
    }

    orders.forEach((order) => {
      const card = el('div', 'border rounded-3 p-3 mb-3');

      const top = el('div', 'd-flex justify-content-between align-items-start gap-2');
      const head = el('div');
      head.appendChild(el('div', 'fw-semibold small', 'Заявка ' + order.number));
      head.appendChild(el('div', 'text-muted small', formatDateTime(order.createdAt)));
      top.appendChild(head);
      top.appendChild(el('span', 'badge rounded-pill badge-brand', STATUS[order.status] || order.status));
      card.appendChild(top);

      const contacts = [order.contactName, order.contactPhone ? formatPhoneDisplay(order.contactPhone) : '', order.contactEmail]
        .filter(Boolean).join(' · ');
      card.appendChild(el('div', 'text-muted small mt-1',
        (WORK_TYPES[order.workType] || 'Поверка') + ' · ' + (REQUEST_TYPES[order.requestType] || 'Разовые работы') +
        (contacts ? ' · ' + contacts : '')));

      const list = el('div', 'mt-2');
      (order.items || []).forEach((item, index) => {
        const block = el('div', 'border-top pt-2 mt-2');
        const title = (index + 1) + '. ' + item.name + (item.type ? ' ' + item.type : '');
        block.appendChild(el('div', 'small fw-semibold text-break', title));

        const details = [];
        if (item.regNumber) details.push('рег. № ' + item.regNumber);
        if (item.qtySets) details.push(item.qtySets + ' наб.');
        if (details.length) block.appendChild(el('div', 'text-muted small', details.join(' · ')));

        if (item.serials.length) {
          block.appendChild(el('div', 'text-muted small text-break', 'Зав. №: ' + item.serials.join(', ')));
        } else if (Number(item.qty) > 1) {
          block.appendChild(el('div', 'text-muted small', item.qty + ' шт.'));
        }

        block.appendChild(el('div', 'text-muted small',
          (WORK_TYPES[item.service] || 'Поверка') + ' · ' + item.serials.length + ' СИ × ' +
          money(item.unitPrice) + ' = ' + money(item.total)));

        const servicesList = itemServices(item);
        if (servicesList.length) block.appendChild(el('div', 'text-muted small', servicesList.join(' · ')));

        const itemTransport = item.transport;
        if (itemTransport && (itemTransport.company || itemTransport.deliveryDate || itemTransport.pickupDate || itemTransport.edoId)) {
          const parts = [itemTransport.company || 'не указана'];
          if (itemTransport.deliveryDate) parts.push('доставка ' + formatDate(itemTransport.deliveryDate));
          if (itemTransport.pickupDate) parts.push('вывоз ' + formatDate(itemTransport.pickupDate));
          if (itemTransport.edoId) parts.push('ЭДО: ' + itemTransport.edoId);
          block.appendChild(el('div', 'text-muted small text-break', 'Транспорт: ' + parts.join(' · ')));
        }
        list.appendChild(block);
      });
      card.appendChild(list);

      card.appendChild(el('div', 'small fw-semibold border-top pt-2 mt-2',
        'Итого: ' + order.siCount + ' СИ · ' + money(order.total)));

      if (order.transport) {
        const t = order.transport;
        const parts = [t.company || 'не указана'];
        if (t.deliveryDate) parts.push('доставка ' + formatDate(t.deliveryDate));
        if (t.pickupDate) parts.push('вывоз ' + formatDate(t.pickupDate));
        if (t.edoId) parts.push('ЭДО: ' + t.edoId);
        card.appendChild(el('div', 'text-muted small text-break mt-1', 'Транспортная компания: ' + parts.join(' · ')));
      }

      if (order.comment) {
        card.appendChild(el('div', 'small mt-2 text-break', 'Комментарий: ' + order.comment));
      }

      const actions = el('div', 'mt-3');
      actions.appendChild(annexButton(order));
      card.appendChild(actions);

      ordersList.appendChild(card);
    });
  }

  function loadOrders() {
    renderOrders(Store.orders());
  }

  function showPanel(which) {
    const isForm = which === 'form';
    formPanel.classList.toggle('d-none', !isForm);
    ordersPanel.classList.toggle('d-none', isForm);
    tabForm.classList.toggle('active', isForm);
    tabOrders.classList.toggle('active', !isForm);
    tabForm.setAttribute('aria-selected', String(isForm));
    tabOrders.setAttribute('aria-selected', String(!isForm));
    if (!isForm) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  tabForm.addEventListener('click', () => showPanel('form'));
  tabOrders.addEventListener('click', () => showPanel('orders'));

  /* ---------- отправка ---------- */

  function validateCard(card) {
    const name = card.querySelector('.item-name');
    const nameOk = name.value.trim().length >= 2;
    name.classList.toggle('is-invalid', !nameOk);
    if (!nameOk) {
      name.classList.remove('is-valid');
      return { ok: false, focus: name, text: 'укажите наименование СИ' };
    }

    syncSerials(card);
    const inputs = serialInputs(card);
    inputs.forEach((input) => input.classList.remove('is-invalid'));
    const note = card.querySelector('.serial-note');

    const filled = inputs.filter((input) => input.value.trim());
    if (!filled.length) {
      inputs[0].classList.add('is-invalid');
      note.hidden = false;
      note.textContent = 'Укажите хотя бы один заводской номер.';
      return { ok: false, focus: inputs[0], text: 'нет заводского номера' };
    }

    const seen = new Map();
    const duplicates = [];
    filled.forEach((input) => {
      const key = input.value.trim().toLowerCase();
      if (seen.has(key)) duplicates.push(seen.get(key), input);
      else seen.set(key, input);
    });
    if (duplicates.length) {
      duplicates.forEach((input) => input.classList.add('is-invalid'));
      note.hidden = false;
      note.textContent = 'Заводской номер повторяется: ' + duplicates[0].value.trim() + '.';
      return { ok: false, focus: duplicates[duplicates.length - 1], text: 'повторяется заводской номер' };
    }

    // транспортная компания проверяется у каждой позиции отдельно
    const transfer = card.querySelector('.item-transfer').value;
    if (transfer === 'transport') {
      const company = card.querySelector('.item-transport-company');
      company.classList.remove('is-invalid');
      if (!company.value.trim()) {
        company.classList.add('is-invalid');
        return { ok: false, focus: company, text: 'укажите транспортную компанию' };
      }
      const delivery = card.querySelector('.item-transport-delivery');
      const pickup = card.querySelector('.item-transport-pickup');
      pickup.classList.remove('is-invalid');
      if (delivery.value && pickup.value && pickup.value < delivery.value) {
        pickup.classList.add('is-invalid');
        return { ok: false, focus: pickup, text: 'дата вывоза раньше даты доставки' };
      }
    }

    clearSerialNote(card);
    return { ok: true };
  }

  formPanel.addEventListener('submit', (e) => {
    e.preventDefault();
    showMsg(orderMsg, '', '');
    showMsg(itemsMsg, '', '');

    const list = cards();
    if (!list.length) {
      showMsg(itemsMsg, 'Добавьте хотя бы одну позицию со средством измерений.', 'danger');
      return;
    }

    let firstInvalid = null;
    list.forEach((card, index) => {
      const check = validateCard(card);
      if (!check.ok && !firstInvalid) {
        firstInvalid = check.focus;
        showMsg(itemsMsg, 'Проверьте СИ №' + (index + 1) + ': ' + check.text + '.', 'danger');
      }
    });

    if (firstInvalid) {
      firstInvalid.focus();
      firstInvalid.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }

    const contactName = $('contactName');
    const contactEmail = $('contactEmail');
    const contactPhone = $('contactPhone');
    const nameOk = contactName.value.trim().length >= 2;
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contactEmail.value.trim());
    const phoneOk = contactPhone.value.replace(/\D/g, '').length === 11;
    [[contactName, nameOk], [contactPhone, phoneOk], [contactEmail, emailOk]].forEach(([input, ok]) => {
      input.classList.toggle('is-invalid', !ok);
      if (!ok) input.classList.remove('is-valid');
    });
    if (!nameOk || !emailOk || !phoneOk) {
      showMsg(orderMsg, 'Заполните контактное лицо, телефон и e-mail.', 'danger');
      (!nameOk ? contactName : !phoneOk ? contactPhone : contactEmail).focus();
      return;
    }

    const result = Store.createOrder({
      workType: $('workType').value,
      requestType: $('requestType').value,
      contactName: contactName.value.trim(),
      contactEmail: contactEmail.value.trim(),
      contactPhone: contactPhone.value,
      comment: $('comment').value,
      items: collectItems()
    });

    if (!result.ok) {
      showMsg(orderMsg, result.error, 'danger');
      return;
    }

    const box = showMsg(orderMsg, 'Заявка ' + result.order.number + ' отправлена. Менеджер свяжется с вами. ', 'success');
    box.appendChild(annexButton(result.order, 'btn btn-success btn-sm ms-sm-2 mt-2 mt-sm-0'));

    itemsList.innerHTML = '';
    addRow(false);
    $('comment').value = '';
    loadOrders();
  });

  /* ---------- шапка формы ---------- */

  $('addRow').addEventListener('click', () => addRow(true));

  $('removeSelected').addEventListener('click', () => {
    const selected = [...itemsList.querySelectorAll('.row-select:checked')].map((cb) => cb.closest('.item-card'));
    if (!selected.length) {
      showMsg(itemsMsg, 'Отметьте позиции, которые нужно удалить.', 'danger');
      return;
    }
    selected.forEach((card) => card.remove());
    if (!cards().length) addRow(false);
    renumber();
  });

  $('selectAll').addEventListener('change', (e) => {
    itemsList.querySelectorAll('.row-select').forEach((cb) => {
      cb.checked = e.target.checked;
    });
    updateSummary();
  });

  // вид работ задаёт услугу во всех позициях; в позиции её можно поменять
  $('workType').addEventListener('change', () => {
    cards().forEach((card) => {
      card.querySelector('.item-service').value = $('workType').value;
      updateSerialControls(card);
    });
  });

  ['contactName', 'contactEmail'].forEach((id) => {
    $(id).addEventListener('input', () => {
      $(id).classList.remove('is-invalid');
      markAuto($(id), false);
    });
  });

  const contactPhone = $('contactPhone');
  contactPhone.addEventListener('input', () => {
    const atEnd = contactPhone.selectionStart === contactPhone.value.length;
    contactPhone.value = formatPhoneInput(contactPhone.value);
    if (atEnd) contactPhone.setSelectionRange(contactPhone.value.length, contactPhone.value.length);
    contactPhone.classList.remove('is-invalid');
    markAuto(contactPhone, false);
  });
  contactPhone.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && /[^\d]$/.test(contactPhone.value)) {
      e.preventDefault();
      contactPhone.value = formatPhoneInput(contactPhone.value.replace(/[^\d]$/, ''));
    }
  });

  /* ---------- выход ---------- */

  $('logoutBtn').addEventListener('click', () => {
    Store.logout();
    window.location.replace('index.html');
  });

  /* ---------- старт ---------- */

  (function init() {
    const me = Store.me();
    if (!me) {
      window.location.replace('index.html');
      return;
    }
    renderOrg(me);

    try {
      const notice = sessionStorage.getItem('poverka.notice');
      if (notice) {
        sessionStorage.removeItem('poverka.notice');
        $('powerFileMsg').className = 'small mt-1 text-danger';
        $('powerFileMsg').textContent = notice;
      }
    } catch { /* без уведомления */ }

    services = Store.services();

    // контакты подставляются из профиля — поэтому зелёные
    $('contactName').value = me.personName || '';
    $('contactEmail').value = me.email || '';
    contactPhone.value = me.phone ? formatPhoneInput(me.phone) : '';
    markAuto($('contactName'), Boolean(me.personName));
    markAuto($('contactEmail'), Boolean(me.email));
    markAuto(contactPhone, Boolean(me.phone));

    addRow(false);
    loadOrders();
  })();
})();
