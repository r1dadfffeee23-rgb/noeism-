const STORAGE_KEY = 'noeism.state.v1';
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const now = () => new Date().toISOString();
const palette = ['#c8ff4d', '#ff8a5c', '#8fd3ff', '#ffd166', '#d7b5ff'];
const moodColors = { '🟢': '#c8ff4d', '⚡️': '#ffd166', '🌧️': '#8fd3ff', '🔥': '#ff8a5c', '🌙': '#d7b5ff', '◼️': '#d9d9d0' };

function normalizeNote(note, folderId) {
  return {
    id: note.id || uid(),
    folderId: note.folderId || folderId,
    title: note.title || '',
    content: note.content || '',
    tags: Array.isArray(note.tags) ? note.tags : [],
    mood: note.mood || '🟢',
    location: note.location || '',
    createdAt: note.createdAt || note.updatedAt || now(),
    updatedAt: note.updatedAt || now(),
    capsuleUntil: note.capsuleUntil || null,
    temporary: Boolean(note.temporary),
    expiresAt: note.expiresAt || null,
    archived: Boolean(note.archived),
    canvasItems: Array.isArray(note.canvasItems) ? note.canvasItems : [],
    typewriterUntil: note.typewriterUntil || 0,
    blurPrevious: Boolean(note.blurPrevious)
  };
}

function createDefaultState() {
  const folderId = uid();
  const createdAt = now();
  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  return {
    folders: [{ id: folderId, title: 'Ідеї', color: palette[0], createdAt }],
    notes: [
      normalizeNote({ id: uid(), title: 'Вітаємо в noeism', content: 'Тепер уся робота з ідеєю відбувається всередині записника: пам’ять, письмо, полотно, стікери й AI.', tags: ['старт'], mood: '🟢', createdAt, updatedAt: createdAt }, folderId),
      normalizeNote({ id: uid(), title: 'Ідея рік тому', content: 'Стара думка: створити щось маленьке, але своє.', tags: ['архів'], mood: '🌙', createdAt: oneYearAgo.toISOString(), updatedAt: oneYearAgo.toISOString() }, folderId)
    ],
    activeFolderId: null,
    activeNoteId: null
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.folders && parsed.notes) {
        parsed.notes = parsed.notes.map((note) => normalizeNote(note, note.folderId));
        return parsed;
      }
      if (parsed.notebooks) {
        const folders = parsed.notebooks.map((notebook) => ({ id: notebook.id, title: notebook.title, color: notebook.color, createdAt: notebook.createdAt || now() }));
        const notes = parsed.notebooks.flatMap((notebook) => notebook.notes.map((note) => normalizeNote({ ...note, folderId: notebook.id }, notebook.id)));
        return { folders, notes, activeFolderId: parsed.activeNotebookId || null, activeNoteId: parsed.activeNoteId || null };
      }
    }
  } catch {
  }
  return createDefaultState();
}

let state = loadState();
let stickerData = null;
let stickerFormat = 'png';
let cutoutImage = null;
let canvasTool = 'draw';
let canvasDrawing = null;

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function activeFolder() {
  return state.folders.find((folder) => folder.id === state.activeFolderId);
}

function activeNote() {
  return state.notes.find((note) => note.id === state.activeNoteId && note.folderId === state.activeFolderId);
}

function folderNotes() {
  return state.notes.filter((note) => note.folderId === state.activeFolderId);
}

function isLocked(note) {
  return Boolean(note.capsuleUntil && Date.parse(note.capsuleUntil) > Date.now());
}

function archiveExpiredNotes() {
  let changed = false;
  state.notes.forEach((note) => {
    if (!note.temporary) return;
    if (!note.expiresAt) note.expiresAt = new Date(Date.parse(note.createdAt) + 86400000).toISOString();
    if (Date.parse(note.expiresAt) <= Date.now() && !note.archived) {
      note.archived = true;
      changed = true;
    }
  });
  if (changed) persist();
}

function showView(name) {
  $$('.view').forEach((view) => view.classList.toggle('active', view.id === `view-${name}`));
  if (name === 'home') renderFolders();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-view]');
  if (!trigger) return;
  event.preventDefault();
  showView(trigger.dataset.view);
});

