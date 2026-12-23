const app = document.getElementById('app');
const toast = document.getElementById('toast');

const state = {
  books: [],
  bookCache: new Map(),
  allBooksPromise: null,
  languageMode: localStorage.getItem('bible-language-mode') || 'both',
  readerScale: Number(localStorage.getItem('bible-reader-scale') || 1),
  testamentFilter: 'all',
  renderToken: 0,
  selectedRefs: new Map(),
  shortcutModal: null,
  shortcuts: loadStored('bible-shortcuts', []),
  noteModal: null,
  notes: loadStored('bible-notes', []),
  songModal: null,
  songs: loadStored('bible-songs', []),
  selectedNotes: new Set(),
  recents: loadStored('bible-recent-verses', []),
  bookBrowse: loadStored('bible-book-browse', {}),
  displayWindow: null,
  displayChannel: null,
  menuOpen: false,
  picker: loadStored('bible-passage-picker', { book: 43, chapter: 3, verse: 16 }),
  currentRefs: loadStored('bible-current-refs', []),
  sharedClient: null,
  sharedStatus: 'offline',
  sharedPending: {},
  receivedSharedLibraries: { shortcuts: false, notes: false, recents: false, songs: false },
  sharedClientId: `bible-${Math.random().toString(36).slice(2, 10)}`,
};

function loadStored(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value ?? fallback;
  } catch {
    return fallback;
  }
}
function saveStored(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}
function makeId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}


const teluguUi = {
  back: 'వెనుకకు', chapter: 'అధ్యాయము', chapters: 'అధ్యాయములు', verses: 'వచనములు',
  old: 'పాత నిబంధన', new: 'కొత్త నిబంధన', both: 'రెండూ', telugu: 'తెలుగు', english: 'English'
};

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
}
function escapeAttr(value) { return escapeHtml(value); }
function clamp(number, min, max) { return Math.max(min, Math.min(max, number)); }
function bookMeta(id) { return state.books.find(book => book.id === Number(id)); }
function bookTitle(meta) { return `${meta.english} • ${meta.telugu}`; }
function verseNumberLabel(start, end) { return end && end > start ? `${start}–${end}` : `${start}`; }
function refLabel(meta, chapter, verse, end) { return `${meta.english} ${chapter}:${verseNumberLabel(verse, end)}`; }
function verseHref(book, chapter, verse) { return `#/verse/${book}/${chapter}/${verse}`; }
function readHref(book, chapter) { return `#/read/${book}/${chapter}`; }
function bookHref(book) { return `#/book/${book}`; }
function applyReaderScale() {
  document.documentElement.style.setProperty('--reader-scale', state.readerScale);
}
function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 1900);
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}`);
  return response.json();
}
async function loadBooks() {
  const data = await fetchJson('data/books.json?v=20251222');
  state.books = data.books;
}
async function loadBook(id) {
  id = Number(id);
  if (!state.bookCache.has(id)) {
    state.bookCache.set(id, fetchJson(`data/book-${id}.json?v=20251222`));
  }
  return state.bookCache.get(id);
}
function loadAllBooks() {
  if (!state.allBooksPromise) {
    state.allBooksPromise = Promise.all(state.books.map(meta => loadBook(meta.id)));
  }
  return state.allBooksPromise;
}

function getDisplayChannel() {
  if (!state.displayChannel && 'BroadcastChannel' in window) {
    state.displayChannel = new BroadcastChannel('bible-second-screen');
    state.displayChannel.addEventListener('message', event => {
      if (parseHash().name === 'display') renderDisplayPayload(event.data);
    });
  }
  return state.displayChannel;
}
function readDisplayState() {
  return loadStored('bible-display-state', { items: [], updatedAt: 0 });
}

const SHARED_NAMESPACE = (new URLSearchParams(location.search).get('sync') || '7f3a9c2e').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 40) || '7f3a9c2e';
const SHARED_TOPIC_ROOT = `church-bible/davidbantu1999/projection/${SHARED_NAMESPACE}/v1`;
const SHARED_DISPLAY_TOPIC = SHARED_TOPIC_ROOT;
const SHARED_SHORTCUTS_TOPIC = `${SHARED_TOPIC_ROOT}/shortcuts`;
const SHARED_NOTES_TOPIC = `${SHARED_TOPIC_ROOT}/notes`;
const SHARED_RECENTS_TOPIC = `${SHARED_TOPIC_ROOT}/recents`;
const SHARED_SONGS_TOPIC = `${SHARED_TOPIC_ROOT}/songs`;
const SHARED_DISPLAY_BROKER = 'wss://broker.hivemq.com:8884/mqtt';

function sharedStatusLabel() {
  return { online: 'Shared display online', connecting: 'Connecting shared display…', offline: 'Shared display offline' }[state.sharedStatus] || 'Shared display offline';
}
function updateSharedStatusUi() {
  document.querySelectorAll('[data-sync-status]').forEach(el => {
    el.textContent = sharedStatusLabel();
    el.dataset.state = state.sharedStatus;
  });
}
function receiveSharedDisplay(message) {
  if (!message || typeof message !== 'object' || !Array.isArray(message.items)) return;
  const current = readDisplayState();
  if (Number(message.updatedAt || 0) < Number(current.updatedAt || 0)) return;
  saveStored('bible-display-state', message);
  if (parseHash().name === 'display') renderDisplayPayload(message);
  else if (document.querySelector('[data-preview-panel]')) refreshPreviewPanel();
}
function publishSharedMessage(topic, message, pendingKey) {
  if (!window.mqtt) return;
  if (!state.sharedClient) connectSharedDisplay();
  if (state.sharedClient?.connected) {
    state.sharedClient.publish(topic, JSON.stringify(message), { qos: 1, retain: true });
  } else {
    state.sharedPending[pendingKey] = { topic, message };
  }
}
function publishSharedDisplay(message) {
  publishSharedMessage(SHARED_DISPLAY_TOPIC, message, 'display');
}
function libraryUpdatedAt(key) {
  return Number(localStorage.getItem(`${key}-updated-at`) || 0);
}
function saveShortcutsLocal(items, updatedAt = Date.now()) {
  state.shortcuts = items;
  saveStored('bible-shortcuts', items);
  localStorage.setItem('bible-shortcuts-updated-at', String(updatedAt));
}
function publishShortcuts() {
  publishSharedMessage(SHARED_SHORTCUTS_TOPIC, {
    items: state.shortcuts,
    updatedAt: libraryUpdatedAt('bible-shortcuts'),
    sourceId: state.sharedClientId,
  }, 'shortcuts');
}
function saveNotesLocal(items, updatedAt = Date.now()) {
  state.notes = items;
  saveStored('bible-notes', items);
  localStorage.setItem('bible-notes-updated-at', String(updatedAt));
}
function publishNotes() {
  publishSharedMessage(SHARED_NOTES_TOPIC, {
    items: state.notes,
    updatedAt: libraryUpdatedAt('bible-notes'),
    sourceId: state.sharedClientId,
  }, 'notes');
}
function saveRecentsLocal(items, updatedAt = Date.now()) {
  state.recents = items;
  saveStored('bible-recent-verses', items);
  localStorage.setItem('bible-recent-verses-updated-at', String(updatedAt));
}
function publishRecents() {
  publishSharedMessage(SHARED_RECENTS_TOPIC, {
    items: state.recents,
    updatedAt: libraryUpdatedAt('bible-recent-verses'),
    sourceId: state.sharedClientId,
  }, 'recents');
}
function saveSongsLocal(items, updatedAt = Date.now()) {
  state.songs = items;
  saveStored('bible-songs', items);
  localStorage.setItem('bible-songs-updated-at', String(updatedAt));
}
function publishSongs() {
  publishSharedMessage(SHARED_SONGS_TOPIC, {
    items: state.songs,
    updatedAt: libraryUpdatedAt('bible-songs'),
    sourceId: state.sharedClientId,
  }, 'songs');
}
function receiveSharedLibrary(kind, message) {
  if (!message || !Array.isArray(message.items)) return;
  const config = {
    shortcuts: ['bible-shortcuts', saveShortcutsLocal],
    notes: ['bible-notes', saveNotesLocal],
    recents: ['bible-recent-verses', saveRecentsLocal],
    songs: ['bible-songs', saveSongsLocal],
  }[kind];
  if (!config) return;
  const [storageKey, saveLocal] = config;
  state.receivedSharedLibraries[kind] = true;
  if (message.sourceId === state.sharedClientId) return;
  if (Number(message.updatedAt || 0) < libraryUpdatedAt(storageKey)) return;
  saveLocal(message.items, Number(message.updatedAt || Date.now()));
  const routeName = parseHash().name;
  if (routeName === 'home' && !state.shortcutModal && !state.noteModal) renderHome();
  else if (routeName === 'songs' && !state.songModal) renderSongs();
}
function seedSharedLibraries() {
  setTimeout(() => {
    if (!state.sharedClient?.connected) return;
    if (!state.receivedSharedLibraries.shortcuts) publishShortcuts();
    if (!state.receivedSharedLibraries.notes) publishNotes();
    if (!state.receivedSharedLibraries.recents) publishRecents();
    if (!state.receivedSharedLibraries.songs) publishSongs();
  }, 5000);
}
function connectSharedDisplay() {
  if (!window.mqtt || state.sharedClient) return;
  state.sharedStatus = 'connecting';
  updateSharedStatusUi();
  try {
    const client = window.mqtt.connect(SHARED_DISPLAY_BROKER, {
      clientId: state.sharedClientId,
      clean: true,
      connectTimeout: 7000,
      reconnectPeriod: 2500,
    });
    state.sharedClient = client;
    client.on('connect', () => {
      state.sharedStatus = 'online';
      updateSharedStatusUi();
      [SHARED_DISPLAY_TOPIC, SHARED_SHORTCUTS_TOPIC, SHARED_NOTES_TOPIC, SHARED_RECENTS_TOPIC, SHARED_SONGS_TOPIC].forEach(topic => client.subscribe(topic, { qos: 1 }));
      Object.values(state.sharedPending).forEach(pending => {
        client.publish(pending.topic, JSON.stringify(pending.message), { qos: 1, retain: true });
      });
      state.sharedPending = {};
      state.receivedSharedLibraries = { shortcuts: false, notes: false, recents: false, songs: false };
      seedSharedLibraries();
    });
    client.on('message', (topic, packet) => {
      try {
        const message = JSON.parse(packet.toString());
        if (topic === SHARED_DISPLAY_TOPIC) receiveSharedDisplay(message);
        else if (topic === SHARED_SHORTCUTS_TOPIC) receiveSharedLibrary('shortcuts', message);
        else if (topic === SHARED_NOTES_TOPIC) receiveSharedLibrary('notes', message);
        else if (topic === SHARED_RECENTS_TOPIC) receiveSharedLibrary('recents', message);
        else if (topic === SHARED_SONGS_TOPIC) receiveSharedLibrary('songs', message);
      } catch {}
    });
    client.on('close', () => {
      state.sharedStatus = 'offline';
      updateSharedStatusUi();
    });
    client.on('error', () => {
      state.sharedStatus = 'offline';
      updateSharedStatusUi();
    });
  } catch {
    state.sharedStatus = 'offline';
    updateSharedStatusUi();
  }
}

function publishDisplay(payload) {
  const message = { ...payload, updatedAt: Date.now(), sourceId: state.sharedClientId };
  saveStored('bible-display-state', message);
  getDisplayChannel()?.postMessage(message);
  publishSharedDisplay(message);
  if (parseHash().name === 'display') renderDisplayPayload(message);
  else if (document.querySelector('[data-preview-panel]')) refreshPreviewPanel();
}
function openDisplayWindow() {
  if (state.displayWindow && !state.displayWindow.closed) {
    return state.displayWindow;
  }
  const url = displayLink();
  const win = window.open(url, 'BibleSecondScreen', 'popup=yes,width=1280,height=720');
  if (!win) {
    showToast('Popup blocked. Allow popups, then press Open second screen again.');
    return null;
  }
  state.displayWindow = win;
  win.focus();
  if ('getScreenDetails' in window) {
    window.getScreenDetails().then(details => {
      const other = details.screens.find(screen => screen !== details.currentScreen && !screen.isPrimary)
        || details.screens.find(screen => screen !== details.currentScreen)
        || details.screens[1];
      if (!other || win.closed) return;
      const left = other.availLeft ?? other.left ?? 0;
      const top = other.availTop ?? other.top ?? 0;
      const width = other.availWidth ?? other.width ?? 1280;
      const height = other.availHeight ?? other.height ?? 720;
      try {
        win.moveTo(left, top);
        win.resizeTo(width, height);
        win.focus();
      } catch {}
    }).catch(() => {});
  }
  return win;
}
function refKey(ref) {
  return `${ref.book}/${ref.chapter}/${ref.verse}`;
}
function parseRefKey(key) {
  const [book, chapter, verse] = String(key).split('/').map(Number);
  return { book, chapter, verse };
}
function normalizeRefs(refs) {
  const unique = new Map();
  for (const ref of refs) {
    if (ref && ref.book && ref.chapter && ref.verse) unique.set(refKey(ref), { book: Number(ref.book), chapter: Number(ref.chapter), verse: Number(ref.verse) });
  }
  return [...unique.values()].sort((a, b) => a.book - b.book || a.chapter - b.chapter || a.verse - b.verse);
}
function formatRef(ref) {
  const meta = bookMeta(ref.book);
  return meta ? `${meta.english} ${ref.chapter}:${ref.verse}` : `Book ${ref.book} ${ref.chapter}:${ref.verse}`;
}
async function buildDisplayItems(refs) {
  const normalized = normalizeRefs(refs);
  const items = [];
  for (const ref of normalized) {
    const meta = bookMeta(ref.book);
    if (!meta || !meta.unitRanges[ref.chapter - 1]) continue;
    const book = await loadBook(ref.book);
    const row = (book.chapters[ref.chapter - 1] || []).find(item => ref.verse >= item[0] && ref.verse <= item[1]);
    if (!row) continue;
    const [start, end, english, telugu] = row;
    items.push({
      book: meta.id,
      chapter: ref.chapter,
      start,
      end,
      english,
      telugu,
      englishBook: meta.english,
      teluguBook: meta.telugu,
    });
  }
  return consolidateItems(items);
}
function consolidateItems(items) {
  const unique = new Map();
  for (const item of items) unique.set(`${item.book}/${item.chapter}/${item.start}`, item);
  const sorted = [...unique.values()].sort((a, b) => a.book - b.book || a.chapter - b.chapter || a.start - b.start);
  const groups = [];
  for (const item of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.book === item.book && last.chapter === item.chapter && item.start === last.end + 1) {
      last.end = Math.max(last.end, item.end);
      last.english = `${last.english}

