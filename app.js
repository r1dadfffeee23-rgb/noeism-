const STORAGE_KEY = 'noeism.state.v1';
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const now = () => new Date().toISOString();
const palette = ['#c8ff4d', '#ff8a5c', '#8fd3ff', '#ffd166', '#d7b5ff'];

function createDefaultState() {
  return {
    notebooks: [
      {
        id: uid(),
        title: 'Ідеї',
        color: palette[0],
        notes: [
          {
            id: uid(),
            title: 'Вітаємо в noeism',
            content: 'Це твій 3D-простір для ідей. Створи блокнот, додай нотатку або перейди до Sticker Studio.',
            tags: ['старт'],
            updatedAt: now()
          }
        ]
      }
    ],
    activeNotebookId: null,
    activeNoteId: null
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
  }
  return createDefaultState();
}

let state = loadState();
let stickerData = null;
let stickerFormat = 'png';
let cutoutImage = null;

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function activeNotebook() {
  return state.notebooks.find((notebook) => notebook.id === state.activeNotebookId);
}

function activeNote() {
  return activeNotebook()?.notes.find((note) => note.id === state.activeNoteId);
}

function showView(name) {
  $$('.view').forEach((view) => view.classList.toggle('active', view.id === `view-${name}`));
  $$('.nav-btn').forEach((button) => button.classList.toggle('active', button.dataset.view === name));
  if (name === 'notebooks') renderNotebooks();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-view]');
  if (!trigger) return;
  event.preventDefault();
  showView(trigger.dataset.view);
});

function renderNotebooks() {
  const shelf = $('#notebook-shelf');
  shelf.innerHTML = '';
  state.notebooks.forEach((notebook) => {
    const card = document.createElement('button');
    card.className = 'notebook-3d';
    card.style.setProperty('--cover', notebook.color);
    const pages = document.createElement('span');
    pages.className = 'notebook-pages';
    const cover = document.createElement('span');
    cover.className = 'notebook-cover';
    const symbol = document.createElement('span');
    symbol.className = 'notebook-symbol';
    symbol.textContent = '✴️';
    const title = document.createElement('strong');
    title.textContent = notebook.title;
    const count = document.createElement('small');
    count.textContent = `${notebook.notes.length} нотаток`;
    cover.append(symbol, title, count);
    card.append(pages, cover);
    card.addEventListener('click', () => openNotebook(notebook.id));
    shelf.append(card);
  });
}

function openNotebook(id) {
  state.activeNotebookId = id;
  state.activeNoteId = null;
  persist();
  const notebook = activeNotebook();
  if (!notebook) return;
  $('#notebook-title').textContent = notebook.title;
  $('#note-search').value = '';
  renderNotes();
  clearEditor();
  showView('notebook');
  if (notebook.notes[0]) openNote(notebook.notes[0].id);
}

function renderNotes(filter = '') {
  const notebook = activeNotebook();
  const list = $('#notes-list');
  list.innerHTML = '';
  if (!notebook) return;
  const query = filter.trim().toLowerCase();
  const notes = notebook.notes.filter((note) => {
    const haystack = `${note.title} ${note.content} ${note.tags.join(' ')}`.toLowerCase();
    return haystack.includes(query);
  });
  notes.forEach((note) => {
    const button = document.createElement('button');
    button.className = `note-item${note.id === state.activeNoteId ? ' active' : ''}`;
    const title = document.createElement('strong');
    title.textContent = note.title || 'Без назви';
    const meta = document.createElement('small');
    meta.textContent = note.tags.length ? note.tags.map((tag) => `#${tag}`).join(' ') : 'нотатка';
    button.append(title, meta);
    button.addEventListener('click', () => openNote(note.id));
    list.append(button);
  });
}

function openNote(id) {
  const note = activeNotebook()?.notes.find((item) => item.id === id);
  if (!note) return;
  state.activeNoteId = id;
  persist();
  $('#note-title').value = note.title;
  $('#note-content').value = note.content;
  $('#note-tags').value = note.tags.join(', ');
  $('#save-status').textContent = '';
  renderNotes($('#note-search').value);
}

function clearEditor() {
  $('#note-title').value = '';
  $('#note-content').value = '';
  $('#note-tags').value = '';
  $('#save-status').textContent = '';
}

function saveActiveNote() {
  const note = activeNote();
  if (!note) return;
  note.title = $('#note-title').value;
  note.content = $('#note-content').value;
  note.tags = $('#note-tags').value.split(',').map((tag) => tag.trim()).filter(Boolean);
  note.updatedAt = now();
  persist();
  $('#save-status').textContent = 'Збережено';
}