function renderFolders() {
  const shelf = $('#folder-shelf');
  shelf.innerHTML = '';
  state.folders.forEach((folder) => {
    const card = document.createElement('button');
    card.className = 'notebook-3d';
    card.style.setProperty('--cover', folder.color);
    const pages = document.createElement('span');
    pages.className = 'notebook-pages';
    const cover = document.createElement('span');
    cover.className = 'notebook-cover';
    const symbol = document.createElement('span');
    symbol.className = 'notebook-symbol';
    symbol.textContent = '✴️';
    const title = document.createElement('strong');
    title.textContent = folder.title;
    const count = document.createElement('small');
    count.textContent = `${state.notes.filter((note) => note.folderId === folder.id).length} записів`;
    cover.append(symbol, title, count);
    card.append(pages, cover);
    card.addEventListener('click', () => openFolder(folder.id));
    shelf.append(card);
  });
}

function openFolder(id) {
  state.activeFolderId = id;
  state.activeNoteId = null;
  persist();
  const folder = activeFolder();
  if (!folder) return;
  $('#notebook-title').textContent = folder.title;
  $('#note-search').value = '';
  renderNotes();
  clearWorkspace();
  showView('notebook');
  const notes = folderNotes();
  if (notes[0]) openNote(notes[0].id);
}

function renderNotes(filter = '') {
  const list = $('#notes-list');
  list.innerHTML = '';
  const query = filter.trim().toLowerCase();
  const notes = folderNotes()
    .filter((note) => `${note.title} ${note.content} ${note.tags.join(' ')}`.toLowerCase().includes(query))
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  notes.forEach((note) => {
    const button = document.createElement('button');
    button.className = `note-item${note.id === state.activeNoteId ? ' active' : ''}`;
    const title = document.createElement('strong');
    title.textContent = note.title || 'Без назви';
    const meta = document.createElement('small');
    meta.textContent = [note.mood, note.tags.map((tag) => `#${tag}`).join(' '), isLocked(note) ? '🔒' : '', note.archived ? 'архів' : ''].filter(Boolean).join(' ');
    button.append(title, meta);
    button.addEventListener('click', () => openNote(note.id));
    list.append(button);
  });
}

function openNote(id) {
  const note = state.notes.find((item) => item.id === id && item.folderId === state.activeFolderId);
  if (!note) return;
  state.activeNoteId = id;
  persist();
  const locked = isLocked(note);
  $('#note-title').value = note.title;
  $('#note-content').value = locked ? '' : note.content;
  $('#note-tags').value = note.tags.join(', ');
  $('#note-mood').value = note.mood;
  $('#note-location').value = note.location;
  ['#note-title', '#note-content', '#note-tags', '#note-mood', '#note-location'].forEach((selector) => {
    $(selector).disabled = locked;
  });
  $('#note-lock').hidden = !locked;
  $('#note-lock').textContent = locked ? `Запис закритий до ${new Date(note.capsuleUntil).toLocaleString('uk-UA')}. Відкрити його можна в розділі «Пам’ять».` : '';
  $('#save-status').textContent = '';
  applyMood(note);
  applyWriteSettings(note);
  updateNoteMeta(note);
  renderNotes($('#note-search').value);
  renderMemory();
  renderWrite();
  renderCanvas();
}

function clearWorkspace() {
  $('#note-title').value = '';
  $('#note-content').value = '';
  $('#note-tags').value = '';
  $('#note-mood').value = '🟢';
  $('#note-location').value = '';
  $('#note-lock').hidden = true;
  $('#save-status').textContent = '';
  $('#note-meta').textContent = '';
  $('#workspace').style.background = 'linear-gradient(135deg, #fff 0%, #c8ff4d33 100%)';
  renderCanvas();
}

function saveActiveNote() {
  const note = activeNote();
  if (!note || isLocked(note)) return;
  note.title = $('#note-title').value;
  note.content = $('#note-content').value;
  note.tags = $('#note-tags').value.split(',').map((tag) => tag.trim()).filter(Boolean);
  note.mood = $('#note-mood').value;
  note.location = $('#note-location').value;
  note.updatedAt = now();
  persist();
  $('#save-status').textContent = 'Збережено';
  applyMood(note);
  updateNoteMeta(note);
}

function updateNoteMeta(note) {
  $('#note-meta').textContent = [new Date(note.createdAt).toLocaleString('uk-UA'), note.mood, note.location, note.archived ? 'архів' : ''].filter(Boolean).join(' · ');
}

function applyMood(note) {
  const color = moodColors[note.mood] || moodColors['🟢'];
  $('#workspace').style.background = `linear-gradient(135deg, #fff 0%, ${color}33 100%)`;
}

function defaultMood() {
  const hour = new Date().getHours();
  return hour < 6 || hour >= 22 ? '🌙' : '🟢';
}