${item.english}`;
      last.telugu = `${last.telugu}

${item.telugu}`;
    } else {
      groups.push({ ...item });
    }
  }
  for (const item of groups) {
    const numbers = verseNumberLabel(item.start, item.end);
    item.reference = `${item.englishBook} ${item.chapter}:${numbers}`;
    item.teluguReference = `${item.teluguBook} ${item.chapter}:${numbers}`;
  }
  return groups;
}
function chapterGroupKey(refs) {
  if (!refs.length) return '';
  const first = refs[0];
  return refs.every(ref => ref.book === first.book && ref.chapter === first.chapter) ? `${first.book}/${first.chapter}` : '';
}
function entryChapterGroupKey(entry) {
  return chapterGroupKey(normalizeRefs(entry?.refs || []));
}
function recordRecent(refs) {
  const normalized = normalizeRefs(refs);
  if (!normalized.length) return;
  const groups = new Map();
  for (const ref of normalized) {
    const key = `${ref.book}/${ref.chapter}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(ref);
  }
  const now = Date.now();
  for (const [chapterKey, chapterRefs] of [...groups.entries()].reverse()) {
    const label = chapterRefs.map(formatRef).join('  •  ');
    state.recents = state.recents.filter(entry => entryChapterGroupKey(entry) !== chapterKey);
    state.recents.unshift({ id: makeId(), refs: chapterRefs, label, chapterKey, openedAt: now });
  }
  state.recents = state.recents.slice(0, 12);
  saveRecentsLocal(state.recents);
  publishRecents();
  if (parseHash().name === 'home' && !state.shortcutModal && !state.noteModal) renderHome();
}

async function sendRefsToDisplay(refs, { remember = true } = {}) {
  const normalized = normalizeRefs(refs);
  if (!normalized.length) {
    showToast('Choose at least one verse first');
    return;
  }
  const items = await buildDisplayItems(normalized);
  if (!items.length) {
    showToast('Verse not found');
    return;
  }
  state.currentRefs = normalized;
  saveStored('bible-current-refs', normalized);
  publishDisplay({ type: 'verses', items });
  if (remember) recordRecent(normalized);
  showToast(items.length === 1 ? 'Verse sent to second screen' : 'Verses sent to second screen');
}
function clearSecondScreen() {
  publishDisplay({ type: 'verses', items: [] });
  showToast('Second screen cleared');
}

function validPickerRef(ref) {
  const meta = bookMeta(ref?.book);
  if (!meta) return null;
  const chapter = clamp(Number(ref.chapter) || 1, 1, meta.chapterCount);
  const verse = clamp(Number(ref.verse) || 1, 1, meta.verseCounts[chapter - 1]);
  return { book: meta.id, chapter, verse };
}
function normalizePicker() {
  state.picker = validPickerRef(state.picker) || { book: 43, chapter: 3, verse: 16 };
  return state.picker;
}
function savePicker() {
  saveStored('bible-passage-picker', normalizePicker());
}
function displayItems() {
  return readDisplayState().items || [];
}
function summarizeText(text, limit = 150) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > limit ? `${clean.slice(0, limit - 1)}…` : clean;
}
function inferDisplayRef() {
  const stored = Array.isArray(state.currentRefs) ? validPickerRef(state.currentRefs[0]) : null;
  if (stored) return stored;
  const first = displayItems()[0];
  if (first) return validPickerRef({ book: first.book, chapter: first.chapter, verse: first.start });
  return normalizePicker();
}
function adjacentVerseRef(ref, delta) {
  const start = validPickerRef(ref);
  if (!start) return null;
  let { book, chapter, verse } = start;
  if (delta > 0) {
    const meta = bookMeta(book);
    if (verse < meta.verseCounts[chapter - 1]) verse += 1;
    else if (chapter < meta.chapterCount) { chapter += 1; verse = 1; }
    else if (book < state.books.length) {
      const next = bookMeta(book + 1);
      book = next.id; chapter = 1; verse = 1;
    } else return null;
  } else {
    if (verse > 1) verse -= 1;
    else if (chapter > 1) {
      chapter -= 1;
      verse = bookMeta(book).verseCounts[chapter - 1];
    } else if (book > 1) {
      const previous = bookMeta(book - 1);
      book = previous.id;
      chapter = previous.chapterCount;
      verse = previous.verseCounts[chapter - 1];
    } else return null;
  }
  return { book, chapter, verse };
}
function previewPanelHtml() {
  const payload = readDisplayState();
  const items = payload.items || [];
  const notes = payload.type === 'notes' && Array.isArray(payload.notes) ? payload.notes : [];
  const song = payload.type === 'song' && payload.song ? payload.song : null;
  const first = items[0];
  let title = 'Live preview';
  let body = '<p class="preview-empty">Nothing is on the second screen yet.</p>';
  if (song) {
    const sections = Array.isArray(song.sections) ? song.sections : [];
    title = song.title || 'Song on screen';
    body = `<p class="preview-reference">${escapeHtml(song.title || 'Song')}</p><p class="preview-text note-preview-text">${escapeHtml(summarizeText(sections.map(section => section.lyrics).join('\n'), 165))}</p><p class="preview-subtext">${sections.length} lyric part${sections.length === 1 ? '' : 's'}</p>`;
  } else if (notes.length) {
    title = notes.length === 1 ? 'Prayer note on screen' : `${notes.length} prayer notes on screen`;
    body = notes.length === 1
      ? `<p class="preview-reference">${escapeHtml(notes[0].names || 'Prayer note')}</p><p class="preview-text note-preview-text">${escapeHtml(summarizeText(notes[0].note, 170))}</p><p class="preview-subtext">${escapeHtml([formatNoteDate(notes[0].date), formatNoteTime(notes[0].time)].filter(Boolean).join(' • '))}</p>`
      : `<div class="preview-list">${notes.map(note => `<span>${escapeHtml(note.names || 'Prayer note')}</span>`).join('')}</div>`;
  } else if (items.length) {
    title = items.length === 1 ? first.reference : `${items.length} passages on screen`;
    body = items.length === 1
      ? `<p class="preview-reference">${escapeHtml(first.reference)}</p><p class="preview-text">${escapeHtml(summarizeText(first.telugu, 145))}</p><p class="preview-subtext">${escapeHtml(summarizeText(first.english, 115))}</p>`
      : `<div class="preview-list">${items.map(item => `<span>${escapeHtml(item.reference)}</span>`).join('')}</div>`;
  }
  const verseControls = (notes.length || song) ? '' : `
      <div class="preview-actions">
        <button class="icon-text-button" type="button" data-action="display-prev" aria-label="Previous verse">‹ Prev</button>
        <button class="icon-text-button" type="button" data-action="display-next" aria-label="Next verse">Next ›</button>
      </div>`;
  return `
    <aside class="preview-panel" data-preview-panel>
      <div class="panel-heading"><span>${escapeHtml(title)}</span></div>
      <div class="preview-box">${body}</div>
      ${verseControls}
      <div class="preview-actions main-actions">
        <button class="button compact-primary" type="button" data-action="open-display">Open 2nd screen</button>
        <button class="button secondary-light" type="button" data-action="clear-display">Clear</button>
      </div>
    </aside>`;
}

function refreshPreviewPanel() {
  const panel = document.querySelector('[data-preview-panel]');
  if (panel) panel.outerHTML = previewPanelHtml();
}
function stepDisplayVerse(delta) {
  const current = inferDisplayRef();
  const target = adjacentVerseRef(current, delta);
  if (!target) {
    showToast(delta > 0 ? 'Already at the last verse' : 'Already at the first verse');
    return;
  }
  state.picker = target;
  savePicker();
  const chapterChanged = current.book !== target.book || current.chapter !== target.chapter;
  sendRefsToDisplay([target], { remember: chapterChanged });
  if (parseHash().name === 'home') renderHome();
}

