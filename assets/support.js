// Страница поддержки: свободное обращение с вложениями, без переписки.
'use strict';

(function () {
  const user = Store.me();
  if (!user) {
    window.location.replace('index.html');
    return;
  }

  const form = document.getElementById('supportForm');
  const subject = document.getElementById('supportSubject');
  const message = document.getElementById('supportMessage');
  const files = document.getElementById('supportFiles');
  const fileList = document.getElementById('supportFileList');
  const msg = document.getElementById('supportMsg');
  const counter = document.getElementById('supportCounter');
  const submit = document.getElementById('supportSubmit');
  const history = document.getElementById('supportHistory');

  document.getElementById('supportOrg').textContent = user.name || user.email || '';
  document.getElementById('supportLogout').addEventListener('click', () => {
    Store.logout();
    window.location.replace('index.html');
  });

  function humanSize(bytes) {
    const size = Number(bytes) || 0;
    if (size >= 1024 * 1024) return (size / 1024 / 1024).toFixed(1).replace('.', ',') + ' МБ';
    if (size >= 1024) return Math.round(size / 1024) + ' КБ';
    return size + ' Б';
  }

  function humanDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('ru-RU') + ' ' + date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }

  function say(text, cls) {
    msg.className = 'form-text mt-3 mb-2 ' + (cls || '');
    msg.textContent = text;
  }

  function updateCounter() {
    counter.textContent = message.value.length + ' / ' + Store.maxSupportMessage;
  }

  function renderPickedFiles() {
    fileList.replaceChildren();
    Array.from(files.files || []).forEach((file) => {
      const li = document.createElement('li');
      li.textContent = file.name + ' — ' + humanSize(file.size);
      fileList.appendChild(li);
    });
  }

  async function openAttachment(requestId, index) {
    const record = await Store.supportFile(requestId, index);
    if (!record || !record.blob) {
      say('Файл не найден в этом браузере — он мог быть удалён.', 'text-danger');
      return;
    }
    const url = URL.createObjectURL(record.blob);
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function renderHistory() {
    const list = Store.supportRequests();
    history.replaceChildren();
    if (!list.length) {
      const empty = document.createElement('p');
      empty.className = 'text-muted small';
      empty.textContent = 'Обращений пока нет.';
      history.appendChild(empty);
      return;
    }

    list.forEach((request) => {
      const card = document.createElement('article');
      card.className = 'card shadow-sm mb-2';

      const body = document.createElement('div');
      body.className = 'card-body p-3';

      const head = document.createElement('div');
      head.className = 'd-flex flex-wrap align-items-center gap-2 mb-2';

      const badge = document.createElement('span');
      badge.className = 'badge badge-brand';
      badge.textContent = request.subject || 'Без темы';

      const date = document.createElement('span');
      date.className = 'text-muted small';
      date.textContent = humanDate(request.createdAt);

      const status = document.createElement('span');
      status.className = 'badge text-bg-light ms-auto';
      status.textContent = request.status === 'new' ? 'В обработке' : 'Закрыто';

      head.append(badge, date, status);
      body.appendChild(head);

      const text = document.createElement('p');
      text.className = 'mb-2';
      text.textContent = request.message;
      body.appendChild(text);

      if (request.files && request.files.length) {
        const ul = document.createElement('ul');
        ul.className = 'list-unstyled small mb-0';
        request.files.forEach((file, index) => {
          const li = document.createElement('li');
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'btn btn-link btn-sm p-0';
          button.textContent = file.name + ' (' + humanSize(file.size) + ')';
          button.addEventListener('click', () => openAttachment(request.id, index));
          li.appendChild(button);
          ul.appendChild(li);
        });
        body.appendChild(ul);
      }

      card.appendChild(body);
      history.appendChild(card);
    });
  }

  message.addEventListener('input', updateCounter);
  files.addEventListener('change', renderPickedFiles);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    say('Отправляем обращение…', 'text-muted');

    const result = await Store.addSupportRequest({
      subject: subject.value,
      message: message.value,
      files: Array.from(files.files || [])
    });

    submit.disabled = false;
    if (!result.ok) {
      say(result.error, 'text-danger');
      return;
    }

    form.reset();
    renderPickedFiles();
    updateCounter();
    say('Обращение отправлено. Ответ придёт на ' + (user.email || 'указанную почту') + '.', 'text-success');
    renderHistory();
  });

  updateCounter();
  renderHistory();
})();