$('#new-folder-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = $('#new-folder-title');
  const title = input.value.trim();
  if (!title) return;
  const folder = { id: uid(), title, color: palette[state.folders.length % palette.length], createdAt: now() };
  state.folders.push(folder);
  persist();
  input.value = '';
  renderFolders();
  openFolder(folder.id);
});

$('#new-note-btn').addEventListener('click', () => {
  const folder = activeFolder();
  if (!folder) return;
  const note = normalizeNote({ id: uid(), title: 'Новий запис', content: '', tags: [], mood: defaultMood(), createdAt: now(), updatedAt: now() }, folder.id);
  state.notes.push(note);
  persist();
  openNote(note.id);
  showTab('note');
});

$('#delete-note').addEventListener('click', () => {
  const note = activeNote();
  if (!note || !window.confirm('Видалити запис?')) return;
  state.notes = state.notes.filter((item) => item.id !== note.id);
  state.activeNoteId = null;
  persist();
  clearWorkspace();
  renderNotes($('#note-search').value);
});

$('#note-search').addEventListener('input', (event) => renderNotes(event.target.value));
['#note-title', '#note-content', '#note-tags', '#note-mood', '#note-location'].forEach((selector) => {
  $(selector).addEventListener('input', saveActiveNote);
  $(selector).addEventListener('change', () => renderNotes($('#note-search').value));
});

function showTab(name) {
  $$('.workspace-tab').forEach((button) => button.classList.toggle('active', button.dataset.tab === name));
  $$('.tab-panel').forEach((panel) => panel.classList.toggle('active', panel.id === `tab-${name}`));
  if (name === 'memory') renderMemory();
  if (name === 'write') renderWrite();
  if (name === 'canvas') renderCanvas();
}

$$('.workspace-tab').forEach((button) => button.addEventListener('click', () => showTab(button.dataset.tab)));

function sameDate(a, b) {
  return a.toDateString() === b.toDateString();
}

function toLocalInputValue(iso) {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function renderMemory() {
  const note = activeNote();
  if (!note) return;
  const cards = $('#memory-cards');
  cards.innerHTML = '';
  const yearAgo = new Date();
  yearAgo.setFullYear(yearAgo.getFullYear() - 1);
  let oldNotes = folderNotes().filter((item) => item.id !== note.id && sameDate(new Date(item.createdAt), yearAgo));
  if (!oldNotes.length) oldNotes = folderNotes().filter((item) => item.id !== note.id).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).slice(0, 2);
  if (!oldNotes.length) {
    const empty = document.createElement('p');
    empty.className = 'hint';
    empty.textContent = 'Поки тут тихо. Старі ідеї з’являться разом із часом.';
    cards.append(empty);
  }
  oldNotes.forEach((item) => {
    const card = document.createElement('div');
    card.className = 'memory-card';
    const title = document.createElement('strong');
    title.textContent = item.title || 'Без назви';
    const text = document.createElement('p');
    text.textContent = item.content.slice(0, 180) || 'Без тексту';
    const button = document.createElement('button');
    button.className = 'btn ghost';
    button.textContent = 'Відкрити';
    button.addEventListener('click', () => {
      openNote(item.id);
      showTab('note');
    });
    card.append(title, text, button);
    cards.append(card);
  });
  const notes = folderNotes();
  const dayOfYear = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 86400000);
  const thought = notes.length ? notes[dayOfYear % notes.length] : null;
  $('#random-thought').textContent = thought ? (thought.content.slice(0, 180) || thought.title) : 'Створи запис, щоб з’явилася випадкова думка дня.';
  $('#capsule-date').value = note.capsuleUntil ? toLocalInputValue(note.capsuleUntil) : '';
  $('#temporary-note').checked = note.temporary;
  $('#capsule-status').textContent = isLocked(note) ? `Закрито до ${new Date(note.capsuleUntil).toLocaleString('uk-UA')}.` : '';
}

$('#set-capsule').addEventListener('click', () => {
  const note = activeNote();
  const value = $('#capsule-date').value;
  if (!note || !value) {
    $('#capsule-status').textContent = 'Вибери дату й час.';
    return;
  }
  note.capsuleUntil = new Date(value).toISOString();
  persist();
  openNote(note.id);
  showTab('memory');
  $('#capsule-status').textContent = 'Запис закрито до обраної дати.';
});