function parseHash() {
  const hash = location.hash.replace(/^#\/?/, '');
  const parts = hash.split('/').filter(Boolean);
  return { name: parts[0] || 'home', parts };
}

function displayLink() {
  return `${location.origin}${location.pathname}${location.search}#/display`;
}
function goHomeSection(sectionId = null) {
  state.menuOpen = false;
  if (parseHash().name !== 'home') location.hash = '#/';
  else renderHome();
  if (sectionId) setTimeout(() => document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
}
function menuHtml() {
  return `
    <div class="menu-layer ${state.menuOpen ? 'open' : ''}" aria-hidden="${state.menuOpen ? 'false' : 'true'}">
      <button class="menu-backdrop" type="button" data-action="menu-close" aria-label="Close menu"></button>
      <aside class="menu-panel" aria-label="Bible menu">
        <div class="menu-title"><span class="brand-icon small">✝</span><div><strong>Bible</strong><small>Projection controls</small></div></div>
        <button class="menu-item primary-menu-item" type="button" data-action="open-display"><span>Open 2nd screen</span><small>projector window</small></button>
        <button class="menu-item" type="button" data-action="copy-display-link"><span>Copy display link</span><small>use on any device</small></button>
        <button class="menu-item" type="button" data-action="clear-display"><span>Clear display</span><small>white screen</small></button>
        <button class="menu-item" type="button" data-action="goto-home"><span>Operator home</span><small>fast verse picker</small></button>
        <button class="menu-item" type="button" data-action="goto-shortcuts"><span>Shortcut verses</span><small>add or edit</small></button>
        <button class="menu-item" type="button" data-action="goto-notes"><span>Prayer notes</span><small>show on screen</small></button>
        <button class="menu-item" type="button" data-action="goto-songs"><span>Songs</span><small>lyrics and projection</small></button>
        <button class="menu-item" type="button" data-action="goto-settings"><span>Settings</span><small>storage details</small></button>
      </aside>
    </div>`;
}
function hideSearchSuggestions() {
  document.querySelectorAll('[data-search-suggestions]').forEach(box => {
    box.hidden = true;
    box.innerHTML = '';
  });
}
function updateSearchSuggestions(input) {
  const box = input.closest('.search-form')?.querySelector('[data-search-suggestions]');
  if (!box) return;
  const query = normalizeSpaces(input.value || '');
  if (!query) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  const lower = query.toLocaleLowerCase();
  const direct = parseReference(query);
  const directHtml = direct ? `<button class="search-suggestion direct-suggestion" type="button" data-search-direct="${direct.type}/${direct.book}/${direct.chapter || ''}/${direct.verse || ''}">
      <strong>${escapeHtml(query)}</strong><span>${direct.type === 'verse' ? 'Show verse' : direct.type === 'chapter' ? 'Open chapter' : 'Open book'}</span>
    </button>` : '';
  const matches = state.books.filter(book => {
    const names = [book.english, book.telugu, ...(book.aliases || [])].map(name => normalizeSpaces(name).toLocaleLowerCase());
    return names.some(name => name.startsWith(lower) || (query.length > 2 && name.includes(lower)));
  }).slice(0, 7);
  const booksHtml = matches.map(book => `<button class="search-suggestion" type="button" data-search-book="${book.id}">
      <strong>${escapeHtml(book.english)}</strong><span>${escapeHtml(book.telugu)} • ${book.chapterCount} chapters</span>
    </button>`).join('');
  box.innerHTML = directHtml + booksHtml;
  box.hidden = !(directHtml || booksHtml);
}

function pageShell(content, searchValue = '') {
  return `
    <header class="topbar">
      <div class="top-left">
        <button class="hamburger ${state.menuOpen ? 'active' : ''}" type="button" data-action="menu-toggle" aria-label="Open menu" aria-expanded="${state.menuOpen ? 'true' : 'false'}"><span></span><span></span><span></span></button>
        <a class="brand" href="#/" aria-label="Bible home">
          <span class="brand-icon">✝</span>
          <span class="brand-text"><span>Bible</span><small>English • తెలుగు</small></span>
        </a>
      </div>
      <form class="search-form" role="search" aria-label="Bible search">
        <span class="search-icon">⌕</span>
        <input type="search" name="q" value="${escapeAttr(searchValue)}" autocomplete="off" enterkeyhint="search"
          placeholder="John 3:16, కీర్తనల గ్రంథము 23:1, or search" aria-label="Reference or word search">
        <button class="search-submit" type="submit">Open</button>
        <div class="search-suggestions" data-search-suggestions hidden></div>
      </form>
      <div class="top-actions">
        <button class="pill-control hide-small" type="button" data-action="font-reset" title="Reset reading size">Aa</button>
      </div>
    </header>
    ${menuHtml()}
    <main class="page">${content}</main>`;
}

function loadingShell(message = 'Loading…') {
  app.innerHTML = pageShell(`<div class="loading-line">${escapeHtml(message)}</div>`);
}
function errorShell(error) {
  app.innerHTML = pageShell(`<div class="error-box"><strong>Something went wrong.</strong><br>${escapeHtml(error.message || error)}</div>`);
}

function filteredBooks() {
  if (state.testamentFilter === 'all') return state.books;
  return state.books.filter(book => book.testament === state.testamentFilter);
}

function projectionSizeClass(items) {
  const characters = items.reduce((total, item) => total + item.telugu.length + item.english.length, 0);
  if (items.length === 1 && characters < 520) return 'size-large';
  if (characters < 1050) return 'size-medium';
  if (characters < 2100) return 'size-compact';
  return 'size-dense';
}
function renderDisplayPayload(payload) {
  document.title = 'Bible Display';
  const items = payload?.items || [];
  if (payload?.type === 'song') {
    const song = payload.song || {};
    const sections = Array.isArray(song.sections) ? song.sections.filter(section => section && section.lyrics) : [];
    if (!sections.length) {
      app.innerHTML = `<main class="projection-screen projection-waiting"><div class="waiting-mark">✝</div><h1>Bible</h1></main>`;
      return;
    }
    const lyricsLength = sections.reduce((total, section) => total + String(section.lyrics || '').length, 0);
    const density = lyricsLength < 650 ? 'song-large' : lyricsLength < 1400 ? 'song-medium' : 'song-compact';
    const sectionCards = sections.map((section, index) => `
      <section class="projection-song-section">
        <h3>${escapeHtml(section.label || `Part ${index + 1}`)}</h3>
        <p>${escapeHtml(section.lyrics || '')}</p>
      </section>`).join('');
    app.innerHTML = `
      <main class="projection-screen projection-song-screen ${density}">
        <div class="display-local-controls">
          <button type="button" data-action="font-down" aria-label="Smaller text">A−</button>
          <button type="button" data-action="font-up" aria-label="Larger text">A+</button>
          <button type="button" data-action="toggle-fullscreen" aria-label="Fullscreen">Full</button>
        </div>
        <div class="projection-song-content">
          <h2 class="projection-song-title">${escapeHtml(song.title || 'Song')}</h2>
          ${sectionCards}
        </div>
      </main>`;
    return;
  }
  if (payload?.type === 'notes') {
    const notes = Array.isArray(payload.notes) ? payload.notes : [];
    if (!notes.length) {
      app.innerHTML = `<main class="projection-screen projection-waiting"><div class="waiting-mark">✝</div><h1>Bible</h1></main>`;
      return;
    }
    const cards = notes.map(note => `
      <article class="projection-note-card">
        <h2>${escapeHtml(note.names || 'Prayer note')}</h2>
        <p>${escapeHtml(note.note || '')}</p>
        ${noteScheduleHtml(note)}
        ${note.address ? `<div class="projection-note-address">${escapeHtml(note.address)}</div>` : ''}
      </article>`).join('');
    app.innerHTML = `
      <main class="projection-screen projection-notes-screen notes-${Math.min(notes.length, 3)}">
        <div class="display-local-controls">
          <button type="button" data-action="font-down" aria-label="Smaller text">A−</button>
          <button type="button" data-action="font-up" aria-label="Larger text">A+</button>
          <button type="button" data-action="toggle-fullscreen" aria-label="Fullscreen">Full</button>
        </div>
        <div class="projection-notes-content">${cards}</div>
      </main>`;
    return;
  }
  if (!items.length) {
    app.innerHTML = `
      <main class="projection-screen projection-waiting">
        <div class="display-local-controls">
          <button type="button" data-action="font-down" aria-label="Smaller text">A−</button>
          <button type="button" data-action="font-up" aria-label="Larger text">A+</button>
          <button type="button" data-action="toggle-fullscreen" aria-label="Fullscreen">Full</button>
        </div>
        <div class="waiting-mark">✝</div>
        <h1>Bible</h1>
      </main>`;
    return;
  }
  const cards = items.map(item => `
    <article class="projection-item">
      <div class="projection-item-ref">${escapeHtml(item.reference)} <span>${escapeHtml(item.teluguReference)}</span></div>
      <p class="projection-te">${escapeHtml(item.telugu)}</p>
      <p class="projection-en">${escapeHtml(item.english)}</p>
    </article>`).join('');
  app.innerHTML = `
    <main class="projection-screen ${projectionSizeClass(items)}">
      <div class="display-local-controls">
        <button type="button" data-action="font-down" aria-label="Smaller text">A−</button>
        <button type="button" data-action="font-up" aria-label="Larger text">A+</button>
        <button type="button" data-action="toggle-fullscreen" aria-label="Fullscreen">Full</button>
      </div>
      <div class="projection-content">${cards}</div>
    </main>`;
}
function renderDisplay() {
  renderDisplayPayload(readDisplayState());
}

function shortcutReferenceText(shortcut) {
  return (shortcut.refs || []).map(formatRef).join('  •  ');
}
function shortcutsSectionHtml() {
  const cards = state.shortcuts.map(shortcut => {
    const refs = normalizeRefs(shortcut.refs || []);
    const verseButtons = refs.map(ref => `
      <button class="shortcut-verse-box" type="button" data-shortcut-verse="${escapeAttr(shortcut.id)}" data-ref="${escapeAttr(refKey(ref))}" title="Show only ${escapeAttr(formatRef(ref))}">
        <strong>${escapeHtml(formatRef(ref))}</strong><span>Show</span>
      </button>`).join('');
    return `
    <article class="shortcut-card">
      <div class="shortcut-card-head">
        <button class="shortcut-main" type="button" data-shortcut-open="${escapeAttr(shortcut.id)}" title="Show all verses in this shortcut">
          <strong>${escapeHtml(shortcut.label || shortcutReferenceText(shortcut))}</strong>
          <span>${refs.length > 1 ? `Show all ${refs.length} verses` : 'Show verse'}</span>
        </button>
        <div class="shortcut-actions">
          <button type="button" data-shortcut-edit="${escapeAttr(shortcut.id)}" aria-label="Edit ${escapeAttr(shortcut.label || 'shortcut')}">Edit</button>
          <button type="button" data-shortcut-delete="${escapeAttr(shortcut.id)}" aria-label="Delete ${escapeAttr(shortcut.label || 'shortcut')}">Delete</button>
        </div>
      </div>
      <div class="shortcut-verse-list">${verseButtons}</div>
    </article>`;
  }).join('');
  return `
    <section class="library-section compact-section" id="shortcuts">
      <div class="section-head slim">
        <div class="section-title"><h2>Shortcuts</h2><p>Tap one verse box or show the full shortcut.</p></div>
        <button class="button compact-primary" type="button" data-action="shortcut-add">+ Add</button>
      </div>
      <div class="shortcut-grid">${cards || '<div class="empty-state small-empty">No shortcuts yet. Add the verses your church uses often.</div>'}</div>
    </section>`;
}

function recentsSectionHtml() {
  const cards = state.recents.slice(0, 8).map(entry => `
    <button class="recent-card" type="button" data-recent-open="${escapeAttr(entry.id)}">
      <strong>${escapeHtml(entry.label || 'Recent verses')}</strong>
      <span>${new Date(entry.openedAt || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
    </button>`).join('');
  return `
    <section class="library-section compact-section" id="recent">
      <div class="section-head slim">
        <div class="section-title"><h2>Recent</h2><p>Recently shown passages.</p></div>
        ${state.recents.length ? `<div class="section-actions"><button class="pill-control small-pill" type="button" data-action="recents-show-all">Show all</button><button class="pill-control small-pill" type="button" data-action="clear-recents">Clear</button></div>` : ''}
      </div>
      <div class="recent-grid">${cards || '<div class="empty-state small-empty">Displayed verses appear here.</div>'}</div>
    </section>`;
}

function inputDateValue(date = new Date()) {
  const pad = number => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function inputTimeValue(date = new Date()) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
function formatNoteDate(value) {
  if (!value) return '';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  return `${String(date.getDate()).padStart(2, '0')} ${months[date.getMonth()]} ${date.getFullYear()} (${days[date.getDay()]})`;
}
function formatNoteTime(value) {
  if (!value) return '';
  const [hourText, minuteText] = value.split(':');
  const hour = Number(hourText);
  if (Number.isNaN(hour)) return value;
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 || 12;
  return `${String(hour12).padStart(2, '0')}:${minuteText || '00'}${suffix}`;
}
function noteScheduleHtml(note) {
  const parts = [];
  if (note.date) parts.push(`<span>${escapeHtml(formatNoteDate(note.date))}</span>`);
  if (note.time) parts.push(`<span>${escapeHtml(formatNoteTime(note.time))}</span>`);
  return parts.length ? `<div class="note-schedule">${parts.join('')}</div>` : '';
}
function notesSectionHtml() {
  const activeIds = new Set(state.notes.map(note => note.id));
  state.selectedNotes = new Set([...state.selectedNotes].filter(id => activeIds.has(id)));
  const cards = state.notes.map(note => `
    <article class="note-card">
      <div class="note-card-top">
        <label class="note-mark"><input type="checkbox" data-select-note="${escapeAttr(note.id)}" ${state.selectedNotes.has(note.id) ? 'checked' : ''}> Mark</label>
        <button class="note-show-button" type="button" data-note-show="${escapeAttr(note.id)}">Show</button>
      </div>
      <h3>${escapeHtml(note.names || 'Prayer note')}</h3>
      <p>${escapeHtml(note.note || '')}</p>
      ${noteScheduleHtml(note)}
      ${note.address ? `<div class="note-address">${escapeHtml(note.address)}</div>` : ''}
      <div class="note-actions">
        <button type="button" data-note-edit="${escapeAttr(note.id)}">Edit</button>
        <button type="button" data-note-delete="${escapeAttr(note.id)}">Delete</button>
      </div>
    </article>`).join('');
  return `
    <section class="library-section compact-section" id="notes">
      <div class="section-head slim">
        <div class="section-title"><h2>Prayer notes</h2><p>Mark notes and show them on screen 2.</p></div>
        <div class="section-actions">
          <button class="pill-control small-pill" type="button" data-action="notes-show-marked">Show marked</button>
          <button class="button compact-primary" type="button" data-action="note-add">+ Add</button>
        </div>
      </div>
      <div class="notes-grid">${cards || '<div class="empty-state small-empty">No prayer notes yet. Add names, date, time, and prayer details.</div>'}</div>
    </section>`;
}
function noteTimeParts(value) {
  const [hourText, minuteText] = String(value || '18:00').split(':');
  let hour = Number(hourText);
  if (Number.isNaN(hour)) hour = 18;
  const minute = String(Number(minuteText) || 0).padStart(2, '0').slice(0, 2);
  return {
    hour12: String(hour % 12 || 12),
    minute,
    meridiem: hour >= 12 ? 'PM' : 'AM',
  };
}
function noteMinuteOptions(selected) {
  const values = new Set(Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, '0')));
  values.add(selected);
  return [...values].sort();
}

function noteModalHtml() {
  if (!state.noteModal) return '';
  const modal = state.noteModal;
  return `
    <div class="modal-backdrop" data-note-modal-backdrop>
      <form class="shortcut-modal note-modal" data-note-form aria-label="Prayer note editor">
        <div class="modal-head"><h2>${modal.id ? 'Edit prayer note' : 'Add prayer note'}</h2><button type="button" data-action="note-close" aria-label="Close">×</button></div>
        <label class="field-label">Name(s)
          <input name="names" required value="${escapeAttr(modal.names || '')}" placeholder="Names or family" autocomplete="off">
        </label>
        <label class="field-label">Prayer note
          <textarea name="note" required rows="4" placeholder="Write the prayer request or announcement">${escapeHtml(modal.note || '')}</textarea>
        </label>
        <div class="picker-select-row">
          <label class="field-label">Date
            <input type="date" name="date" value="${escapeAttr(modal.date || '')}">
          </label>
          <div class="field-label">Time
            <div class="time-selects" aria-label="Choose time">
              <select name="timeHour" aria-label="Hour">${optionsHtml(Array.from({ length: 12 }, (_, index) => String(index + 1)), noteTimeParts(modal.time).hour12)}</select>
              <select name="timeMinute" aria-label="Minute">${optionsHtml(noteMinuteOptions(noteTimeParts(modal.time).minute), noteTimeParts(modal.time).minute)}</select>
              <select name="timeMeridiem" aria-label="AM or PM">${optionsHtml(['AM', 'PM'], noteTimeParts(modal.time).meridiem)}</select>
            </div>
          </div>
        </div>
        <label class="field-label">Address <span class="optional-label">optional</span>
          <input name="address" value="${escapeAttr(modal.address || '')}" placeholder="House, church, or place" autocomplete="off">
        </label>
        <div class="modal-actions">
          <button class="button secondary-light" type="button" data-action="note-close">Cancel</button>
          <button class="button compact-primary" type="submit">${modal.id ? 'Save changes' : 'Add note'}</button>
        </div>
      </form>
    </div>`;
}
function openNoteEditor(note = null) {
  state.noteModal = note ? { ...note } : {
    id: null,
    names: '',
    note: '',
    date: inputDateValue(),
    time: inputTimeValue(),
    address: '',
  };
  renderHome();
  setTimeout(() => document.querySelector('[data-note-form] input[name="names"]')?.focus(), 0);
}
function sendNotesToDisplay(notes) {
  const clean = notes.filter(note => note && (note.names || note.note)).map(note => ({
    id: note.id || makeId(),
    names: String(note.names || '').trim(),
    note: String(note.note || '').trim(),
    date: note.date || '',
    time: note.time || '',
    address: String(note.address || '').trim(),
  }));
  if (!clean.length) {
    showToast('Mark at least one prayer note');
    return;
  }
  publishDisplay({ type: 'notes', items: [], notes: clean });
  showToast(clean.length === 1 ? 'Prayer note sent to second screen' : 'Prayer notes sent to second screen');
}
function handleNoteSubmit(form) {
  const data = new FormData(form);
  const note = {
    id: state.noteModal?.id || makeId(),
    names: String(data.get('names') || '').trim(),
    note: String(data.get('note') || '').trim(),
    date: String(data.get('date') || ''),
    time: (() => {
      const hour12 = Number(data.get('timeHour') || 6);
      const minute = String(data.get('timeMinute') || '00').padStart(2, '0');
      const meridiem = String(data.get('timeMeridiem') || 'PM');
      const hour24 = meridiem === 'PM' ? (hour12 % 12) + 12 : hour12 % 12;
      return `${String(hour24).padStart(2, '0')}:${minute}`;
    })(),
    address: String(data.get('address') || '').trim(),
    updatedAt: Date.now(),
  };
  if (!note.names || !note.note) {
    showToast('Add names and prayer note');
    return;
  }
  if (state.noteModal?.id) {
    const index = state.notes.findIndex(item => item.id === state.noteModal.id);
    if (index >= 0) state.notes[index] = note;
  } else {
    state.notes.unshift(note);
  }
  saveNotesLocal(state.notes);
  publishNotes();
  state.noteModal = null;
  renderHome();
  showToast('Prayer note saved');
}


function normalizeSongSections(sections) {
  return (Array.isArray(sections) ? sections : []).map((section, index) => ({
    id: section?.id || makeId(),
    label: String(section?.label || `Part ${index + 1}`).trim() || `Part ${index + 1}`,
    lyrics: String(section?.lyrics || '').trim(),
  })).filter(section => section.lyrics);
}
function songModalHtml() {
  if (!state.songModal) return '';
  const modal = state.songModal;
  const sections = Array.isArray(modal.sections) && modal.sections.length ? modal.sections : [{ id: makeId(), label: 'Chorus', lyrics: '' }];
  const parts = sections.map((section, index) => `
    <div class="song-part-editor" data-song-part>
      <div class="song-part-head">
        <label class="field-label">Part name
          <input name="partLabel" value="${escapeAttr(section.label || `Part ${index + 1}`)}" placeholder="Chorus, Verse 1, Bridge" autocomplete="off">
        </label>
        <button class="song-remove-part" type="button" data-action="song-remove-part" aria-label="Remove lyrics part">×</button>
      </div>
      <label class="field-label">Lyrics
        <textarea name="partLyrics" rows="5" placeholder="Type this song part lyrics">${escapeHtml(section.lyrics || '')}</textarea>
      </label>
    </div>`).join('');
  return `
    <div class="modal-backdrop" data-song-modal-backdrop>
      <form class="shortcut-modal song-modal" data-song-form aria-label="Song lyrics editor">
        <div class="modal-head"><h2>${modal.id ? 'Edit song' : 'Add song'}</h2><button type="button" data-action="song-close" aria-label="Close">×</button></div>
        <label class="field-label">Song name
          <input name="title" required value="${escapeAttr(modal.title || '')}" placeholder="Song name" autocomplete="off">
        </label>
        <div class="song-parts-list" data-song-parts>${parts}</div>
        <button class="button secondary-light add-passage-button" type="button" data-action="song-add-part">+ Add lyrics part</button>
        <p class="modal-help">Add lyrics part by part — for example Chorus, Verse 1, Verse 2, or Bridge.</p>
        <div class="modal-actions">
          <button class="button secondary-light" type="button" data-action="song-close">Cancel</button>
          <button class="button compact-primary" type="submit">${modal.id ? 'Save changes' : 'Add song'}</button>
        </div>
      </form>
    </div>`;
}
function openSongEditor(song = null) {
  state.songModal = song ? {
    ...song,
    sections: (song.sections || []).map(section => ({ ...section })),
  } : {
    id: null,
    title: '',
    sections: [{ id: makeId(), label: 'Chorus', lyrics: '' }],
  };
  renderSongs();
  setTimeout(() => document.querySelector('[data-song-form] input[name="title"]')?.focus(), 0);
}
function captureSongModal() {
  const form = document.querySelector('[data-song-form]');
  if (!form || !state.songModal) return;
  state.songModal.title = form.querySelector('input[name="title"]')?.value || '';
  state.songModal.sections = [...form.querySelectorAll('[data-song-part]')].map((part, index) => ({
    id: state.songModal.sections?.[index]?.id || makeId(),
    label: part.querySelector('input[name="partLabel"]')?.value || `Part ${index + 1}`,
    lyrics: part.querySelector('textarea[name="partLyrics"]')?.value || '',
  }));
}
function songPartEditorHtml(section, index) {
  return `
    <div class="song-part-editor" data-song-part>
      <div class="song-part-head">
        <label class="field-label">Part name
          <input name="partLabel" value="${escapeAttr(section.label || `Part ${index + 1}`)}" placeholder="Chorus, Verse 1, Bridge" autocomplete="off">
        </label>
        <button class="song-remove-part" type="button" data-action="song-remove-part" aria-label="Remove lyrics part">×</button>
      </div>
      <label class="field-label">Lyrics
        <textarea name="partLyrics" rows="5" placeholder="Type this song part lyrics">${escapeHtml(section.lyrics || '')}</textarea>
      </label>
    </div>`;
}
function sendSongToDisplay(song, sectionId = null) {
  const sections = normalizeSongSections(song?.sections).filter(section => !sectionId || section.id === sectionId);
  if (!sections.length) {
    showToast('Add lyrics before showing this song');
    return;
  }
  publishDisplay({
    type: 'song',
    items: [],
    song: {
      id: song.id || makeId(),
      title: String(song.title || 'Song').trim() || 'Song',
      sections,
    },
  });
  showToast(sectionId ? 'Song part sent to second screen' : 'Song sent to second screen');
}
function handleSongSubmit(form) {
  const title = String(form.querySelector('input[name="title"]')?.value || '').trim();
  const sections = [...form.querySelectorAll('[data-song-part]')].map((part, index) => ({
    id: state.songModal?.sections?.[index]?.id || makeId(),
    label: String(part.querySelector('input[name="partLabel"]')?.value || '').trim() || `Part ${index + 1}`,
    lyrics: String(part.querySelector('textarea[name="partLyrics"]')?.value || '').trim(),
  })).filter(section => section.lyrics);
  if (!title) {
    showToast('Add song name');
    return;
  }
  if (!sections.length) {
    showToast('Add at least one lyrics part');
    return;
  }
  const song = {
    id: state.songModal?.id || makeId(),
    title,
    sections,
    updatedAt: Date.now(),
  };
  if (state.songModal?.id) {
    const index = state.songs.findIndex(item => item.id === state.songModal.id);
    if (index >= 0) state.songs[index] = song;
    else state.songs.unshift(song);
  } else {
    state.songs.unshift(song);
  }
  saveSongsLocal(state.songs);
  publishSongs();
  state.songModal = null;
  renderSongs();
  showToast('Song saved');
}
function renderSongs() {
  document.title = 'Songs | Bible';
  const cards = state.songs.map(song => {
    const sections = normalizeSongSections(song.sections);
    const partRows = sections.map(section => `
      <div class="song-part-row">
        <div><strong>${escapeHtml(section.label)}</strong><span>${escapeHtml(summarizeText(section.lyrics, 82))}</span></div>
        <button type="button" data-song-part-show="${escapeAttr(song.id)}/${escapeAttr(section.id)}">Show</button>
      </div>`).join('');
    return `
      <article class="song-card">
        <div class="song-card-head">
          <div><h3>${escapeHtml(song.title || 'Song')}</h3><p>${sections.length} lyric part${sections.length === 1 ? '' : 's'}</p></div>
          <button class="song-show-button" type="button" data-song-show="${escapeAttr(song.id)}">Show</button>
        </div>
        <div class="song-parts-preview">${partRows || '<div class="empty-state small-empty">No lyrics parts yet.</div>'}</div>
        <div class="song-actions">
          <button type="button" data-song-edit="${escapeAttr(song.id)}">Edit</button>
          <button type="button" data-song-delete="${escapeAttr(song.id)}">Delete</button>
        </div>
      </article>`;
  }).join('');
  app.innerHTML = pageShell(`
    <div class="crumb-row"><nav class="crumbs"><a href="#/">Home</a><span>›</span><span>Songs</span></nav></div>
    <div class="songs-layout">
      <section class="songs-panel themed-panel">
        <div class="section-head slim">
          <div class="section-title"><h2>Songs</h2><p>Add lyrics part by part and show them on screen 2.</p></div>
          <button class="button compact-primary" type="button" data-action="song-add">+ Add song</button>
        </div>
        <div class="songs-grid">${cards || '<div class="empty-state small-empty">No songs yet. Add song names and lyrics parts.</div>'}</div>
      </section>
      <div class="songs-sidebar">${previewPanelHtml()}</div>
    </div>
    ${songModalHtml()}`);
}
function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value >= 1073741824) return `${(value / 1073741824).toFixed(2)} GB`;
  if (value >= 1048576) return `${(value / 1048576).toFixed(1)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${Math.round(value)} B`;
}
function localStorageBytes() {
  let total = 0;
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    total += String(key).length + String(localStorage.getItem(key) || '').length;
  }
  return total * 2;
}
async function renderSettings() {
  document.title = 'Settings | Bible';
  const appBytes = localStorageBytes();
  let usage = 0;
  let quota = 0;
  try {
    const estimate = await navigator.storage?.estimate?.() || {};
    usage = Number(estimate.usage) || 0;
    quota = Number(estimate.quota) || 0;
  } catch {}
  usage = Math.max(usage, appBytes);
  const available = Math.max(0, quota - usage);
  const percent = quota ? Math.min(100, Math.round((usage / quota) * 100)) : 0;
  app.innerHTML = pageShell(`
    <div class="crumb-row"><nav class="crumbs"><a href="#/">Home</a><span>›</span><span>Settings</span></nav></div>
    <section class="settings-panel themed-panel">
      <div class="section-head slim">
        <div class="section-title"><h2>Settings</h2><p>Storage and app information for this device.</p></div>
      </div>
      <div class="storage-grid">
        <article class="storage-card wide-storage-card">
          <span>Browser storage used</span>
          <strong>${formatBytes(usage)}</strong>
          <div class="storage-meter"><i style="width:${percent}%"></i></div>
          <p>${percent}% used${quota ? ` of ${formatBytes(quota)}` : ''}</p>
        </article>
        <article class="storage-card">
          <span>Storage available</span><strong>${quota ? formatBytes(available) : 'Not reported'}</strong><p>Available to this browser on this device.</p>
        </article>
        <article class="storage-card">
          <span>Bible app data</span><strong>${formatBytes(appBytes)}</strong><p>Shortcuts, notes, songs, recents, and settings saved here.</p>
        </article>
      </div>
      <div class="settings-note">Storage is device/browser specific. Songs, shortcuts, notes, and recents synchronize online, but each device also keeps its own local copy.</div>
    </section>`);
}

