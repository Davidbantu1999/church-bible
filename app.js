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
  recents: loadStored('bible-recent-verses', []),
  displayWindow: null,
  displayChannel: null,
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

const popularVerses = [
  { book: 43, chapter: 3, verse: 16, label: 'John 3:16', note: 'God so loved the world' },
  { book: 19, chapter: 23, verse: 1, label: 'Psalm 23:1', note: 'The Lord is my shepherd' },
  { book: 50, chapter: 4, verse: 13, label: 'Philippians 4:13', note: 'Strength in Christ' },
  { book: 24, chapter: 29, verse: 11, label: 'Jeremiah 29:11', note: 'Hope and a future' },
  { book: 20, chapter: 3, verse: 5, label: 'Proverbs 3:5', note: 'Trust in the Lord' },
  { book: 45, chapter: 8, verse: 28, label: 'Romans 8:28', note: 'All things work together' },
];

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
function publishDisplay(payload) {
  const message = { ...payload, updatedAt: Date.now() };
  saveStored('bible-display-state', message);
  getDisplayChannel()?.postMessage(message);
  if (parseHash().name === 'display') renderDisplayPayload(message);
}
function openDisplayWindow() {
  if (state.displayWindow && !state.displayWindow.closed) {
    return state.displayWindow;
  }
  const url = `${location.origin}${location.pathname}#/display`;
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
function recordRecent(refs) {
  const normalized = normalizeRefs(refs);
  if (!normalized.length) return;
  const key = JSON.stringify(normalized);
  const label = normalized.map(formatRef).join('  •  ');
  state.recents = state.recents.filter(entry => JSON.stringify(entry.refs || []) !== key);
  state.recents.unshift({ id: makeId(), refs: normalized, label, openedAt: Date.now() });
  state.recents = state.recents.slice(0, 12);
  saveStored('bible-recent-verses', state.recents);
  if (parseHash().name === 'home' && !state.shortcutModal) renderHome();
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
  publishDisplay({ type: 'verses', items });
  if (remember) recordRecent(normalized);
  showToast(items.length === 1 ? 'Verse sent to second screen' : 'Verses sent to second screen');
}
function clearSecondScreen() {
  publishDisplay({ type: 'verses', items: [] });
  showToast('Second screen cleared');
}

function parseHash() {
  const hash = location.hash.replace(/^#\/?/, '');
  const parts = hash.split('/').filter(Boolean);
  return { name: parts[0] || 'home', parts };
}

function pageShell(content, searchValue = '') {
  return `
    <header class="topbar">
      <a class="brand" href="#/" aria-label="Bible home">
        <span class="brand-icon">✝</span>
        <span class="brand-text"><span>Bible</span><small>English • తెలుగు</small></span>
      </a>
      <form class="search-form" role="search" aria-label="Bible search">
        <span class="search-icon">⌕</span>
        <input type="search" name="q" value="${escapeAttr(searchValue)}" autocomplete="off" enterkeyhint="search"
          placeholder="John 3:16, కీర్తనల గ్రంథము 23:1, or search a word" aria-label="Reference or word search">
        <button class="search-submit" type="submit">Open</button>
      </form>
      <div class="top-actions">
        <a class="pill-control" href="#/" title="All books">Books</a>
        <button class="pill-control hide-small" type="button" data-action="font-reset" title="Reset reading size">Aa</button>
      </div>
    </header>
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
        <p>Waiting for verses from the operator screen…</p>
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
  const cards = state.shortcuts.map(shortcut => `
    <div class="shortcut-card">
      <button class="shortcut-main" type="button" data-shortcut-open="${escapeAttr(shortcut.id)}">
        <strong>${escapeHtml(shortcut.label || shortcutReferenceText(shortcut))}</strong>
        <span>${escapeHtml(shortcutReferenceText(shortcut))}</span>
      </button>
      <div class="shortcut-actions">
        <button type="button" data-shortcut-edit="${escapeAttr(shortcut.id)}">Edit</button>
        <button type="button" data-shortcut-delete="${escapeAttr(shortcut.id)}">Delete</button>
      </div>
    </div>`).join('');
  return `
    <section class="library-section" id="shortcuts">
      <div class="section-head">
        <div class="section-title"><h2>Shortcut verses</h2><p>Save frequent verses and send them to the display instantly.</p></div>
        <button class="button compact-primary" type="button" data-action="shortcut-add">+ Add shortcut</button>
      </div>
      <div class="shortcut-grid">${cards || '<div class="empty-state small-empty">No shortcuts yet. Add John 3:16, Psalm 23:1, or any verse you use often.</div>'}</div>
    </section>`;
}
function recentsSectionHtml() {
  const cards = state.recents.map(entry => `
    <button class="recent-card" type="button" data-recent-open="${escapeAttr(entry.id)}">
      <strong>${escapeHtml(entry.label || 'Recent verses')}</strong>
      <span>${new Date(entry.openedAt || Date.now()).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
    </button>`).join('');
  return `
    <section class="library-section" id="recent">
      <div class="section-head">
        <div class="section-title"><h2>Recent open verses</h2><p>Quickly show a passage again for another service or viewer.</p></div>
        ${state.recents.length ? '<button class="pill-control" type="button" data-action="clear-recents">Clear</button>' : ''}
      </div>
      <div class="recent-grid">${cards || '<div class="empty-state small-empty">Verses you display will appear here.</div>'}</div>
    </section>`;
}
function shortcutModalHtml() {
  if (!state.shortcutModal) return '';
  const modal = state.shortcutModal;
  return `
    <div class="modal-backdrop" data-modal-backdrop>
      <form class="shortcut-modal" data-shortcut-form aria-label="Shortcut verse editor">
        <div class="modal-head"><h2>${modal.id ? 'Edit shortcut' : 'Add shortcut'}</h2><button type="button" data-action="shortcut-close" aria-label="Close">×</button></div>
        <label>Shortcut name
          <input name="label" value="${escapeAttr(modal.label || '')}" placeholder="Sunday opening verse" autocomplete="off">
        </label>
        <label>Verse reference(s)
          <textarea name="refs" rows="4" required placeholder="John 3:16&#10;or John 3:16; John 3:17; Psalm 23:1">${escapeHtml(modal.refsText || '')}</textarea>
        </label>
        <p class="modal-help">Use one reference per line, or separate references with semicolons. Multiple verses will be shown together.</p>
        <div class="modal-actions">
          <button class="button secondary-light" type="button" data-action="shortcut-close">Cancel</button>
          <button class="button compact-primary" type="submit">${modal.id ? 'Save changes' : 'Add shortcut'}</button>
        </div>
      </form>
    </div>`;
}
function renderHome() {
  document.title = 'Bible | English Telugu';
  const cards = filteredBooks().map(book => `
    <a class="book-card" href="${bookHref(book.id)}">
      <span class="book-number">${book.id}</span>
      <span class="book-names"><strong>${escapeHtml(book.english)}</strong><span>${escapeHtml(book.telugu)}</span></span>
      <span class="book-meta">${book.chapterCount} ch. <span class="chevron">›</span></span>
    </a>`).join('');
  const quick = popularVerses.map(item => `<a class="quick-link" data-open-verse data-ref="${item.book}/${item.chapter}/${item.verse}" href="${verseHref(item.book, item.chapter, item.verse)}">
      <span>${escapeHtml(item.label)}<br><small>${escapeHtml(item.note)}</small></span><span>›</span>
    </a>`).join('');
  app.innerHTML = pageShell(`
    <section class="hero">
      <div class="hero-panel">
        <p class="eyebrow">Church projection made simple</p>
        <h1>Bible</h1>
        <p class="hero-copy">Operate from this screen while verses automatically appear on your second screen or projector. Select one verse or mark several verses to display together.</p>
        <div class="hero-actions">
          <button class="button primary" type="button" data-action="open-display">Open second screen</button>
          <button class="button secondary-light" type="button" data-action="clear-display">Clear display</button>
          <a class="button text-button" href="#books" data-scroll-books>Browse books</a>
        </div>
      </div>
      <aside class="quick-card operator-card">
        <h2>Operator setup</h2>
        <ol class="setup-steps">
          <li>Open the second screen once.</li>
          <li>Move that window to the projector and press <strong>Full</strong>.</li>
          <li>Click verses here; the display updates automatically.</li>
        </ol>
        <h2 class="quick-heading">Quick verses</h2>
        <div class="quick-list compact-list">${quick}</div>
      </aside>
    </section>
    ${shortcutsSectionHtml()}
    ${recentsSectionHtml()}
    <section id="books" class="library-section">
      <div class="section-head">
        <div class="section-title"><h2>Books of the Bible</h2><p>66 books in English and Telugu</p></div>
        <div class="testament-tabs" role="group" aria-label="Testament filter">
          ${['all', 'old', 'new'].map(filter => `<button type="button" class="${state.testamentFilter === filter ? 'active' : ''}" data-testament="${filter}">${filter === 'all' ? 'All' : filter === 'old' ? teluguUi.old : teluguUi.new}</button>`).join('')}
        </div>
      </div>
      <div class="book-grid">${cards}</div>
    </section>
    <p class="footer-note">English text: King James Version (public domain). Telugu text: <a href="http://www.freebiblesindia.in" target="_blank" rel="noopener">Free Bibles India</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. <a href="https://app.devin.ai/sessions/b6e9ba4ebc744537a47951d02ff63abe">Request changes</a></p>
    ${shortcutModalHtml()}`);
}
async function renderBook(bookId) {
  const meta = bookMeta(bookId);
  if (!meta) throw new Error('Book not found');
  document.title = `${meta.english} | Bible`;
  const tiles = Array.from({ length: meta.chapterCount }, (_, index) => {
    const chapter = index + 1;
    return `<a class="chapter-tile" href="${readHref(meta.id, chapter)}"><strong>${chapter}</strong><span>${meta.verseCounts[index]} verses</span></a>`;
  }).join('');
  app.innerHTML = pageShell(`
    <div class="crumb-row">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Books</a><span>›</span><span>${escapeHtml(meta.english)}</span></nav>
    </div>
    <section class="chapter-hero">
      <div><h1>${escapeHtml(meta.english)}<span class="telugu-title">${escapeHtml(meta.telugu)}</span></h1></div>
      <div class="chapter-count"><strong>${meta.chapterCount}</strong>${teluguUi.chapters}</div>
    </section>
    <div class="chapter-grid">${tiles}</div>`);
}

function verseTextHtml(verseRow, mode) {
  const [, , english, telugu] = verseRow;
  const parts = [];
  if (mode === 'both' || mode === 'telugu') parts.push(`<p class="text-te">${escapeHtml(telugu)}</p>`);
  if (mode === 'both' || mode === 'english') parts.push(`<p class="text-en">${escapeHtml(english)}</p>`);
  return parts.join('');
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
  state.shortcutModal = shortcut ? {
    id: shortcut.id,
    label: shortcut.label || '',
    refsText: shortcutRefsText(shortcut),
  } : { id: null, label: '', refsText: '' };
  renderHome();
  setTimeout(() => document.querySelector('.shortcut-modal input')?.focus(), 0);
}
function handleShortcutSubmit(form) {
  const data = new FormData(form);
  const label = String(data.get('label') || '').trim();
  const refsText = String(data.get('refs') || '').trim();
  const { refs, invalid } = parseReferenceList(refsText);
  if (!refs.length || invalid.length) {
    showToast(invalid.length ? `Cannot understand: ${invalid[0]}` : 'Add at least one valid verse reference');
    return;
  }
  const normalized = normalizeRefs(refs);
  const defaultLabel = normalized.map(formatRef).join(' • ');
  if (state.shortcutModal?.id) {
    const existing = state.shortcuts.find(shortcut => shortcut.id === state.shortcutModal.id);
    if (existing) {
      existing.label = label || defaultLabel;
      existing.refs = normalized;
    }
  } else {
    state.shortcuts.unshift({ id: makeId(), label: label || defaultLabel, refs: normalized });
  }
  saveStored('bible-shortcuts', state.shortcuts);
  state.shortcutModal = null;
  renderHome();
  showToast('Shortcut saved');
}

function bindEvents() {
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const selectionInput = event.target.closest('input[data-select-verse], .verse-check');
    if (selectionInput) return;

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

    const shortcutOpen = event.target.closest('[data-shortcut-open]');
    if (shortcutOpen) {
      const shortcut = state.shortcuts.find(item => item.id === shortcutOpen.dataset.shortcutOpen);
      if (shortcut) {
        openDisplayWindow();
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
        state.shortcuts = state.shortcuts.filter(item => item.id !== shortcut.id);
        saveStored('bible-shortcuts', state.shortcuts);
        renderHome();
        showToast('Shortcut deleted');
      }
      return;
    }
    const recentOpen = event.target.closest('[data-recent-open]');
    if (recentOpen) {
      const entry = state.recents.find(item => item.id === recentOpen.dataset.recentOpen);
      if (entry) {
        openDisplayWindow();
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
        openDisplayWindow();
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
    } else if (type === 'open-display') openDisplayWindow();
    else if (type === 'clear-display') clearSecondScreen();
    else if (type === 'show-selected') {
      openDisplayWindow();
      sendRefsToDisplay([...state.selectedRefs.values()]);
      clearVerseSelection();
    } else if (type === 'clear-selected') clearVerseSelection();
    else if (type === 'shortcut-add') openShortcutEditor();
    else if (type === 'shortcut-close') {
      state.shortcutModal = null;
      renderHome();
    } else if (type === 'clear-recents') {
      state.recents = [];
      saveStored('bible-recent-verses', state.recents);
      renderHome();
      showToast('Recent verses cleared');
    }
  });

  document.addEventListener('change', event => {
    const verseCheck = event.target.closest('input[data-select-verse]');
    if (verseCheck) {
      toggleVerseSelection(verseCheck.dataset.selectVerse, verseCheck.checked);
      return;
    }
    const select = event.target.closest('[data-chapter-select]');
    if (select) location.hash = readHref(Number(select.dataset.chapterSelect), Number(select.value)).slice(1);
  });

  document.addEventListener('submit', event => {
    const shortcutForm = event.target.closest('[data-shortcut-form]');
    if (shortcutForm) {
      event.preventDefault();
      handleShortcutSubmit(shortcutForm);
      return;
    }
    const form = event.target.closest('.search-form');
    if (!form) return;
    event.preventDefault();
    const query = new FormData(form).get('q').trim();
    if (!query) return;
    const direct = parseReference(query);
    if (direct) {
      if (direct.type === 'verse') {
        openDisplayWindow();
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
    if (event.key === 'bible-display-state' && parseHash().name === 'display') renderDisplayPayload(readDisplayState());
  });
  window.addEventListener('hashchange', route);
  getDisplayChannel();
}

async function init() {
  applyReaderScale();
  bindEvents();
  try {
    await loadBooks();
    await route();
  } catch (error) {
    console.error(error);
    errorShell(error);
  }
}
init();