$('#clear-capsule').addEventListener('click', () => {
  const note = activeNote();
  if (!note) return;
  note.capsuleUntil = null;
  persist();
  openNote(note.id);
  showTab('memory');
  $('#capsule-status').textContent = 'Запис відкритий.';
});

$('#temporary-note').addEventListener('change', (event) => {
  const note = activeNote();
  if (!note) return;
  note.temporary = event.target.checked;
  note.expiresAt = note.temporary ? new Date(Date.now() + 86400000).toISOString() : null;
  if (!note.temporary) note.archived = false;
  persist();
  $('#capsule-status').textContent = note.temporary ? 'Тимчасовий запис переміститься в архів через 24 години.' : 'Запис більше не тимчасовий.';
});

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function renderHeatmap() {
  const container = $('#activity-heatmap');
  container.innerHTML = '';
  const counts = {};
  folderNotes().forEach((note) => {
    const key = dateKey(new Date(note.createdAt));
    counts[key] = (counts[key] || 0) + 1;
  });
  for (let offset = 83; offset >= 0; offset -= 1) {
    const date = new Date();
    date.setDate(date.getDate() - offset);
    const key = dateKey(date);
    const count = counts[key] || 0;
    const cell = document.createElement('div');
    cell.className = 'heat-cell';
    cell.dataset.level = String(Math.min(4, count));
    cell.title = `${key}: ${count} записів`;
    container.append(cell);
  }
}

function applyWriteSettings(note) {
  $('#note-content').classList.toggle('blurred', Boolean(note.blurPrevious));
}

function renderWrite() {
  const note = activeNote();
  if (!note) return;
  $('#blur-previous').checked = note.blurPrevious;
  $('#note-location').value = note.location;
  const remaining = Math.ceil((note.typewriterUntil - Date.now()) / 60000);
  $('#typewriter-status').textContent = remaining > 0 ? `Режим письма активний ще ${remaining} хв.` : '';
  renderHeatmap();
}

$('#start-typewriter').addEventListener('click', () => {
  const note = activeNote();
  if (!note) return;
  const minutes = Number($('#typewriter-duration').value);
  note.typewriterUntil = Date.now() + minutes * 60000;
  note.blurPrevious = $('#blur-previous').checked;
  persist();
  applyWriteSettings(note);
  renderWrite();
  $('#typewriter-status').textContent = `Режим письма увімкнено на ${minutes} хвилин.`;
});

$('#blur-previous').addEventListener('change', (event) => {
  const note = activeNote();
  if (!note) return;
  note.blurPrevious = event.target.checked;
  persist();
  applyWriteSettings(note);
});

$('#note-content').addEventListener('keydown', (event) => {
  const note = activeNote();
  if (!note || note.typewriterUntil <= Date.now()) return;
  if (event.key === 'Backspace' || event.key === 'Delete') {
    event.preventDefault();
    const remaining = Math.ceil((note.typewriterUntil - Date.now()) / 60000);
    $('#typewriter-status').textContent = `Backspace заблоковано ще ${remaining} хв.`;
  }
});

$('#locate-note').addEventListener('click', () => {
  const note = activeNote();
  if (!note) return;
  if (!navigator.geolocation) {
    $('#location-status').textContent = 'Браузер не підтримує геолокацію.';
    return;
  }
  $('#location-status').textContent = 'Визначаю локацію...';
  navigator.geolocation.getCurrentPosition((position) => {
    note.location = `📍 ${position.coords.latitude.toFixed(2)}, ${position.coords.longitude.toFixed(2)}`;
    persist();
    renderWrite();
    updateNoteMeta(note);
    $('#location-status').textContent = 'Локацію додано до запису.';
  }, () => {
    $('#location-status').textContent = 'Дозвіл на геолокацію не отримано.';
  });
});

function getCanvasPoint(event) {
  const canvas = $('#freeform-canvas');
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (canvas.width / rect.width),
    y: (event.clientY - rect.top) * (canvas.height / rect.height)
  };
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