function optionsHtml(values, selected, labeler = value => value) {
  return values.map(value => `<option value="${escapeAttr(value)}" ${Number(value) === Number(selected) ? 'selected' : ''}>${escapeHtml(labeler(value))}</option>`).join('');
}
function modalPickerRef(modal) {
  return validPickerRef(modal.picker) || validPickerRef((modal.draftRefs || [])[0]) || normalizePicker();
}
function shortcutModalHtml() {
  if (!state.shortcutModal) return '';
  const modal = state.shortcutModal;
  modal.draftRefs = normalizeRefs(modal.draftRefs || []);
  const picker = modalPickerRef(modal);
  modal.picker = picker;
  const meta = bookMeta(picker.book);
  const chapters = Array.from({ length: meta.chapterCount }, (_, index) => index + 1);
  const verseCount = meta.verseCounts[picker.chapter - 1];
  const verses = Array.from({ length: verseCount }, (_, index) => index + 1);
  const chips = modal.draftRefs.map((ref, index) => `
    <span class="selected-passage"><strong>${escapeHtml(formatRef(ref))}</strong><button type="button" data-shortcut-remove="${index}" aria-label="Remove ${escapeAttr(formatRef(ref))}">×</button></span>`).join('');
  return `
    <div class="modal-backdrop" data-modal-backdrop>
      <form class="shortcut-modal" data-shortcut-form aria-label="Shortcut verse editor">
        <div class="modal-head"><h2>${modal.id ? 'Edit shortcut' : 'Add shortcut'}</h2><button type="button" data-action="shortcut-close" aria-label="Close">×</button></div>
        <label class="field-label">Shortcut name
          <input name="label" value="${escapeAttr(modal.label || '')}" placeholder="Sunday opening verse" autocomplete="off">
        </label>
        <div class="guided-picker" aria-label="Choose Bible passage">
          <label class="field-label">Bible book
            <select data-shortcut-picker-book>${optionsHtml(state.books.map(book => book.id), picker.book, id => { const book = bookMeta(id); return `${book.english} • ${book.telugu}`; })}</select>
          </label>
          <div class="picker-select-row">
            <label class="field-label">Chapter
              <select data-shortcut-picker-chapter>${optionsHtml(chapters, picker.chapter)}</select>
            </label>
            <label class="field-label">Verse
              <select data-shortcut-picker-verse>${optionsHtml(verses, picker.verse)}</select>
            </label>
          </div>
          <button class="button secondary-light add-passage-button" type="button" data-action="shortcut-add-passage">+ Add this verse</button>
        </div>
        <div class="selected-passages ${modal.draftRefs.length ? '' : 'empty'}">${chips || '<span>No verses selected yet.</span>'}</div>
        <p class="modal-help">Choose the book, chapter, and verse — no typing needed. Add one or more verses, then save.</p>
        <div class="modal-actions">
          <button class="button secondary-light" type="button" data-action="shortcut-close">Cancel</button>
          <button class="button compact-primary" type="submit">${modal.id ? 'Save changes' : 'Add shortcut'}</button>
        </div>
      </form>
    </div>`;
}