$('#new-notebook-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = $('#new-notebook-title');
  const title = input.value.trim();
  if (!title) return;
  const notebook = {
    id: uid(),
    title,
    color: palette[state.notebooks.length % palette.length],
    notes: []
  };
  state.notebooks.push(notebook);
  persist();
  input.value = '';
  renderNotebooks();
  openNotebook(notebook.id);
});

$('#new-note-btn').addEventListener('click', () => {
  const notebook = activeNotebook();
  if (!notebook) return;
  const note = { id: uid(), title: 'Нова нотатка', content: '', tags: [], updatedAt: now() };
  notebook.notes.unshift(note);
  persist();
  openNote(note.id);
});

$('#delete-note').addEventListener('click', () => {
  const notebook = activeNotebook();
  const note = activeNote();
  if (!notebook || !note || !window.confirm('Видалити нотатку?')) return;
  notebook.notes = notebook.notes.filter((item) => item.id !== note.id);
  state.activeNoteId = null;
  persist();
  clearEditor();
  renderNotes($('#note-search').value);
});

$('#note-search').addEventListener('input', (event) => renderNotes(event.target.value));
['#note-title', '#note-content', '#note-tags'].forEach((selector) => {
  $(selector).addEventListener('input', saveActiveNote);
  $(selector).addEventListener('change', () => renderNotes($('#note-search').value));
});

async function aiRequest(path, payload) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `HTTP_${response.status}`);
  return data;
}

function aiErrorMessage(error) {
  if (error.message === 'AI_NOT_CONFIGURED') return 'AI ще не налаштовано. Додай MISTRAL_API_KEY на сервері або скористайся локальною кнопкою.';
  if (error.message === 'PROMPT_REQUIRED') return 'Спочатку опиши, що створити.';
  return `Не вдалося створити: ${error.message}`;
}

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(/\s+/);
  let line = '';
  let offsetY = y;
  words.forEach((word) => {
    const testLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, offsetY);
      line = word;
      offsetY += lineHeight;
    } else {
      line = testLine;
    }
  });
  if (line) ctx.fillText(line, x, offsetY);
}

function setStickerPreview(src, format) {
  stickerData = src;
  stickerFormat = format;
  const preview = $('#sticker-preview');
  preview.innerHTML = '';
  const image = new Image();
  image.alt = 'Створений стікер';
  image.src = src;
  preview.append(image);
  $('#sticker-download').disabled = false;
}

function createLocalSticker() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const color = $('#sticker-color').value;
  const emoji = $('#sticker-emoji').value || '✴️';
  const prompt = $('#sticker-prompt').value.trim() || 'ноєзм';
  ctx.clearRect(0, 0, 512, 512);
  roundedRect(ctx, 36, 36, 440, 440, 92);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#151515';
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '170px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  ctx.fillText(emoji, 256, 220);
  ctx.fillStyle = '#151515';
  ctx.font = '700 34px system-ui, sans-serif';
  wrapText(ctx, prompt, 256, 382, 390, 42);
  setStickerPreview(canvas.toDataURL('image/png'), 'png');
  $('#sticker-status').textContent = 'Локальний стікер готовий.';
}

$('#sticker-local').addEventListener('click', createLocalSticker);