function drawCanvasItem(ctx, item) {
  if (item.type === 'draw') {
    if (!item.points.length) return;
    ctx.strokeStyle = item.color || '#151515';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(item.points[0].x, item.points[0].y);
    item.points.slice(1).forEach((point) => ctx.lineTo(point.x, point.y));
    ctx.stroke();
  }
  if (item.type === 'arrow') {
    const angle = Math.atan2(item.y2 - item.y1, item.x2 - item.x1);
    ctx.strokeStyle = '#151515';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(item.x1, item.y1);
    ctx.lineTo(item.x2, item.y2);
    ctx.lineTo(item.x2 - 14 * Math.cos(angle - Math.PI / 6), item.y2 - 14 * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(item.x2, item.y2);
    ctx.lineTo(item.x2 - 14 * Math.cos(angle + Math.PI / 6), item.y2 - 14 * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
  }
  if (item.type === 'sticker') {
    ctx.font = '48px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.emoji, item.x, item.y);
  }
  if (item.type === 'note') {
    roundedRect(ctx, item.x, item.y, 190, 84, 14);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = '#151515';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#151515';
    ctx.font = '16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.text.slice(0, 28), item.x + 95, item.y + 42);
  }
}

function renderCanvas() {
  const canvas = $('#freeform-canvas');
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const note = activeNote();
  if (!note) return;
  note.canvasItems.forEach((item) => drawCanvasItem(ctx, item));
  if (canvasDrawing) drawCanvasItem(ctx, canvasDrawing);
}

$$('.canvas-tool').forEach((button) => button.addEventListener('click', () => {
  canvasTool = button.dataset.tool;
  $$('.canvas-tool').forEach((item) => item.classList.toggle('active', item === button));
}));

$('#freeform-canvas').addEventListener('pointerdown', (event) => {
  const note = activeNote();
  if (!note) return;
  const point = getCanvasPoint(event);
  if (canvasTool === 'draw') canvasDrawing = { type: 'draw', color: '#151515', points: [point] };
  if (canvasTool === 'arrow') canvasDrawing = { type: 'arrow', x1: point.x, y1: point.y, x2: point.x, y2: point.y };
  if (canvasTool === 'sticker') {
    note.canvasItems.push({ type: 'sticker', x: point.x, y: point.y, emoji: note.mood || '✴️' });
    persist();
    renderCanvas();
  }
  if (canvasTool === 'note') {
    const text = window.prompt('Текст нотатки на полотні');
    if (text) {
      note.canvasItems.push({ type: 'note', x: point.x, y: point.y, text });
      persist();
      renderCanvas();
    }
  }
});

$('#freeform-canvas').addEventListener('pointermove', (event) => {
  if (!canvasDrawing) return;
  const point = getCanvasPoint(event);
  if (canvasDrawing.type === 'draw') canvasDrawing.points.push(point);
  if (canvasDrawing.type === 'arrow') {
    canvasDrawing.x2 = point.x;
    canvasDrawing.y2 = point.y;
  }
  renderCanvas();
});

$('#freeform-canvas').addEventListener('pointerup', () => {
  const note = activeNote();
  if (!note || !canvasDrawing) return;
  note.canvasItems.push(canvasDrawing);
  canvasDrawing = null;
  persist();
  renderCanvas();
});

$('#clear-canvas').addEventListener('click', () => {
  const note = activeNote();
  if (!note || !window.confirm('Очистити полотно запису?')) return;
  note.canvasItems = [];
  persist();
  renderCanvas();
});

async function aiRequest(path, payload) {
  if (location.protocol === 'file:') throw new Error('AI_NOT_CONFIGURED');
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
    const data = await aiRequest('/api/ai/sticker', { prompt, emoji: $('#sticker-emoji').value, color: $('#sticker-color').value });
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
  showMiniApp(miniAppTemplates[$('#mini-app-template').value](), '#mini-app-status');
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

async function runAssistant(mode) {
  const note = activeNote();
  const content = ($('#assistant-input').value.trim() || note?.content || '').trim();
  const status = $('#assistant-status');
  const output = $('#assistant-output');
  if (!content) {
    status.textContent = 'Додай текст запису або встав його окремо.';
    return;
  }
  status.textContent = 'Аналізую...';
  try {
    const data = await aiRequest('/api/ai/assistant', { mode, content });
    output.textContent = data.result;
    status.textContent = 'Готово.';
  } catch (error) {
    if (error.message === 'AI_NOT_CONFIGURED' && mode === 'tasks') {
      output.textContent = content.split('\n').filter(Boolean).map((line) => `- ${line.replace(/^[-•\d.\s]+/, '')}`).join('\n');
      status.textContent = 'Локальний варіант задач. Для AI потрібен сервер.';
    } else {
      status.textContent = aiErrorMessage(error);
    }
  }
}

$('#assistant-tasks').addEventListener('click', () => runAssistant('tasks'));
$('#assistant-contradictions').addEventListener('click', () => runAssistant('contradictions'));

archiveExpiredNotes();
renderFolders();
showView('home');