function passagePickerHtml() {
  const ref = normalizePicker();
  const meta = bookMeta(ref.book);
  const chapterButtons = Array.from({ length: meta.chapterCount }, (_, index) => {
    const chapter = index + 1;
    return `<button type="button" class="number-tile ${chapter === ref.chapter ? 'active' : ''}" data-picker-chapter="${chapter}">${chapter}</button>`;
  }).join('');
  const verseCount = meta.verseCounts[ref.chapter - 1];
  const verseButtons = Array.from({ length: verseCount }, (_, index) => {
    const verse = index + 1;
    return `<button type="button" class="number-tile verse-tile ${verse === ref.verse ? 'active' : ''}" data-picker-verse="${verse}">${verse}</button>`;
  }).join('');
  return `
    <section class="passage-panel">
      <div class="panel-heading passage-heading"><span>Fast verse picker</span><small>${escapeHtml(formatRef(ref))}</small></div>
      <label class="field-label book-picker-label">Bible book
        <select data-picker-book>${optionsHtml(state.books.map(book => book.id), ref.book, id => { const book = bookMeta(id); return `${book.english} • ${book.telugu}`; })}</select>
      </label>
      <div class="picker-block">
        <div class="picker-label"><span>Chapter</span><strong>${ref.chapter}</strong></div>
        <div class="number-grid chapter-numbers">${chapterButtons}</div>
      </div>
      <div class="picker-block">
        <div class="picker-label"><span>Verse</span><strong>${ref.verse}</strong></div>
        <div class="number-grid verse-numbers">${verseButtons}</div>
      </div>
      <div class="picker-footer">
        <span>Select a verse number — the second screen updates automatically.</span>
        <a href="${readHref(ref.book, ref.chapter)}">Read chapter</a>
      </div>
    </section>`;
}
function renderHome() {
  document.title = 'Bible | English Telugu';
  const cards = filteredBooks().map(book => `
    <a class="book-card" href="${bookHref(book.id)}">
      <span class="book-number">${book.id}</span>
      <span class="book-names"><strong>${escapeHtml(book.english)}</strong><span>${escapeHtml(book.telugu)}</span></span>
      <span class="book-meta">${book.chapterCount} ch. <span class="chevron">›</span></span>
    </a>`).join('');
  app.innerHTML = pageShell(`
    <div class="operator-layout">
      <div class="operator-primary">
        ${passagePickerHtml()}
        ${shortcutsSectionHtml()}
        ${notesSectionHtml()}
        ${recentsSectionHtml()}
      </div>
      <div class="operator-sidebar">
        ${previewPanelHtml()}
      </div>
    </div>
    <section id="books" class="library-section books-section">
      <div class="section-head slim">
        <div class="section-title"><h2>Books of the Bible</h2><p>66 books in English and Telugu</p></div>
        <div class="testament-tabs" role="group" aria-label="Testament filter">
          ${['all', 'old', 'new'].map(filter => `<button type="button" class="${state.testamentFilter === filter ? 'active' : ''}" data-testament="${filter}">${filter === 'all' ? 'All' : filter === 'old' ? teluguUi.old : teluguUi.new}</button>`).join('')}
        </div>
      </div>
      <div class="book-grid">${cards}</div>
    </section>
    <p class="footer-note">English text: King James Version (public domain). Telugu text: <a href="http://www.freebiblesindia.in" target="_blank" rel="noopener">Free Bibles India</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. <a href="https://app.devin.ai/sessions/b6e9ba4ebc744537a47951d02ff63abe">Request changes</a></p>
    ${shortcutModalHtml()}
    ${noteModalHtml()}`);
}
async function renderBook(bookId) {
  const meta = bookMeta(bookId);
  if (!meta) throw new Error('Book not found');
  document.title = `${meta.english} | Bible`;
  const selectedChapter = clamp(Number(state.bookBrowse[meta.id]) || 1, 1, meta.chapterCount);
  state.bookBrowse[meta.id] = selectedChapter;
  saveStored('bible-book-browse', state.bookBrowse);
  const book = await loadBook(meta.id);
  const rows = book.chapters[selectedChapter - 1] || [];
  const inlineVerses = rows.map(row => {
    const [verse, end] = row;
    const key = refKey({ book: meta.id, chapter: selectedChapter, verse });
    return `<article class="inline-verse-row" id="verse-${meta.id}-${selectedChapter}-${verse}">
      <div class="inline-verse-number">${escapeHtml(verseNumberLabel(verse, end))}</div>
      <div class="inline-verse-text">${verseTextHtml(row, 'both')}</div>
      <button class="inline-show-button" type="button" data-open-verse data-ref="${key}">Show</button>
    </article>`;
  }).join('');
  const chapterButtons = Array.from({ length: meta.chapterCount }, (_, index) => {
    const chapter = index + 1;
    return `<button type="button" class="number-tile ${chapter === selectedChapter ? 'active' : ''}" data-book-browse-chapter="${chapter}">${chapter}</button>`;
  }).join('');
  const verseCount = meta.verseCounts[selectedChapter - 1];
  const verseButtons = Array.from({ length: verseCount }, (_, index) => {
    const verse = index + 1;
    return `<a class="number-tile verse-number-link" href="${verseHref(meta.id, selectedChapter, verse)}">${verse}</a>`;
  }).join('');
  app.innerHTML = pageShell(`
    <div class="crumb-row">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Books</a><span>›</span><span>${escapeHtml(meta.english)}</span></nav>
    </div>
    <div class="book-page-layout">
    <section class="book-browser-panel">
      <div class="book-browser-head">
        <div><h1>${escapeHtml(meta.english)}</h1><p>${escapeHtml(meta.telugu)}</p></div>
        <a class="button compact-primary show-all-button" href="${readHref(meta.id, selectedChapter)}">Show all</a>
      </div>
      <div class="book-browser-grid">
        <div class="book-chapter-picker">
          <div class="picker-label"><span>Chapter</span><strong>${selectedChapter}</strong></div>
          <div class="number-grid chapter-numbers book-chapter-numbers">${chapterButtons}</div>
        </div>
        <div class="book-verse-picker">
          <div class="picker-label"><span>Verse numbers</span><strong>${verseCount}</strong></div>
          <div class="number-grid verse-numbers book-verse-numbers">${verseButtons}</div>
          <p class="book-picker-help">Tap a verse number to read it here. Press <strong>Show</strong> beside a verse to display only that verse on screen 2. Use <strong>Show all</strong> to read the full chapter.</p>
        </div>
      </div>
      <div class="inline-verses-section">
        <div class="picker-label"><span>Chapter ${selectedChapter} verses</span><strong>${rows.length}</strong></div>
        <div class="inline-verses-list">${inlineVerses || '<div class="empty-state small-empty">No verses found.</div>'}</div>
      </div>
    </section>
    <div class="book-preview-sidebar">${previewPanelHtml()}</div>
    </div>`);
}