$('#sticker-ai').addEventListener('click', async () => {
  const prompt = $('#sticker-prompt').value.trim();
  const status = $('#sticker-status');
  if (!prompt) {
    status.textContent = 'Спочатку опиши стікер.';
    return;
  }
  status.textContent = 'Генерую стікер...';
  try {
    const data = await aiRequest('/api/ai/sticker', {
      prompt,
      emoji: $('#sticker-emoji').value,
      color: $('#sticker-color').value
    });
    setStickerPreview(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(data.svg)}`, 'svg');
    status.textContent = 'AI-стікер готовий.';
  } catch (error) {
    status.textContent = aiErrorMessage(error);
  }
});

$('#sticker-download').addEventListener('click', () => {
  if (!stickerData) return;
  const link = document.createElement('a');
  link.href = stickerData;
  link.download = stickerFormat === 'png' ? 'noeism-sticker.png' : 'noeism-sticker.svg';
  link.click();
});

$('#cutout-file').addEventListener('change', (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  const image = new Image();
  const objectUrl = URL.createObjectURL(file);
  image.onload = () => {
    cutoutImage = image;
    URL.revokeObjectURL(objectUrl);
    const canvas = $('#cutout-canvas');
    const scale = Math.min(1, 960 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    $('#cutout-remove').disabled = false;
    $('#cutout-download').disabled = false;
  };
  image.src = objectUrl;
});

function removeBackground() {
  if (!cutoutImage) return;
  const canvas = $('#cutout-canvas');
  const ctx = canvas.getContext('2d');
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data, width, height } = imageData;
  const corners = [0, (width - 1) * 4, (height - 1) * width * 4, (width * height - 1) * 4];
  const background = [0, 1, 2].map((channel) => corners.reduce((sum, index) => sum + data[index + channel], 0) / corners.length);
  const visited = new Uint8Array(width * height);
  const stack = [];
  const visit = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const index = y * width + x;
    if (visited[index]) return;
    visited[index] = 1;
    stack.push(index);
  };
  for (let x = 0; x < width; x += 1) {
    visit(x, 0);
    visit(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    visit(0, y);
    visit(width - 1, y);
  }
  while (stack.length) {
    const index = stack.pop();
    const pixel = index * 4;
    const red = data[pixel] - background[0];
    const green = data[pixel + 1] - background[1];
    const blue = data[pixel + 2] - background[2];
    if (Math.sqrt(red * red + green * green + blue * blue) > 58) continue;
    data[pixel + 3] = 0;
    const x = index % width;
    const y = Math.floor(index / width);
    visit(x + 1, y);
    visit(x - 1, y);
    visit(x, y + 1);
    visit(x, y - 1);
  }
  ctx.putImageData(imageData, 0, 0);
  $('#cutout-download').disabled = false;
}

$('#cutout-remove').addEventListener('click', removeBackground);

$('#cutout-download').addEventListener('click', () => {
  const link = document.createElement('a');
  link.href = $('#cutout-canvas').toDataURL('image/png');
  link.download = 'noeism-cutout.png';
  link.click();
});

const miniAppTemplates = {
  counter: () => `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;display:grid;place-items:center;min-height:100vh;background:#f3f3ed;color:#151515;font-family:system-ui}main{text-align:center}p{letter-spacing:.2em}button{width:64px;height:64px;margin:8px;border:2px solid #151515;border-radius:50%;background:#c8ff4d;font-size:28px;cursor:pointer}h1{font-size:72px;margin:12px}</style></head><body><main><p>NOEISM</p><h1 id="count">0</h1><button id="minus">−</button><button id="plus">+</button></main><script>let count=0;const el=document.getElementById('count');document.getElementById('plus').onclick=()=>{count+=1;el.textContent=count};document.getElementById('minus').onclick=()=>{count-=1;el.textContent=count};</script></body></html>`,
  timer: () => `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;display:grid;place-items:center;min-height:100vh;background:#151515;color:#c8ff4d;font-family:system-ui}main{text-align:center}h1{font-size:64px;font-variant-numeric:tabular-nums}button{padding:14px 24px;border:0;border-radius:999px;background:#c8ff4d;font-weight:700;cursor:pointer}</style></head><body><main><h1 id="time">05:00</h1><button id="toggle">Старт</button></main><script>let seconds=300;let timer=null;const el=document.getElementById('time');const render=()=>{el.textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0')};document.getElementById('toggle').onclick=()=>{if(timer){clearInterval(timer);timer=null;document.getElementById('toggle').textContent='Старт'}else{timer=setInterval(()=>{if(seconds>0){seconds-=1;render()}else{clearInterval(timer);timer=null;document.getElementById('toggle').textContent='Старт'}},1000);document.getElementById('toggle').textContent='Пауза'}};</script></body></html>`,
  note: () => `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;display:grid;place-items:center;min-height:100vh;background:#ffd166;color:#151515;font-family:system-ui}main{width:min(90%,420px)}textarea{width:100%;min-height:180px;padding:18px;border:2px solid #151515;border-radius:18px;background:#fff;font:inherit;resize:vertical}p{font-weight:800;letter-spacing:.12em}</style></head><body><main><p>QUICK NOTE</p><textarea id="note" placeholder="Запиши думку..."></textarea></main></body></html>`
};

function withCsp(html) {
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; font-src 'none'; base-uri 'none'; form-action 'none'">`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (match) => `${match}${csp}`);
  return `${csp}${html}`;
}

function showMiniApp(html, statusSelector) {
  $('#mini-app-preview').srcdoc = withCsp(html);
  $(statusSelector).textContent = 'Готово. Застосунок запущено в ізольованій пісочниці.';
}

$('#mini-app-local').addEventListener('click', () => {
  const template = $('#mini-app-template').value;
  showMiniApp(miniAppTemplates[template](), '#mini-app-status');
});

$('#mini-app-ai').addEventListener('click', async () => {
  const prompt = $('#mini-app-prompt').value.trim();
  const status = $('#mini-app-status');
  if (!prompt) {
    status.textContent = 'Спочатку опиши міні-застосунок.';
    return;
  }
  status.textContent = 'Генерую міні-застосунок...';
  try {
    const data = await aiRequest('/api/ai/mini-app', { prompt });
    showMiniApp(data.html, '#mini-app-status');
  } catch (error) {
    status.textContent = aiErrorMessage(error);
  }
});

renderNotebooks();
showView('notebooks');