function verseTextHtml(row, mode = 'both') {
  const [, , english, telugu] = row;
  const teluguHtml = `<p class="text-te">${escapeHtml(telugu)}</p>`;
  const englishHtml = `<p class="text-en">${escapeHtml(english)}</p>`;
  if (mode === 'telugu') return teluguHtml;
  if (mode === 'english') return englishHtml;
  return teluguHtml + englishHtml;
}

function selectionPanelHtml() {
  const count = state.selectedRefs.size;
  return `
    <div class="selection-panel ${count ? '' : 'is-empty'}" data-selection-panel>
      <span data-selection-count>${count} selected</span>
      <button type="button" data-action="show-selected" ${count ? '' : 'disabled'}>Show selected</button>
      <button type="button" data-action="clear-selected" ${count ? '' : 'disabled'}>Clear</button>
    </div>`;
}
function updateSelectionPanel() {
  const panel = document.querySelector('[data-selection-panel]');
  if (!panel) return;
  const count = state.selectedRefs.size;
  panel.classList.toggle('is-empty', count === 0);
  const countElement = panel.querySelector('[data-selection-count]');
  if (countElement) countElement.textContent = `${count} selected`;
  panel.querySelectorAll('button').forEach(button => { button.disabled = count === 0; });
}
function toggleVerseSelection(key, checked) {
  if (checked) state.selectedRefs.set(key, parseRefKey(key));
  else state.selectedRefs.delete(key);
  updateSelectionPanel();
}
function clearVerseSelection() {
  state.selectedRefs.clear();
  document.querySelectorAll('[data-select-verse]').forEach(input => { input.checked = false; });
  updateSelectionPanel();
}

async function renderRead(bookId, chapterNumber) {
  const meta = bookMeta(bookId);
  if (!meta) throw new Error('Book not found');
  const chapter = clamp(Number(chapterNumber) || 1, 1, meta.chapterCount);
  loadingShell(`Opening ${meta.english} ${chapter}…`);
  const book = await loadBook(meta.id);
  const rows = book.chapters[chapter - 1] || [];
  document.title = `${meta.english} ${chapter} | Bible`;
  const options = Array.from({ length: meta.chapterCount }, (_, index) => `<option value="${index + 1}" ${index + 1 === chapter ? 'selected' : ''}>${teluguUi.chapter} ${index + 1}</option>`).join('');
  const verseCards = rows.map(row => {
    const [verse, end] = row;
    const displayVerse = verseNumberLabel(verse, end);
    const key = refKey({ book: meta.id, chapter, verse });
    const checked = state.selectedRefs.has(key) ? 'checked' : '';
    return `<div class="verse-card" data-open-verse data-ref="${key}" tabindex="0" role="button" aria-label="Display ${escapeAttr(refLabel(meta, chapter, verse, end))} on second screen">
      <span class="verse-num">${displayVerse}</span>
      <span class="verse-texts">${verseTextHtml(row, state.languageMode)}</span>
      <span class="verse-actions">
        <label class="verse-check"><input type="checkbox" data-select-verse="${key}" ${checked}> Mark</label>
        <span class="open-hint">Display</span>
      </span>
    </div>`;
  }).join('');
  const prev = chapter > 1 ? chapter - 1 : null;
  const next = chapter < meta.chapterCount ? chapter + 1 : null;
  app.innerHTML = pageShell(`
    <div class="crumb-row">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Books</a><span>›</span><a href="${bookHref(meta.id)}">${escapeHtml(meta.english)}</a><span>›</span><span>${teluguUi.chapter} ${chapter}</span></nav>
    </div>
    <div class="reader-toolbar">
      <div class="chapter-picker">
        ${prev ? `<a class="nav-button" href="${readHref(meta.id, prev)}" aria-label="Previous chapter">‹</a>` : `<span class="nav-button" aria-hidden="true">‹</span>`}
        <select class="chapter-select" data-chapter-select="${meta.id}" aria-label="Choose chapter">${options}</select>
        ${next ? `<a class="nav-button" href="${readHref(meta.id, next)}" aria-label="Next chapter">›</a>` : `<span class="nav-button" aria-hidden="true">›</span>`}
      </div>
      <div>
        <strong>${escapeHtml(meta.english)} ${chapter}</strong><br><span style="color:var(--muted)">${escapeHtml(meta.telugu)} ${chapter}</span>
      </div>
      <div class="segmented" role="group" aria-label="Language display mode">
        ${['both', 'telugu', 'english'].map(mode => `<button type="button" class="${state.languageMode === mode ? 'active' : ''}" data-language-mode="${mode}">${mode === 'both' ? teluguUi.both : mode === 'telugu' ? teluguUi.telugu : teluguUi.english}</button>`).join('')}
      </div>
    </div>
    <div class="verse-list">${verseCards || '<div class="empty-state">No verses found.</div>'}</div>
    ${selectionPanelHtml()}`);
  localStorage.setItem('bible-last-read', JSON.stringify({ book: meta.id, chapter }));
}

function getVerseTarget(bookId, chapter, verse, direction) {
  const meta = bookMeta(bookId);
  if (!meta) return null;
  const ranges = meta.unitRanges[chapter - 1] || [];
  const index = ranges.findIndex(([start, end]) => verse >= start && verse <= end);
  if (index < 0) return null;
  const targetIndex = index + direction;
  if (targetIndex >= 0 && targetIndex < ranges.length) {
    return { book: meta.id, chapter, verse: ranges[targetIndex][0] };
  }

  let targetBook = meta.id;
  let targetChapter = chapter + direction;
  if (direction > 0) {
    if (targetChapter > meta.chapterCount) {
      targetBook += 1;
      if (targetBook > state.books.length) return null;
      targetChapter = 1;
    }
    const targetMeta = bookMeta(targetBook);
    const targetRanges = targetMeta.unitRanges[targetChapter - 1] || [];
    return targetRanges.length ? { book: targetBook, chapter: targetChapter, verse: targetRanges[0][0] } : null;
  }

  if (targetChapter < 1) {
    targetBook -= 1;
    if (targetBook < 1) return null;
    const previousMeta = bookMeta(targetBook);
    targetChapter = previousMeta.chapterCount;
  }
  const targetMeta = bookMeta(targetBook);
  const targetRanges = targetMeta.unitRanges[targetChapter - 1] || [];
  return targetRanges.length ? { book: targetBook, chapter: targetChapter, verse: targetRanges[targetRanges.length - 1][0] } : null;
}

async function renderVerse(bookId, chapterNumber, verseNumber) {
  const meta = bookMeta(bookId);
  if (!meta) throw new Error('Book not found');
  const chapter = clamp(Number(chapterNumber) || 1, 1, meta.chapterCount);
  const requestedVerse = clamp(Number(verseNumber) || 1, 1, meta.verseCounts[chapter - 1]);
  const book = await loadBook(meta.id);
  const chapterRows = book.chapters[chapter - 1] || [];
  const rowIndex = chapterRows.findIndex(item => requestedVerse >= item[0] && requestedVerse <= item[1]);
  const row = chapterRows[rowIndex];
  if (!row) throw new Error('Verse not found');
  const [verse, end, english, telugu] = row;
  const displayVerse = verseNumberLabel(verse, end);
  const displayReference = refLabel(meta, chapter, verse, end);
  const teluguReference = `${meta.telugu} ${chapter}:${displayVerse}`;
  const previous = getVerseTarget(meta.id, chapter, verse, -1);
  const next = getVerseTarget(meta.id, chapter, verse, 1);
  document.title = `${displayReference} | Bible`;
  app.innerHTML = `
    <main class="fullscreen-verse">
      <header class="fullscreen-top">
        <button class="back-button" type="button" data-back-read="${meta.id}/${chapter}" aria-label="Back to chapter">
          <span aria-hidden="true">←</span><span>Back</span><span class="back-label-te">${teluguUi.back}</span>
        </button>
        <div class="display-actions" aria-label="Display controls">
          <button type="button" data-action="font-down" title="Smaller text" aria-label="Smaller text">A−</button>
          <button type="button" data-action="font-up" title="Larger text" aria-label="Larger text">A+</button>
          <button type="button" data-action="copy-verse" title="Copy verse" aria-label="Copy verse">Copy</button>
          <button type="button" data-action="toggle-fullscreen" title="Fullscreen" aria-label="Fullscreen">Full</button>
        </div>
      </header>
      <section class="fullscreen-body" data-verse-copy="${escapeAttr(`${telugu}\n\n${english}\n\n${displayReference} | ${teluguReference}`)}">
        <div class="reference-block">
          <div class="reference-kicker">${escapeHtml(teluguReference)}</div>
          <h1 class="fullscreen-reference">${escapeHtml(displayReference)}</h1>
        </div>
        <div class="fullscreen-texts">
          <p class="projection-text telugu">${escapeHtml(telugu)}</p>
          <p class="projection-text english">${escapeHtml(english)}</p>
        </div>
      </section>
      <footer>
        <div class="fullscreen-bottom">
          ${previous ? `<button class="verse-nav previous" type="button" data-verse-nav="${previous.book}/${previous.chapter}/${previous.verse}">‹ Previous</button>` : `<button class="verse-nav previous" type="button" disabled>‹ Previous</button>`}
          <div class="position-indicator">${chapter}:${displayVerse} • verse ${rowIndex + 1} of ${chapterRows.length}</div>
          ${next ? `<button class="verse-nav next" type="button" data-verse-nav="${next.book}/${next.chapter}/${next.verse}">Next ›</button>` : `<button class="verse-nav next" type="button" disabled>Next ›</button>`}
        </div>
        <div class="shortcut-help">Keyboard: ← previous, → next, Esc back, +/- text size</div>
      </footer>
    </main>`;
}

function normalizeSpaces(text) { return text.trim().replace(/\s+/g, ' '); }
function parseReference(query) {
  const input = normalizeSpaces(query);
  if (!input) return null;
  const lower = input.toLocaleLowerCase();
  const candidates = [];
  for (const book of state.books) {
    const aliases = [...new Set([book.english, book.telugu, ...(book.aliases || [])])]
      .map(alias => normalizeSpaces(alias).toLocaleLowerCase())
      .sort((a, b) => b.length - a.length);
    for (const alias of aliases) {
      if (!alias || !lower.startsWith(alias)) continue;
      const suffix = input.slice(alias.length).trim();
      if (!suffix) {
        candidates.push({ type: 'book', book: book.id, score: alias.length });
        continue;
      }
      const boundary = input[alias.length] === ' ' || /^\d/.test(suffix);
      if (!boundary) continue;
      let match = suffix.match(/^(\d{1,3})(?:\s*[:.]\s*|\s+)(\d{1,3})$/);
      if (match) {
        candidates.push({ type: 'verse', book: book.id, chapter: Number(match[1]), verse: Number(match[2]), score: alias.length });
        continue;
      }
      match = suffix.match(/^(\d{1,3})$/);
      if (match) candidates.push({ type: 'chapter', book: book.id, chapter: Number(match[1]), score: alias.length });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const found = candidates[0];
  if (!found) return null;
  const meta = bookMeta(found.book);
  if (!meta) return null;
  if (found.type === 'book') return found;
  if (found.chapter < 1 || found.chapter > meta.chapterCount) return null;
  if (found.type === 'chapter') return found;
  if (found.verse < 1 || found.verse > meta.verseCounts[found.chapter - 1]) return null;
  return found;
}

function makeSnippet(text, query) {
  const lower = text.toLocaleLowerCase();
  const q = query.toLocaleLowerCase();
  const index = lower.indexOf(q);
  if (index < 0) return escapeHtml(text.slice(0, 170));
  const start = Math.max(0, index - 55);
  const end = Math.min(text.length, index + query.length + 95);
  return `${start ? '…' : ''}${escapeHtml(text.slice(start, index))}<mark>${escapeHtml(text.slice(index, index + query.length))}</mark>${escapeHtml(text.slice(index + query.length, end))}${end < text.length ? '…' : ''}`;
}

async function renderSearch(encodedQuery) {
  const query = decodeURIComponent(encodedQuery || '').trim();
  document.title = `Search: ${query} | Bible`;
  if (!query) return renderHome();
  const direct = parseReference(query);
  if (direct) {
    location.hash = direct.type === 'book' ? bookHref(direct.book).slice(1) : direct.type === 'chapter' ? readHref(direct.book, direct.chapter).slice(1) : verseHref(direct.book, direct.chapter, direct.verse).slice(1);
    return;
  }
  loadingShell('Searching the whole Bible…');
  const books = await loadAllBooks();
  const needle = query.toLocaleLowerCase();
  const results = [];
  for (const book of books) {
    for (let chapterIndex = 0; chapterIndex < book.chapters.length; chapterIndex++) {
      for (const row of book.chapters[chapterIndex]) {
        const [verse, end, english, telugu] = row;
        const inEnglish = english.toLocaleLowerCase().includes(needle);
        const inTelugu = telugu.toLocaleLowerCase().includes(needle);
        if (!inEnglish && !inTelugu) continue;
        results.push({ book, chapter: chapterIndex + 1, verse, end, english, telugu, inEnglish, inTelugu });
        if (results.length >= 150) break;
      }
      if (results.length >= 150) break;
    }
    if (results.length >= 150) break;
  }
  const cards = results.map(result => {
    const ref = `${result.book.english} ${result.chapter}:${verseNumberLabel(result.verse, result.end)}`;
    return `<a class="result-card" data-open-verse href="${verseHref(result.book.id, result.chapter, result.verse)}">
      <span class="result-ref">${escapeHtml(ref)} • ${escapeHtml(result.book.telugu)} ${result.chapter}:${verseNumberLabel(result.verse, result.end)}</span>
      <span class="text-te">${makeSnippet(result.telugu, query)}</span>
      <span class="text-en">${makeSnippet(result.english, query)}</span>
    </a>`;
  }).join('');
  app.innerHTML = pageShell(`
    <div class="crumb-row"><nav class="crumbs"><a href="#/">Home</a><span>›</span><span>Search</span></nav></div>
    <div class="section-title"><h2>Search results</h2><p class="results-summary">${results.length ? `${results.length}${results.length >= 150 ? '+' : ''} result${results.length === 1 ? '' : 's'} for “${escapeHtml(query)}”. Tap any result for fullscreen display.` : `No results for “${escapeHtml(query)}”.`}</p></div>
    <div class="result-list">${cards}</div>`, query);
}

async function route() {
  const token = ++state.renderToken;
  try {
    const { name, parts } = parseHash();
    if (name === 'home') renderHome();
    else if (name === 'display') renderDisplay();
    else if (name === 'book') await renderBook(Number(parts[1]));
    else if (name === 'read') await renderRead(Number(parts[1]), Number(parts[2]));
    else if (name === 'verse') await renderVerse(Number(parts[1]), Number(parts[2]), Number(parts[3]));
    else if (name === 'search') await renderSearch(parts.slice(1).join('/'));
    else if (name === 'songs') renderSongs();
    else if (name === 'settings') await renderSettings();
    else renderHome();
    if (token === state.renderToken && name !== 'verse') window.scrollTo({ top: 0 });
  } catch (error) {
    console.error(error);
    errorShell(error);
  }
}

function requestAppFullscreen() {
  if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
}
async function exitAppFullscreen() {
  if (document.fullscreenElement && document.exitFullscreen) {
    try { await document.exitFullscreen(); } catch {}
  }
}
async function copyCurrentVerse() {
  const holder = document.querySelector('[data-verse-copy]');
  if (!holder) return;
  const text = holder.dataset.verseCopy;
  try {
    await navigator.clipboard.writeText(text);
    showToast('Verse copied');
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
    showToast('Verse copied');
  }
}
function changeFont(delta) {
  state.readerScale = clamp(Number((state.readerScale + delta).toFixed(2)), .65, 1.8);
  localStorage.setItem('bible-reader-scale', state.readerScale);
  applyReaderScale();
}

function parseReferenceList(text) {
  const parts = text.split(/[;,\n]/).map(part => part.trim()).filter(Boolean);
  const refs = [];
  const invalid = [];
  for (const part of parts) {
    const parsed = parseReference(part);
    if (parsed?.type === 'verse') refs.push({ book: parsed.book, chapter: parsed.chapter, verse: parsed.verse });
    else invalid.push(part);
  }
  return { refs, invalid };
}
function shortcutRefsText(shortcut) {
  return (shortcut.refs || []).map(formatRef).join('; ');
}
function openShortcutEditor(shortcut = null) {
  const refs = normalizeRefs(shortcut?.refs || []);
  state.shortcutModal = {
    id: shortcut?.id || null,
    label: shortcut?.label || '',
    draftRefs: refs,
    picker: validPickerRef(refs[0]) || { ...normalizePicker() },
  };
  renderHome();
  setTimeout(() => document.querySelector('.shortcut-modal input')?.focus(), 0);
}
function captureShortcutModalLabel() {
  const input = document.querySelector('[data-shortcut-form] input[name="label"]');
  if (state.shortcutModal && input) state.shortcutModal.label = input.value;
}
function handleShortcutSubmit(form) {
  const data = new FormData(form);
  const label = String(data.get('label') || '').trim();
  const modal = state.shortcutModal || {};
  let refs = normalizeRefs(modal.draftRefs || []);
  if (!refs.length) {
    const picker = validPickerRef(modal.picker);
    if (picker) refs = [picker];
  }
  if (!refs.length) {
    showToast('Choose at least one verse');
    return;
  }
  const normalized = normalizeRefs(refs);
  const defaultLabel = normalized.map(formatRef).join(' • ');
  if (modal.id) {
    const existing = state.shortcuts.find(shortcut => shortcut.id === modal.id);
    if (existing) {
      existing.label = label || defaultLabel;
      existing.refs = normalized;
    }
  } else {
    state.shortcuts.unshift({ id: makeId(), label: label || defaultLabel, refs: normalized });
  }
  saveShortcutsLocal(state.shortcuts);
  publishShortcuts();
  state.shortcutModal = null;
  renderHome();
  showToast('Shortcut saved');
}

function bindEvents() {
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const selectionInput = event.target.closest('input[data-select-verse], .verse-check');
    if (selectionInput) return;

    const searchBook = event.target.closest('[data-search-book]');
    if (searchBook) {
      event.preventDefault();
      hideSearchSuggestions();
      location.hash = bookHref(Number(searchBook.dataset.searchBook)).slice(1);
      return;
    }
    const searchDirect = event.target.closest('[data-search-direct]');
    if (searchDirect) {
      event.preventDefault();
      hideSearchSuggestions();
      const [type, book, chapter, verse] = searchDirect.dataset.searchDirect.split('/');
      if (type === 'verse') sendRefsToDisplay([{ book: Number(book), chapter: Number(chapter), verse: Number(verse) }]);
      else if (type === 'chapter') location.hash = readHref(Number(book), Number(chapter)).slice(1);
      else location.hash = bookHref(Number(book)).slice(1);
      return;
    }
    if (!event.target.closest('.search-form')) hideSearchSuggestions();

    const scrollBooks = event.target.closest('[data-scroll-books]');
    if (scrollBooks) {
      event.preventDefault();
      document.getElementById('books')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (event.target.matches('[data-modal-backdrop]')) {
      state.shortcutModal = null;
      renderHome();
      return;
    }
    if (event.target.matches('[data-note-modal-backdrop]')) {
      state.noteModal = null;
      renderHome();
      return;
    }
    if (event.target.matches('[data-song-modal-backdrop]')) {
      state.songModal = null;
      renderSongs();
      return;
    }

    const bookBrowseChapter = event.target.closest('[data-book-browse-chapter]');
    if (bookBrowseChapter) {
      const { name, parts } = parseHash();
      const bookId = name === 'book' ? Number(parts[1]) : null;
      if (bookId) {
        state.bookBrowse[bookId] = Number(bookBrowseChapter.dataset.bookBrowseChapter);
        saveStored('bible-book-browse', state.bookBrowse);
        renderBook(bookId);
      }
      return;
    }

    const pickerChapter = event.target.closest('[data-picker-chapter]');
    if (pickerChapter) {
      state.picker = { ...normalizePicker(), chapter: Number(pickerChapter.dataset.pickerChapter), verse: 1 };
      savePicker();
      renderHome();
      return;
    }
    const pickerVerse = event.target.closest('[data-picker-verse]');
    if (pickerVerse) {
      state.picker = { ...normalizePicker(), verse: Number(pickerVerse.dataset.pickerVerse) };
      savePicker();
      renderHome();
      sendRefsToDisplay([state.picker]);
      return;
    }
    const addShortcutPassage = event.target.closest('[data-action="shortcut-add-passage"]');
    if (addShortcutPassage && state.shortcutModal) {
      captureShortcutModalLabel();
      const ref = validPickerRef(state.shortcutModal.picker);
      if (ref) {
        state.shortcutModal.draftRefs = normalizeRefs([...(state.shortcutModal.draftRefs || []), ref]);
        renderHome();
      }
      return;
    }
    const removeShortcutPassage = event.target.closest('[data-shortcut-remove]');
    if (removeShortcutPassage && state.shortcutModal) {
      captureShortcutModalLabel();
      state.shortcutModal.draftRefs = (state.shortcutModal.draftRefs || []).filter((_, index) => index !== Number(removeShortcutPassage.dataset.shortcutRemove));
      renderHome();
      return;
    }

    const shortcutVerse = event.target.closest('[data-shortcut-verse]');
    if (shortcutVerse) {
      const ref = parseRefKey(shortcutVerse.dataset.ref);
      if (ref) sendRefsToDisplay([ref]);
      return;
    }
    const shortcutOpen = event.target.closest('[data-shortcut-open]');
    if (shortcutOpen) {
      const shortcut = state.shortcuts.find(item => item.id === shortcutOpen.dataset.shortcutOpen);
      if (shortcut) {
        sendRefsToDisplay(shortcut.refs || []);
      }
      return;
    }
    const shortcutEdit = event.target.closest('[data-shortcut-edit]');
    if (shortcutEdit) {
      const shortcut = state.shortcuts.find(item => item.id === shortcutEdit.dataset.shortcutEdit);
      if (shortcut) openShortcutEditor(shortcut);
      return;
    }
    const shortcutDelete = event.target.closest('[data-shortcut-delete]');
    if (shortcutDelete) {
      const shortcut = state.shortcuts.find(item => item.id === shortcutDelete.dataset.shortcutDelete);
      if (shortcut && confirm(`Delete shortcut “${shortcut.label}”?`)) {
        saveShortcutsLocal(state.shortcuts.filter(item => item.id !== shortcut.id));
        publishShortcuts();
        renderHome();
        showToast('Shortcut deleted');
      }
      return;
    }
    const noteShow = event.target.closest('[data-note-show]');
    if (noteShow) {
      const note = state.notes.find(item => item.id === noteShow.dataset.noteShow);
      if (note) sendNotesToDisplay([note]);
      return;
    }
    const noteEdit = event.target.closest('[data-note-edit]');
    if (noteEdit) {
      const note = state.notes.find(item => item.id === noteEdit.dataset.noteEdit);
      if (note) openNoteEditor(note);
      return;
    }
    const noteDelete = event.target.closest('[data-note-delete]');
    if (noteDelete) {
      const note = state.notes.find(item => item.id === noteDelete.dataset.noteDelete);
      if (note && confirm(`Delete prayer note for “${note.names}”?`)) {
        state.selectedNotes.delete(note.id);
        saveNotesLocal(state.notes.filter(item => item.id !== note.id));
        publishNotes();
        renderHome();
        showToast('Prayer note deleted');
      }
      return;
    }
    const songPartShow = event.target.closest('[data-song-part-show]');
    if (songPartShow) {
      const [songId, sectionId] = songPartShow.dataset.songPartShow.split('/');
      const song = state.songs.find(item => item.id === songId);
      if (song) sendSongToDisplay(song, sectionId);
      return;
    }
    const songShow = event.target.closest('[data-song-show]');
    if (songShow) {
      const song = state.songs.find(item => item.id === songShow.dataset.songShow);
      if (song) sendSongToDisplay(song);
      return;
    }
    const songEdit = event.target.closest('[data-song-edit]');
    if (songEdit) {
      const song = state.songs.find(item => item.id === songEdit.dataset.songEdit);
      if (song) openSongEditor(song);
      return;
    }
    const songDelete = event.target.closest('[data-song-delete]');
    if (songDelete) {
      const song = state.songs.find(item => item.id === songDelete.dataset.songDelete);
      if (song && confirm(`Delete song “${song.title}”?`)) {
        saveSongsLocal(state.songs.filter(item => item.id !== song.id));
        publishSongs();
        renderSongs();
        showToast('Song deleted');
      }
      return;
    }

    const recentOpen = event.target.closest('[data-recent-open]');
    if (recentOpen) {
      const entry = state.recents.find(item => item.id === recentOpen.dataset.recentOpen);
      if (entry) {
        sendRefsToDisplay(entry.refs || [], { remember: false });
      }
      return;
    }

    const verseLink = event.target.closest('[data-open-verse]');
    if (verseLink) {
      event.preventDefault();
      let ref = null;
      if (verseLink.dataset.ref) ref = parseRefKey(verseLink.dataset.ref);
      else {
        const match = (verseLink.getAttribute('href') || '').match(/#\/verse\/(\d+)\/(\d+)\/(\d+)/);
        if (match) ref = { book: Number(match[1]), chapter: Number(match[2]), verse: Number(match[3]) };
      }
      if (ref) {
        sendRefsToDisplay([ref]);
      }
      return;
    }

    const testament = event.target.closest('[data-testament]');
    if (testament) {
      state.testamentFilter = testament.dataset.testament;
      renderHome();
      return;
    }
    const language = event.target.closest('[data-language-mode]');
    if (language) {
      state.languageMode = language.dataset.languageMode;
      localStorage.setItem('bible-language-mode', state.languageMode);
      route();
      return;
    }
    const back = event.target.closest('[data-back-read]');
    if (back) {
      const [book, chapter] = back.dataset.backRead.split('/').map(Number);
      exitAppFullscreen().then(() => { location.hash = readHref(book, chapter).slice(1); });
      return;
    }
    const verseNav = event.target.closest('[data-verse-nav]');
    if (verseNav) {
      const [book, chapter, verse] = verseNav.dataset.verseNav.split('/').map(Number);
      location.hash = verseHref(book, chapter, verse).slice(1);
      return;
    }

    const action = event.target.closest('[data-action]');
    if (!action) return;
    const type = action.dataset.action;
    if (type === 'toggle-fullscreen') {
      if (document.fullscreenElement) exitAppFullscreen(); else requestAppFullscreen();
    } else if (type === 'copy-verse') copyCurrentVerse();
    else if (type === 'font-up') changeFont(.1);
    else if (type === 'font-down') changeFont(-.1);
    else if (type === 'font-reset') {
      state.readerScale = 1;
      localStorage.setItem('bible-reader-scale', 1);
      applyReaderScale();
      showToast('Reading size reset');
    } else if (type === 'menu-toggle') {
      state.menuOpen = !state.menuOpen;
      route();
    } else if (type === 'menu-close') {
      state.menuOpen = false;
      route();
    } else if (type === 'goto-home') goHomeSection();
    else if (type === 'goto-shortcuts') goHomeSection('shortcuts');
    else if (type === 'goto-notes') goHomeSection('notes');
    else if (type === 'goto-songs') {
      state.menuOpen = false;
      if (parseHash().name === 'songs') renderSongs();
      else location.hash = '#/songs';
    } else if (type === 'goto-settings') {
      state.menuOpen = false;
      if (parseHash().name === 'settings') renderSettings();
      else location.hash = '#/settings';
    }
    else if (type === 'copy-display-link') {
      navigator.clipboard?.writeText(displayLink()).then(() => showToast('Display link copied'));
    } else if (type === 'display-prev') stepDisplayVerse(-1);
    else if (type === 'display-next') stepDisplayVerse(1);
    else if (type === 'open-display') {
      openDisplayWindow();
      state.menuOpen = false;
      route();
    }
    else if (type === 'clear-display') clearSecondScreen();
    else if (type === 'show-selected') {
      sendRefsToDisplay([...state.selectedRefs.values()]);
      clearVerseSelection();
    } else if (type === 'clear-selected') clearVerseSelection();
    else if (type === 'shortcut-add') openShortcutEditor();
    else if (type === 'note-add') openNoteEditor();
    else if (type === 'song-add') openSongEditor();
    else if (type === 'song-close') {
      state.songModal = null;
      renderSongs();
    } else if (type === 'song-add-part') {
      captureSongModal();
      const count = (state.songModal?.sections || []).length;
      state.songModal.sections.push({ id: makeId(), label: count ? `Verse ${count}` : 'Chorus', lyrics: '' });
      renderSongs();
    } else if (type === 'song-remove-part') {
      captureSongModal();
      const part = action.closest('[data-song-part]');
      const parts = [...document.querySelectorAll('[data-song-part]')];
      const index = parts.indexOf(part);
      if (index >= 0) state.songModal.sections.splice(index, 1);
      if (!state.songModal.sections.length) state.songModal.sections.push({ id: makeId(), label: 'Chorus', lyrics: '' });
      renderSongs();
    }
    else if (type === 'note-close') {
      state.noteModal = null;
      renderHome();
    } else if (type === 'notes-show-marked') {
      sendNotesToDisplay(state.notes.filter(note => state.selectedNotes.has(note.id)));
    }
    else if (type === 'shortcut-close') {
      state.shortcutModal = null;
      renderHome();
    } else if (type === 'recents-show-all') {
      const refs = normalizeRefs(state.recents.flatMap(entry => entry.refs || []));
      if (refs.length) sendRefsToDisplay(refs, { remember: false });
      else showToast('No recent verses yet');
    } else if (type === 'clear-recents') {
      saveRecentsLocal([]);
      publishRecents();
      renderHome();
      showToast('Recent verses cleared');
    }
  });

  document.addEventListener('change', event => {
    const noteCheck = event.target.closest('input[data-select-note]');
    if (noteCheck) {
      if (noteCheck.checked) state.selectedNotes.add(noteCheck.dataset.selectNote);
      else state.selectedNotes.delete(noteCheck.dataset.selectNote);
      return;
    }
    const verseCheck = event.target.closest('input[data-select-verse]');
    if (verseCheck) {
      toggleVerseSelection(verseCheck.dataset.selectVerse, verseCheck.checked);
      return;
    }
    const select = event.target.closest('[data-chapter-select]');
    if (select) location.hash = readHref(Number(select.dataset.chapterSelect), Number(select.value)).slice(1);

    const pickerBook = event.target.closest('[data-picker-book]');
    if (pickerBook) {
      state.picker = { book: Number(pickerBook.value), chapter: 1, verse: 1 };
      savePicker();
      renderHome();
      return;
    }
    const shortcutBook = event.target.closest('[data-shortcut-picker-book]');
    if (shortcutBook && state.shortcutModal) {
      captureShortcutModalLabel();
      state.shortcutModal.picker = { book: Number(shortcutBook.value), chapter: 1, verse: 1 };
      if (state.shortcutModal.id && (state.shortcutModal.draftRefs || []).length === 1) state.shortcutModal.draftRefs = [state.shortcutModal.picker];
      renderHome();
      return;
    }
    const shortcutChapter = event.target.closest('[data-shortcut-picker-chapter]');
    if (shortcutChapter && state.shortcutModal) {
      captureShortcutModalLabel();
      state.shortcutModal.picker = { ...modalPickerRef(state.shortcutModal), chapter: Number(shortcutChapter.value), verse: 1 };
      if (state.shortcutModal.id && (state.shortcutModal.draftRefs || []).length === 1) state.shortcutModal.draftRefs = [state.shortcutModal.picker];
      renderHome();
      return;
    }
    const shortcutVerse = event.target.closest('[data-shortcut-picker-verse]');
    if (shortcutVerse && state.shortcutModal) {
      captureShortcutModalLabel();
      state.shortcutModal.picker = { ...modalPickerRef(state.shortcutModal), verse: Number(shortcutVerse.value) };
      if (state.shortcutModal.id && (state.shortcutModal.draftRefs || []).length === 1) state.shortcutModal.draftRefs = [state.shortcutModal.picker];
      renderHome();
    }
  });

  document.addEventListener('input', event => {
    if (event.target.matches('.search-form input[type="search"]')) updateSearchSuggestions(event.target);
    if (event.target.matches('[data-shortcut-form] input[name="label"]') && state.shortcutModal) {
      state.shortcutModal.label = event.target.value;
    }
  });

  document.addEventListener('submit', event => {
    const songForm = event.target.closest('[data-song-form]');
    if (songForm) {
      event.preventDefault();
      handleSongSubmit(songForm);
      return;
    }
    const noteForm = event.target.closest('[data-note-form]');
    if (noteForm) {
      event.preventDefault();
      handleNoteSubmit(noteForm);
      return;
    }
    const shortcutForm = event.target.closest('[data-shortcut-form]');
    if (shortcutForm) {
      event.preventDefault();
      handleShortcutSubmit(shortcutForm);
      return;
    }
    const form = event.target.closest('.search-form');
    if (!form) return;
    event.preventDefault();
    hideSearchSuggestions();
    const query = new FormData(form).get('q').trim();
    if (!query) return;
    const direct = parseReference(query);
    if (direct) {
      if (direct.type === 'verse') {
        sendRefsToDisplay([direct]);
      } else {
        location.hash = direct.type === 'book' ? bookHref(direct.book).slice(1) : readHref(direct.book, direct.chapter).slice(1);
      }
    } else {
      location.hash = `#/search/${encodeURIComponent(query)}`;
    }
  });

  document.addEventListener('keydown', event => {
    if (event.target.matches('input, textarea, select')) return;
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-open-verse]')) {
      event.preventDefault();
      event.target.click();
      return;
    }
    const { name, parts } = parseHash();
    if (name === 'verse') {
      const [book, chapter, verse] = parts.slice(1).map(Number);
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        const target = getVerseTarget(book, chapter, verse, event.key === 'ArrowRight' ? 1 : -1);
        if (target) location.hash = verseHref(target.book, target.chapter, target.verse).slice(1);
      } else if (event.key === 'Escape') {
        exitAppFullscreen().then(() => { location.hash = readHref(book, chapter).slice(1); });
      } else if (event.key === '+' || event.key === '=') changeFont(.1);
      else if (event.key === '-' || event.key === '_') changeFont(-.1);
    } else if (name === 'read' && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      const [book, chapter] = parts.slice(1).map(Number);
      const meta = bookMeta(book);
      const targetChapter = chapter + (event.key === 'ArrowRight' ? 1 : -1);
      if (meta && targetChapter >= 1 && targetChapter <= meta.chapterCount) location.hash = readHref(book, targetChapter).slice(1);
    }
  });

  window.addEventListener('storage', event => {
    if (event.key === 'bible-display-state') {
      if (parseHash().name === 'display') renderDisplayPayload(readDisplayState());
      else if (document.querySelector('[data-preview-panel]')) refreshPreviewPanel();
    }
  });
  window.addEventListener('hashchange', route);
  getDisplayChannel();
}

async function init() {
  applyReaderScale();
  bindEvents();
  connectSharedDisplay();
  try {
    await loadBooks();
    await route();
  } catch (error) {
    console.error(error);
    errorShell(error);
  }
}
init();
