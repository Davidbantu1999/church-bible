const app = document.getElementById('app');
const toast = document.getElementById('toast');

const APP_NAME = 'verseVIEW';
const APP_VERSION = '10.0.0';
const state = {
  books: [],
  bookCache: new Map(),
  bookData: new Map(),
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
  bundledSongs: [],
  bundledSongMap: new Map(),
  songSearch: '',
  songDigitSearch: [],
  songFavoritesOnly: false,
  songImportOpen: false,
  expandedSongs: new Set(),
  expandedShortcuts: new Set(),
  expandedNotes: new Set(),
  homeLibrary: 'shortcuts',
  songCaret: null,
  songLetter: 'all',
  songCategory: 'all',
  recentSongs: loadStored('bible-recent-songs', []),
  photos: loadStored('bible-photos', []),
  photoModal: null,
  photoEditorImage: null,
  photoIndex: Number(localStorage.getItem('bible-photo-index') || 0),
  photoAutoSlides: localStorage.getItem('bible-photo-auto') !== 'off',
  photoUpload: null,
  pendingPhotoProjectionId: null,
  lastSyncRequestAt: 0,
  church: loadStored('bible-church-settings', { churchName: '', logo: '', theme: 'classic' }),
  receivedChurchSettings: false,
  selectedNotes: new Set(),
  recents: loadStored('bible-recent-verses', []),
  bookBrowse: loadStored('bible-book-browse', {}),
  displayWindow: null,
  displayChannel: null,
  menuOpen: false,
  picker: loadStored('bible-passage-picker', { book: 43, chapter: 3, verse: 16 }),
  currentRefs: loadStored('bible-current-refs', []),
  sharedClient: null,
  sharedClients: [],
  sharedStatus: 'offline',
  sharedPending: {},
  receivedSharedLibraries: { shortcuts: false, notes: false, recents: false, songs: false, photos: false },
  sharedClientId: `bible-${Math.random().toString(36).slice(2, 10)}`,
};
let photoSlideTimer = null;
let photoSlideTimerKey = '';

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
  const data = await fetchJson('data/books.json?v=20261227-5');
  state.books = data.books;
}
async function loadBook(id) {
  id = Number(id);
  if (!state.bookCache.has(id)) {
    state.bookCache.set(id, fetchJson(`data/book-${id}.json?v=20261227-5`).then(data => {
      state.bookData.set(id, data);
      return data;
    }));
  }
  return state.bookCache.get(id);
}
function loadAllBooks() {
  if (!state.allBooksPromise) {
    state.allBooksPromise = Promise.all(state.books.map(meta => loadBook(meta.id)));
  }
  return state.allBooksPromise;
}
function warmupBooksInBackground() {
  if (navigator.connection?.saveData) return;
  setTimeout(async () => {
    const priority = [normalizePicker().book];
    [...(state.shortcuts || []).flatMap(item => item.refs || []), ...(state.recents || []).flatMap(item => item.refs || [])].forEach(ref => {
      if (ref?.book && !priority.includes(ref.book)) priority.push(ref.book);
    });
    state.books.forEach(book => {
      if (!priority.includes(book.id)) priority.push(book.id);
    });
    for (const bookId of priority) {
      try {
        await loadBook(bookId);
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 110));
    }
  }, 3500);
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
const firebaseConfig = {
  apiKey: "AIzaSyDIqSg2NVvw7KxKWCrj7DwfAKkczq5JU8A",
  authDomain: "songslyrics-85692.firebaseapp.com",
  projectId: "songslyrics-85692",
  storageBucket: "songslyrics-85692.firebasestorage.app",
  messagingSenderId: "639681309688",
  appId: "1:639681309688:web:fb06125040c3299c54c40d",
  measurementId: "G-MT012Q3TJJ"
};
const firebaseBackend = {
  ready: false,
  disabled: false,
  firestore: null,
  storage: null,
  docRef: null,
  api: null,
};
function firebaseSectionKey(kind) {
  return `${kind}UpdatedAt`;
}
async function prepareFirebasePhotos(items) {
  const photos = Array.isArray(items) ? items : [];
  if (!firebaseBackend.ready || !firebaseBackend.storage || !firebaseBackend.api?.storageApi) {
    return photos;
  }
  const { ref, uploadString, getDownloadURL } = firebaseBackend.api.storageApi;
  const prepared = [];
  for (const photo of photos) {
    if (photo.dataUrl && !photo.url) {
      try {
        const photoRef = ref(firebaseBackend.storage, `church-bible/photos/${photo.id || makeId()}.jpg`);
        await uploadString(photoRef, photo.dataUrl, 'data_url');
        const url = await getDownloadURL(photoRef);
        prepared.push({ ...photo, url, dataUrl: '' });
        continue;
      } catch {}
    }
    prepared.push(photo);
  }
  const jsonSize = JSON.stringify(prepared).length;
  if (jsonSize > 850000) {
    return prepared.map(photo => photo.url ? { ...photo, dataUrl: '' } : { ...photo, dataUrl: '', firebaseImageMissing: true });
  }
  return prepared;
}
async function firebaseSetSection(kind, value, updatedAt) {
  if (!firebaseBackend.ready || firebaseBackend.disabled) return;
  try {
    let cleanValue = value;
    if (kind === 'photos') cleanValue = await prepareFirebasePhotos(value);
    if (kind === 'songs') cleanValue = songsForSync(value);
    if (kind === 'display' && value?.type === 'photos') {
      cleanValue = { ...value, photos: await prepareFirebasePhotos(value.photos || []) };
    }
    await firebaseBackend.api.setDoc(firebaseBackend.docRef, {
      [kind]: cleanValue,
      [firebaseSectionKey(kind)]: Number(updatedAt) || Date.now(),
    }, { merge: true });
  } catch (error) {
    if (String(error?.code || error).includes('permission')) firebaseBackend.disabled = true;
  }
}
function applyFirebaseLibrary(kind, items, updatedAt) {
  if (!Array.isArray(items)) return false;
  const config = {
    shortcuts: ['bible-shortcuts', saveShortcutsLocal],
    notes: ['bible-notes', saveNotesLocal],
    recents: ['bible-recent-verses', saveRecentsLocal],
    songs: ['bible-songs', saveSongsLocal],
    photos: ['bible-photos', savePhotosLocal],
  }[kind];
  if (!config) return false;
  const [storageKey, saveLocal] = config;
  if (Number(updatedAt || 0) <= libraryUpdatedAt(storageKey)) return false;
  saveLocal(items, Number(updatedAt || Date.now()));
  const routeName = parseHash().name;
  if (routeName === 'display' && kind === 'photos' && readDisplayState().type === 'photos') renderDisplayPayload(readDisplayState());
  else if (routeName === 'home' && !state.shortcutModal && !state.noteModal) renderHome();
  else if (routeName === 'songs' && !state.songModal) renderSongs();
  else if (routeName === 'photos' && !state.photoModal) renderPhotos();
  return true;
}
function applyFirebaseSnapshot(data) {
  if (!data) return false;
  let applied = false;
  ['shortcuts', 'notes', 'recents', 'songs', 'photos'].forEach(kind => {
    if (applyFirebaseLibrary(kind, data[kind], data[firebaseSectionKey(kind)])) applied = true;
  });
  if (data.display && Number(data.displayUpdatedAt || 0) > Number(readDisplayState().updatedAt || 0)) {
    receiveSharedDisplay({ ...data.display, updatedAt: Number(data.displayUpdatedAt || Date.now()) });
    applied = true;
  }
  if (data.church && Number(data.churchUpdatedAt || 0) > libraryUpdatedAt('bible-church-settings')) {
    saveChurchSettingsLocal(data.church, Number(data.churchUpdatedAt || Date.now()));
    if (parseHash().name === 'display') renderDisplayPayload(readDisplayState());
    else if (parseHash().name === 'settings') renderSettings();
    applied = true;
  }
  return applied;
}
async function pushNewerLocalSections(data = {}) {
  const libraries = {
    shortcuts: ['bible-shortcuts', state.shortcuts],
    notes: ['bible-notes', state.notes],
    recents: ['bible-recent-verses', state.recents],
    songs: ['bible-songs', state.songs],
    photos: ['bible-photos', state.photos],
  };
  for (const [kind, [storageKey, items]] of Object.entries(libraries)) {
    const localAt = libraryUpdatedAt(storageKey);
    if (localAt > Number(data[firebaseSectionKey(kind)] || 0)) await firebaseSetSection(kind, items, localAt);
  }
  const display = readDisplayState();
  if (Number(display.updatedAt || 0) > Number(data.displayUpdatedAt || 0)) await firebaseSetSection('display', display, display.updatedAt);
  const churchAt = libraryUpdatedAt('bible-church-settings');
  if (churchAt > Number(data.churchUpdatedAt || 0)) await firebaseSetSection('church', state.church, churchAt);
}
async function initFirebaseBackend() {
  if (firebaseBackend.ready || firebaseBackend.disabled) return;
  try {
    const [appModule, firestoreModule, storageModule, authModule] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js'),
      import('https://www.gstatic.com/firebasejs/10.12.5/firebase-storage.js'),
      import('https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js'),
    ]);
    const firebaseApp = appModule.initializeApp(firebaseConfig);
    try {
      const auth = authModule.getAuth(firebaseApp);
      const signIn = authModule.signInAnonymously(auth).catch(() => null);
      await Promise.race([
        signIn,
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
    } catch {}
    const firestore = firestoreModule.getFirestore(firebaseApp);
    const storage = storageModule.getStorage(firebaseApp);
    firebaseBackend.firestore = firestore;
    firebaseBackend.storage = storage;
    firebaseBackend.docRef = firestoreModule.doc(firestore, 'churchBible', 'shared');
    firebaseBackend.api = {
      setDoc: firestoreModule.setDoc,
      storageApi: {
        ref: storageModule.ref,
        uploadString: storageModule.uploadString,
        getDownloadURL: storageModule.getDownloadURL,
      },
    };
    firebaseBackend.ready = true;
    if (parseHash().name === 'settings') renderSettings();
    firestoreModule.onSnapshot(firebaseBackend.docRef, snapshot => {
      const data = snapshot.exists() ? snapshot.data() : {};
      applyFirebaseSnapshot(data);
      pushNewerLocalSections(data);
    }, () => {
      firebaseBackend.disabled = true;
      if (parseHash().name === 'settings') renderSettings();
    });
  } catch {
    firebaseBackend.disabled = true;
    if (parseHash().name === 'settings') renderSettings();
  }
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
const SHARED_PHOTOS_TOPIC = `${SHARED_TOPIC_ROOT}/photos`;
const SHARED_CHURCH_TOPIC = `${SHARED_TOPIC_ROOT}/church`;
const SHARED_PHOTO_ITEMS_TOPIC = `${SHARED_TOPIC_ROOT}/photos/items`;
const SHARED_PHOTO_REQUEST_TOPIC = `${SHARED_TOPIC_ROOT}/photos/request`;
const SHARED_SYNC_REQUEST_TOPIC = `${SHARED_TOPIC_ROOT}/sync-request`;
const SHARED_DISPLAY_BROKERS = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
];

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
  if (Number(message.updatedAt || 0) <= Number(current.updatedAt || 0)) return;
  saveStored('bible-display-state', message);
  if (parseHash().name === 'display') renderDisplayPayload(message);
  else if (document.querySelector('[data-preview-panel]')) refreshPreviewPanel();
}
function connectedSharedClients() {
  return state.sharedClients.filter(client => client.connected);
}
function refreshSharedStatus() {
  state.sharedStatus = connectedSharedClients().length ? 'online' : (state.sharedClients.length ? 'connecting' : 'offline');
  updateSharedStatusUi();
}
function publishClientMessage(client, topic, serialized, retain, timeoutMs = 2200) {
  return new Promise(resolve => {
    if (!client.connected) {
      resolve(false);
      return;
    }
    let settled = false;
    const finish = ok => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    try {
      client.publish(topic, serialized, { qos: 1, retain }, error => finish(!error));
    } catch {
      finish(false);
    }
  });
}
function queueSharedPending(pendingKey, topic, message, retain) {
  if (pendingKey === 'display' && Number(readDisplayState().updatedAt || 0) > Number(message.updatedAt || 0)) return;
  const existing = state.sharedPending[pendingKey];
  if (!existing || Number(existing.message?.updatedAt || 0) <= Number(message.updatedAt || 0)) {
    state.sharedPending[pendingKey] = { topic, message, retain };
  }
}
function publishSharedMessage(topic, message, pendingKey, { retain = true } = {}) {
  if (!window.mqtt) return;
  if (!state.sharedClients.length) connectSharedDisplay();
  const clients = connectedSharedClients();
  if (clients.length) {
    const serialized = JSON.stringify(message);
    Promise.all(clients.map(client => publishClientMessage(client, topic, serialized, retain))).then(results => {
      if (!results.some(Boolean)) queueSharedPending(pendingKey, topic, message, retain);
    });
  } else {
    queueSharedPending(pendingKey, topic, message, retain);
  }
}
function waitForSharedClients(timeoutMs) {
  return new Promise(resolve => {
    const started = Date.now();
    const check = () => {
      const clients = connectedSharedClients();
      if (clients.length || Date.now() - started >= timeoutMs) {
        resolve(clients);
        return;
      }
      setTimeout(check, 100);
    };
    check();
  });
}
async function publishSharedMessageWithAck(topic, message, timeoutMs = 5000) {
  if (!window.mqtt) return false;
  if (!state.sharedClients.length) connectSharedDisplay();
  const pendingKey = `ack-${topic}`;
  let clients = connectedSharedClients();
  if (!clients.length) {
    state.sharedPending[pendingKey] = { topic, message };
    clients = await waitForSharedClients(Math.min(1800, timeoutMs));
  }
  if (!clients.length) return false;
  const serialized = JSON.stringify(message);
  const perAttempt = Math.max(2200, Math.ceil(timeoutMs / 2));
  for (let attempt = 0; attempt < 2; attempt++) {
    const results = await Promise.all(clients.map(client => publishClientMessage(client, topic, serialized, true, perAttempt)));
    if (results.some(Boolean)) {
      delete state.sharedPending[pendingKey];
      return true;
    }
    state.sharedPending[pendingKey] = { topic, message };
    await new Promise(resolve => setTimeout(resolve, 350));
    clients = connectedSharedClients();
    if (!clients.length) break;
  }
  return false;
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
  firebaseSetSection('shortcuts', state.shortcuts, libraryUpdatedAt('bible-shortcuts'));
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
  firebaseSetSection('notes', state.notes, libraryUpdatedAt('bible-notes'));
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
  firebaseSetSection('recents', state.recents, libraryUpdatedAt('bible-recent-verses'));
}
function songSharedRecord(song) {
  if (song?.bundled && !song?.userModified && Array.isArray(song?.sections)) {
    const { sections, ...meta } = song;
    return { ...meta, bundledOnly: true };
  }
  return song;
}
function songsForSync(items) {
  return (Array.isArray(items) ? items : []).map(songSharedRecord);
}
function hasSongCustomizations() {
  return state.songs.some(song => !song?.bundled || song?.favorite || song?.userModified);
}
function hydrateSongRecord(song) {
  if (!song?.bundledOnly) return song;
  const base = state.bundledSongMap.get(song.id);
  if (!base) return song;
  const { bundledOnly, sections, ...meta } = song;
  return { ...base, ...meta, sections: base.sections, bundled: true };
}
function saveSongsLocal(items, updatedAt = Date.now()) {
  state.songs = ensureUniqueSongNumbers((Array.isArray(items) ? items : []).map(hydrateSongRecord));
  saveStored('bible-songs', songsForSync(state.songs));
  localStorage.setItem('bible-songs-updated-at', String(updatedAt));
}
function publishSongs() {
  publishSharedMessage(SHARED_SONGS_TOPIC, {
    items: songsForSync(state.songs),
    updatedAt: libraryUpdatedAt('bible-songs'),
    sourceId: state.sharedClientId,
  }, 'songs');
  firebaseSetSection('songs', songsForSync(state.songs), libraryUpdatedAt('bible-songs'));
}
async function loadBundledSongLibrary() {
  try {
    const data = await fetchJson('data/songs.json?v=20261229-3');
    const bundled = (Array.isArray(data.songs) ? data.songs : []).map(song => ({
      ...song,
      bundled: true,
      sections: normalizeSongSections(song.sections),
    })).filter(song => song.sections.length);
    state.bundledSongs = bundled;
    state.bundledSongMap = new Map(bundled.map(song => [song.id, song]));
    const storedHydrated = state.songs.map(hydrateSongRecord);
    const storedById = new Map(storedHydrated.map(song => [song.id, song]));
    const mergedBundled = bundled.map(song => storedById.get(song.id) || song);
    const customSongs = storedHydrated.filter(song => !state.bundledSongMap.has(song.id));
    state.songs = ensureUniqueSongNumbers([...mergedBundled, ...customSongs]);
    saveStored('bible-songs', songsForSync(state.songs));
  } catch (error) {
    console.warn('Bundled song library could not be loaded', error);
  }
}
function savePhotosLocal(items, updatedAt = Date.now()) {
  state.photos = items;
  saveStored('bible-photos', items);
  localStorage.setItem('bible-photos-updated-at', String(updatedAt));
}
function photoSyncMetadata(photo) {
  const { dataUrl, originalDataUrl, ...meta } = photo || {};
  return {
    ...meta,
    dataUrl: '',
    originalDataUrl: '',
    hasPhotoData: Boolean(dataUrl || photo?.url),
    hasOriginalPhotoData: Boolean(originalDataUrl),
    photoRevision: Number(photo?.updatedAt || 0),
  };
}
function publishPhotoItem(photo) {
  if (!photo?.id) return Promise.resolve(false);
  const revision = Number(photo.updatedAt || Date.now());
  const message = {
    photo: { ...photo, updatedAt: revision },
    photoId: photo.id,
    revision,
    updatedAt: libraryUpdatedAt('bible-photos'),
    sourceId: state.sharedClientId,
  };
  return publishSharedMessageWithAck(`${SHARED_PHOTO_ITEMS_TOPIC}/${encodeURIComponent(photo.id)}`, message);
}
function publishPhotos(changedPhotos = []) {
  publishSharedMessage(SHARED_PHOTOS_TOPIC, {
    items: state.photos.map(photoSyncMetadata),
    updatedAt: libraryUpdatedAt('bible-photos'),
    sourceId: state.sharedClientId,
  }, 'photos');
  const publishing = (changedPhotos || []).map(photo => publishPhotoItem(photo));
  firebaseSetSection('photos', state.photos, libraryUpdatedAt('bible-photos'));
  return Promise.all(publishing);
}
function normalizeChurchSettings(value = state.church) {
  const themes = ['classic', 'xbox', 'midnight', 'royal', 'violet'];
  const accents = ['electric', 'blue', 'teal', 'pink', 'orange', 'green'];
  return {
    churchName: String(value?.churchName || '').trim().slice(0, 90),
    logo: String(value?.logo || ''),
    theme: themes.includes(value?.theme) ? value.theme : 'classic',
    appTheme: value?.appTheme === 'dark' ? 'dark' : 'navy',
    accent: 'electric',
  };
}
function applyAppTheme() {
  const settings = normalizeChurchSettings();
  const appTheme = settings.appTheme || 'navy';
  document.documentElement.dataset.appTheme = appTheme;
  document.documentElement.dataset.accent = settings.accent || 'electric';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', appTheme === 'dark' ? '#070b16' : '#0b1020');
  const darkMode = appTheme === 'dark';
  document.querySelectorAll('[data-action="app-dark-toggle"]').forEach(button => {
    button.textContent = darkMode ? 'Switch to Light' : 'Switch to Dark';
    button.setAttribute('aria-pressed', darkMode ? 'true' : 'false');
    button.title = `Turn dark mode ${darkMode ? 'off' : 'on'}`;
  });
}
function saveChurchSettingsLocal(value, updatedAt = Date.now()) {
  state.church = normalizeChurchSettings(value);
  saveStored('bible-church-settings', state.church);
  localStorage.setItem('bible-church-settings-updated-at', String(updatedAt));
  applyAppTheme();
}
function publishChurchSettings() {
  publishSharedMessage(SHARED_CHURCH_TOPIC, {
    settings: state.church,
    updatedAt: libraryUpdatedAt('bible-church-settings'),
    sourceId: state.sharedClientId,
  }, 'church');
  firebaseSetSection('church', state.church, libraryUpdatedAt('bible-church-settings'));
}
function receiveSharedChurchSettings(message) {
  if (!message || !message.settings) return;
  state.receivedChurchSettings = true;
  if (message.sourceId === state.sharedClientId) return;
  if (Number(message.updatedAt || 0) <= libraryUpdatedAt('bible-church-settings')) return;
  saveChurchSettingsLocal(message.settings, Number(message.updatedAt || Date.now()));
  const routeName = parseHash().name;
  if (routeName === 'settings') renderSettings();
  else if (routeName === 'display') renderDisplayPayload(readDisplayState());
}
function receiveSharedLibrary(kind, message) {
  if (!message || !Array.isArray(message.items)) return;
  const config = {
    shortcuts: ['bible-shortcuts', saveShortcutsLocal],
    notes: ['bible-notes', saveNotesLocal],
    recents: ['bible-recent-verses', saveRecentsLocal],
    songs: ['bible-songs', saveSongsLocal],
    photos: ['bible-photos', savePhotosLocal],
  }[kind];
  if (!config) return;
  const [storageKey, saveLocal] = config;
  state.receivedSharedLibraries[kind] = true;
  if (message.sourceId === state.sharedClientId) return;
  if (Number(message.updatedAt || 0) <= libraryUpdatedAt(storageKey)) return;
  let items = message.items;
  if (kind === 'photos') {
    const existingById = new Map(state.photos.map(photo => [photo.id, photo]));
    items = message.items.map(remote => {
      const existing = existingById.get(remote?.id);
      const remoteRevision = Number(remote?.photoRevision || remote?.updatedAt || 0);
      const keepExistingData = existing && (!remoteRevision || Number(existing.updatedAt || 0) >= remoteRevision);
      return {
        ...remote,
        dataUrl: remote?.dataUrl || (keepExistingData ? existing?.dataUrl || '' : ''),
        originalDataUrl: remote?.originalDataUrl || existing?.originalDataUrl || '',
        originalWidth: Number(remote?.originalWidth || existing?.originalWidth || 0),
        originalHeight: Number(remote?.originalHeight || existing?.originalHeight || 0),
        crop: remote?.crop || existing?.crop || null,
      };
    });
  }
  saveLocal(items, Number(message.updatedAt || Date.now()));
  if (kind === 'photos') requestMissingPhotoData(items);
  const routeName = parseHash().name;
  if (routeName === 'display' && kind === 'photos' && readDisplayState().type === 'photos') renderDisplayPayload(readDisplayState());
  else if (routeName === 'home' && !state.shortcutModal && !state.noteModal) renderHome();
  else if (routeName === 'songs' && !state.songModal) renderSongs();
  else if (routeName === 'photos' && !state.photoModal) renderPhotos();
}
const photoRequestTimes = new Map();
function requestMissingPhotoData(photos) {
  const now = Date.now();
  const missing = (photos || []).filter(photo => {
    if (!photo?.id || photoSrc(photo)) return false;
    if (photo.hasPhotoData === false) return false;
    const last = Number(photoRequestTimes.get(photo.id) || 0);
    if (now - last < 5000) return false;
    photoRequestTimes.set(photo.id, now);
    return true;
  });
  if (!missing.length) return;
  publishSharedMessage(SHARED_PHOTO_REQUEST_TOPIC, {
    ids: missing.map(photo => photo.id),
    revisions: Object.fromEntries(missing.map(photo => [photo.id, Number(photo.photoRevision || photo.updatedAt || 0)])),
    updatedAt: now,
    sourceId: state.sharedClientId,
  }, `photo-request-${now}`, { retain: false });
}
function publishSyncRequest() {
  const now = Date.now();
  if (now - Number(state.lastSyncRequestAt || 0) < 8000) return;
  state.lastSyncRequestAt = now;
  publishSharedMessage(SHARED_SYNC_REQUEST_TOPIC, {
    requestId: makeId(),
    updatedAt: now,
    sourceId: state.sharedClientId,
  }, `sync-request-${now}`, { retain: false });
}
const answeredSyncRequests = new Map();
function receiveSharedSyncRequest(message) {
  if (!message || message.sourceId === state.sharedClientId || !message.requestId) return;
  if (Date.now() - Number(message.updatedAt || 0) > 15000) return;
  if (answeredSyncRequests.has(message.requestId)) return;
  answeredSyncRequests.set(message.requestId, Date.now());
  if (answeredSyncRequests.size > 80) {
    [...answeredSyncRequests.entries()].slice(0, 30).forEach(([key]) => answeredSyncRequests.delete(key));
  }
  setTimeout(() => {
    const sourceId = state.sharedClientId;
    const display = readDisplayState();
    if (Number(display.updatedAt || 0)) {
      publishSharedMessage(SHARED_DISPLAY_TOPIC, { ...display, sourceId }, `sync-display-${message.requestId}`, { retain: false });
    }
    if (state.shortcuts.length) publishSharedMessage(SHARED_SHORTCUTS_TOPIC, { items: state.shortcuts, updatedAt: libraryUpdatedAt('bible-shortcuts'), sourceId }, `sync-shortcuts-${message.requestId}`, { retain: false });
    if (state.notes.length) publishSharedMessage(SHARED_NOTES_TOPIC, { items: state.notes, updatedAt: libraryUpdatedAt('bible-notes'), sourceId }, `sync-notes-${message.requestId}`, { retain: false });
    if (state.recents.length) publishSharedMessage(SHARED_RECENTS_TOPIC, { items: state.recents, updatedAt: libraryUpdatedAt('bible-recent-verses'), sourceId }, `sync-recents-${message.requestId}`, { retain: false });
    if (state.songs.length && hasSongCustomizations()) publishSharedMessage(SHARED_SONGS_TOPIC, { items: songsForSync(state.songs), updatedAt: libraryUpdatedAt('bible-songs'), sourceId }, `sync-songs-${message.requestId}`, { retain: false });
    if (state.photos.length) publishSharedMessage(SHARED_PHOTOS_TOPIC, { items: state.photos.map(photoSyncMetadata), updatedAt: libraryUpdatedAt('bible-photos'), sourceId }, `sync-photos-${message.requestId}`, { retain: false });
    const church = normalizeChurchSettings();
    if (church.churchName || church.logo || church.theme !== 'classic' || church.appTheme !== 'navy') {
      publishSharedMessage(SHARED_CHURCH_TOPIC, { settings: church, updatedAt: libraryUpdatedAt('bible-church-settings'), sourceId }, `sync-church-${message.requestId}`, { retain: false });
    }
  }, 120 + Math.random() * 380);
}
function receiveSharedPhotoRequest(message) {
  if (!message || message.sourceId === state.sharedClientId || !Array.isArray(message.ids)) return;
  const wanted = new Set(message.ids);
  const revisions = message.revisions || {};
  state.photos.filter(photo => {
    if (!wanted.has(photo.id) || !photoSrc(photo)) return false;
    const requestedRevision = Number(revisions[photo.id] || 0);
    return !requestedRevision || Number(photo.updatedAt || 0) >= requestedRevision;
  }).forEach(photo => publishPhotoItem(photo));
}
function receiveSharedPhotoItem(message) {
  const incoming = message?.photo;
  if (!incoming?.id || message.sourceId === state.sharedClientId) return;
  const revision = Number(message.revision || incoming.updatedAt || 0);
  const index = state.photos.findIndex(photo => photo.id === incoming.id);
  const existing = index >= 0 ? state.photos[index] : null;
  if (existing && Number(existing.updatedAt || 0) > revision) return;
  const items = [...state.photos];
  const merged = { ...existing, ...incoming, updatedAt: revision || Date.now() };
  if (index >= 0) items[index] = merged;
  else items.unshift(merged);
  try {
    savePhotosLocal(items, libraryUpdatedAt('bible-photos') || Number(message.updatedAt || Date.now()));
  } catch {
    return;
  }
  if (state.pendingPhotoProjectionId === merged.id && photoSrc(merged)) {
    state.pendingPhotoProjectionId = null;
    sendPhotosToDisplay([merged], 0, false);
  }
  const routeName = parseHash().name;
  if (routeName === 'display' && readDisplayState().type === 'photos') renderDisplayPayload(readDisplayState());
  else if (routeName === 'photos' && !state.photoModal) renderPhotos();
  else if (document.querySelector('[data-preview-panel]')) refreshPreviewPanel();
}
function seedSharedLibraries() {
  setTimeout(() => {
    if (!connectedSharedClients().length) return;
    if (!state.receivedSharedLibraries.shortcuts && state.shortcuts.length) publishShortcuts();
    if (!state.receivedSharedLibraries.notes && state.notes.length) publishNotes();
    if (!state.receivedSharedLibraries.recents && state.recents.length) publishRecents();
    if (!state.receivedSharedLibraries.songs && state.songs.length && hasSongCustomizations()) publishSongs();
    if (!state.receivedSharedLibraries.photos && state.photos.length) publishPhotos();
    const church = normalizeChurchSettings();
    if (!state.receivedChurchSettings && (church.churchName || church.logo || church.theme !== 'classic' || church.appTheme !== 'navy')) publishChurchSettings();
  }, 2500);
}
function connectSharedDisplay() {
  if (!window.mqtt || state.sharedClients.length) return;
  state.sharedStatus = 'connecting';
  updateSharedStatusUi();
  SHARED_DISPLAY_BROKERS.forEach((broker, index) => {
    try {
      const client = window.mqtt.connect(broker, {
        clientId: `${state.sharedClientId}-${index}`,
        clean: true,
        connectTimeout: 4500,
        reconnectPeriod: 1200,
      });
      state.sharedClients.push(client);
      if (!state.sharedClient) state.sharedClient = client;
      client.on('connect', () => {
        refreshSharedStatus();
        const sharedTopics = [
          SHARED_DISPLAY_TOPIC,
          SHARED_SHORTCUTS_TOPIC,
          SHARED_NOTES_TOPIC,
          SHARED_RECENTS_TOPIC,
          SHARED_SONGS_TOPIC,
          SHARED_PHOTOS_TOPIC,
          `${SHARED_PHOTO_ITEMS_TOPIC}/+`,
          SHARED_PHOTO_REQUEST_TOPIC,
          SHARED_SYNC_REQUEST_TOPIC,
          SHARED_CHURCH_TOPIC,
        ];
        const subscribeTopics = (attempt = 0) => {
          if (!client.connected) return;
          let settled = false;
          const retry = () => {
            if (!settled) {
              settled = true;
              if (attempt < 6) setTimeout(() => subscribeTopics(attempt + 1), 300 * (attempt + 1));
            }
          };
          const timer = setTimeout(retry, 1800);
          try {
            client.subscribe(sharedTopics, { qos: 1 }, (error, granted) => {
              clearTimeout(timer);
              if (!error && (!granted || granted.length)) {
                settled = true;
                client.bibleSharedSubscribed = true;
                setTimeout(publishSyncRequest, 350);
              } else retry();
            });
          } catch {
            clearTimeout(timer);
            retry();
          }
        };
        subscribeTopics();
        const pendingEntries = Object.entries(state.sharedPending);
        setTimeout(() => {
          pendingEntries.forEach(([pendingKey, pending]) => {
            const attemptPublish = (attempt = 0) => {
              if (!client.connected || !state.sharedPending[pendingKey]) return;
              let settled = false;
              const retryOrDrop = error => {
                if (settled) return;
                settled = true;
                if (!error) {
                  delete state.sharedPending[pendingKey];
                } else if (attempt < 4) {
                  setTimeout(() => attemptPublish(attempt + 1), 350 * (attempt + 1));
                }
              };
              const timer = setTimeout(() => retryOrDrop(new Error('publish timeout')), 2200);
              try {
                client.publish(pending.topic, JSON.stringify(pending.message), { qos: 1, retain: pending.retain !== false }, error => {
                  clearTimeout(timer);
                  retryOrDrop(error);
                });
              } catch (error) {
                clearTimeout(timer);
                retryOrDrop(error);
              }
            };
            attemptPublish();
          });
        }, 120);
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
          else if (topic === SHARED_PHOTOS_TOPIC) receiveSharedLibrary('photos', message);
          else if (topic.startsWith(`${SHARED_PHOTO_ITEMS_TOPIC}/`)) receiveSharedPhotoItem(message);
          else if (topic === SHARED_PHOTO_REQUEST_TOPIC) receiveSharedPhotoRequest(message);
          else if (topic === SHARED_SYNC_REQUEST_TOPIC) receiveSharedSyncRequest(message);
          else if (topic === SHARED_CHURCH_TOPIC) receiveSharedChurchSettings(message);
        } catch {}
      });
      client.on('close', refreshSharedStatus);
      client.on('error', refreshSharedStatus);
    } catch {}
  });
  refreshSharedStatus();
}

function publishDisplay(payload) {
  const message = { ...payload, updatedAt: Date.now(), sourceId: state.sharedClientId };
  saveStored('bible-display-state', message);
  getDisplayChannel()?.postMessage(message);
  publishSharedDisplay(message);
  firebaseSetSection('display', message, message.updatedAt);
  if (parseHash().name === 'display') renderDisplayPayload(message);
  else if (document.querySelector('[data-preview-panel]')) refreshPreviewPanel();
}
function openDisplayWindow() {
  if (state.displayWindow && !state.displayWindow.closed) {
    return state.displayWindow;
  }
  const url = displayLink();
  const win = window.open(url, 'verseVIEWSecondScreen', 'popup=yes,width=1280,height=720');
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
function formatRefTelugu(ref) {
  const meta = bookMeta(ref.book);
  return meta ? `${meta.telugu} ${ref.chapter}:${ref.verse}` : `పుస్తకము ${ref.book} ${ref.chapter}:${ref.verse}`;
}
function shortcutReferenceMarkup(ref) {
  return `<span class="shortcut-verse-head">${escapeHtml(formatRef(ref))}</span><span class="shortcut-verse-sub">${escapeHtml(formatRefTelugu(ref))}</span>`;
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
  const songSections = song && Array.isArray(song.sections) ? song.sections.filter(section => section && section.lyrics) : [];
  const photos = payload.type === 'photos' ? resolvePayloadPhotos(payload) : [];
  const first = items[0];
  let title = 'Live preview';
  let body = '<p class="preview-empty">Nothing is on the second screen yet.</p>';
  if (photos.length) {
    const index = clamp(Number(payload.photoIndex) || 0, 0, photos.length - 1);
    const photo = photos[index];
    title = photo.name || 'Photo on screen';
    body = `<div class="preview-photo-inline"><img src="${escapeAttr(photo.dataUrl || photo.url)}" alt="${escapeAttr(photo.name || 'Photo')}"></div><p class="preview-subtext">${index + 1} of ${photos.length}${payload.autoSlides ? ' • auto slides' : ''}</p>`;
  } else if (song) {
    const sections = songSections;
    const activeIndex = Number.isInteger(payload.activeSectionIndex) ? clamp(Number(payload.activeSectionIndex), 0, Math.max(0, sections.length - 1)) : null;
    const visibleSections = activeIndex == null ? sections : [sections[activeIndex]].filter(Boolean);
    title = song.title || 'Song on screen';
    const partStatus = activeIndex == null ? `${sections.length} lyric part${sections.length === 1 ? '' : 's'}` : `${sections[activeIndex]?.label || 'Lyric part'} • ${activeIndex + 1} of ${sections.length}`;
    body = `<p class="preview-reference">${escapeHtml(song.title || 'Song')}</p><p class="preview-text note-preview-text">${escapeHtml(summarizeText(visibleSections.map(section => section.lyrics).join('\n'), 165))}</p><p class="preview-subtext">${escapeHtml(partStatus)}</p>`;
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
  const songControls = song && songSections.length > 1 ? `
      <div class="preview-actions song-preview-stepper">
        <button class="icon-text-button" type="button" data-action="display-song-prev" aria-label="Previous lyric part">↑ Up</button>
        <button class="icon-text-button" type="button" data-action="display-song-next" aria-label="Next lyric part">Down ↓</button>
      </div>` : '';
  return `
    <aside class="preview-panel preview-theme-${escapeAttr(normalizeChurchSettings().theme)}" data-preview-panel>
      <div class="panel-heading"><span>${escapeHtml(title)}</span></div>
      <div class="preview-box">${body}</div>
      ${verseControls}
      ${songControls}
      <div class="preview-actions main-actions">
        <button class="button compact-primary" type="button" data-action="open-display">Open 2nd screen</button>
        <button class="button secondary-light" type="button" data-action="clear-display">Clear</button>
      </div>
    </aside>`;
}

function refreshPreviewPanel() {
  const panel = document.querySelector('[data-preview-panel]');
  if (!panel) return;
  if (panel.classList.contains('photo-preview-panel')) panel.outerHTML = photoPreviewPanelHtml();
  else panel.outerHTML = previewPanelHtml();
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
function stepDisplaySong(delta) {
  const payload = readDisplayState();
  const song = payload?.type === 'song' ? payload.song : null;
  const sections = Array.isArray(song?.sections) ? song.sections.filter(section => section && section.lyrics) : [];
  if (!song || sections.length < 2) {
    showToast('Show a song with multiple lyric parts first');
    return;
  }
  const activeRaw = payload.activeSectionIndex;
  const active = Number.isInteger(activeRaw) ? clamp(activeRaw, 0, sections.length - 1) : -1;
  const target = active + delta;
  if (target < -1 || target >= sections.length) {
    showToast(delta > 0 ? 'Already at the last lyric part' : 'Already showing the full song');
    return;
  }
  const activeSectionIndex = target === -1 ? null : target;
  publishDisplay({ ...payload, type: 'song', items: [], song, activeSectionIndex });
  showToast(activeSectionIndex == null ? 'Full song on screen 2' : `${sections[activeSectionIndex].label || `Part ${activeSectionIndex + 1}`} on screen 2`);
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
  const libraryKey = sectionId === 'notes' ? 'notes' : sectionId === 'shortcuts' ? 'shortcuts' : null;
  if (libraryKey) state.homeLibrary = libraryKey;
  if (parseHash().name !== 'home') location.hash = '#/';
  else renderHome();
  if (libraryKey) {
    setTimeout(() => {
      scrollHomeLibrary(libraryKey);
      document.querySelector('.home-library-browser')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, parseHash().name === 'home' ? 90 : 260);
  }
}
function menuHtml() {
  return `
    <div class="menu-layer ${state.menuOpen ? 'open' : ''}" aria-hidden="${state.menuOpen ? 'false' : 'true'}">
      <button class="menu-backdrop" type="button" data-action="menu-close" aria-label="Close menu"></button>
      <aside class="menu-panel" aria-label="verseVIEW menu">
        <div class="menu-title"><span class="brand-icon small">✝</span><div><strong>verseVIEW</strong><small>Version 10.0.0</small></div></div>
        <button class="menu-item" type="button" data-action="goto-home"><span>Home</span><small>fast verse picker</small></button>
        <button class="menu-item primary-menu-item" type="button" data-action="open-display"><span>Open 2nd screen</span><small>projector window</small></button>
        <button class="menu-item" type="button" data-action="copy-display-link"><span>Copy display link</span><small>use on any device</small></button>
        <button class="menu-item" type="button" data-action="clear-display"><span>Clear display</span><small>white screen</small></button>
        <button class="menu-item" type="button" data-action="goto-shortcuts"><span>Shortcut verses</span><small>add or edit</small></button>
        <button class="menu-item" type="button" data-action="goto-notes"><span>Prayer notes</span><small>show on screen</small></button>
        <button class="menu-item" type="button" data-action="goto-songs"><span>Songs</span><small>lyrics and projection</small></button>
        <button class="menu-item" type="button" data-action="goto-photos"><span>Photos</span><small>slides and projection</small></button>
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
  const churchName = normalizeChurchSettings().churchName || 'Church';
  return `
    <header class="topbar">
      <div class="topbar-main">
        <div class="top-left">
          <button class="hamburger ${state.menuOpen ? 'active' : ''}" type="button" data-action="menu-toggle" aria-label="Open menu" aria-expanded="${state.menuOpen ? 'true' : 'false'}"><span></span><span></span><span></span></button>
        </div>
        <div class="church-header-title" title="${escapeAttr(churchName)}"><strong>${escapeHtml(churchName)}</strong></div>
        <div class="top-actions">
          <button class="pill-control hide-small" type="button" data-action="font-reset" title="Reset reading size">Aa</button>
        </div>
      </div>
      <form class="search-form" role="search" aria-label="Bible search">
        <span class="search-icon">⌕</span>
        <input type="search" name="q" value="${escapeAttr(searchValue)}" autocomplete="off" enterkeyhint="search"
          placeholder="John 3:16, కీర్తనల గ్రంథము 23:1, or search" aria-label="Reference or word search">
        <button class="search-submit" type="submit">Open</button>
        <div class="search-suggestions" data-search-suggestions hidden></div>
      </form>
    </header>
    ${menuHtml()}
    <main class="page">${content}
      <p class="footer-note"><strong class="software-credit">Created by BDMsoftware.</strong> English text: King James Version (public domain). Telugu text: Telugu Old Version (BSI). <a href="https://app.devin.ai/sessions/b6e9ba4ebc744537a47951d02ff63abe">Request changes</a></p>
    </main>`;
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
function resolvePayloadPhotos(payload) {
  const rawPhotos = Array.isArray(payload?.photos) ? payload.photos : [];
  const resolved = rawPhotos.map(photo => {
    const local = state.photos.find(item => item.id === photo?.id);
    return {
      ...photo,
      name: photo?.name || local?.name || '',
      dataUrl: photo?.dataUrl || local?.dataUrl || '',
      url: photo?.url || local?.url || '',
    };
  });
  requestMissingPhotoData(resolved.filter(photo => photo?.id && !photo.dataUrl && !photo.url));
  return resolved.filter(photo => photo && (photo.dataUrl || photo.url));
}
function renderDisplayPayload(payload) {
  document.title = 'verseVIEW Display';
  const themeClass = projectionThemeClass();
  const items = payload?.items || [];
  if (payload?.type !== 'photos' && photoSlideTimer) {
    clearTimeout(photoSlideTimer);
    photoSlideTimer = null;
    photoSlideTimerKey = '';
  }
  if (payload?.type === 'photos') {
    const photos = resolvePayloadPhotos(payload);
    if (!photos.length) {
      app.innerHTML = `<main class="projection-screen projection-waiting ${themeClass}">${projectionBrandingHtml(true)}</main>`;
      return;
    }
    const index = clamp(Number(payload.photoIndex) || 0, 0, photos.length - 1);
    const photo = photos[index];
    const src = photo.dataUrl || photo.url;
    app.innerHTML = `
      <main class="projection-screen projection-photo-screen ${themeClass}">
        <div class="display-local-controls">
          <button type="button" data-action="font-down" aria-label="Smaller text">A−</button>
          <button type="button" data-action="font-up" aria-label="Larger text">A+</button>
          <button type="button" data-action="toggle-fullscreen" aria-label="Fullscreen">Full</button>
        </div>
        ${projectionBrandingHtml()}
        <div class="projection-photo-stage">
          <img src="${escapeAttr(src)}" alt="Projected photo">
        </div>
      </main>`;
    if (payload.autoSlides && photos.length > 1) {
      const duration = Math.max(3000, Number(payload.slideDuration) || 7000);
      const slideKey = JSON.stringify([photos.map(item => item.id || item.name), index, duration, Number(payload.updatedAt || 0)]);
      if (photoSlideTimerKey !== slideKey) {
        clearTimeout(photoSlideTimer);
        photoSlideTimerKey = slideKey;
        photoSlideTimer = setTimeout(() => {
          photoSlideTimer = null;
          photoSlideTimerKey = '';
          if (parseHash().name !== 'display') return;
          renderDisplayPayload({ ...payload, photoIndex: (index + 1) % photos.length });
        }, duration);
      }
    } else {
      clearTimeout(photoSlideTimer);
      photoSlideTimer = null;
      photoSlideTimerKey = '';
    }
    return;
  }
  if (payload?.type === 'song') {
    const song = payload.song || {};
    const sections = Array.isArray(song.sections) ? song.sections.filter(section => section && section.lyrics) : [];
    if (!sections.length) {
      app.innerHTML = `<main class="projection-screen projection-waiting ${themeClass}">${projectionBrandingHtml(true)}</main>`;
      return;
    }
    const activeIndex = Number.isInteger(payload.activeSectionIndex) ? clamp(Number(payload.activeSectionIndex), 0, sections.length - 1) : null;
    const visibleSections = activeIndex == null ? sections : [sections[activeIndex]];
    const lyricsLength = visibleSections.reduce((total, section) => total + String(section.lyrics || '').length, 0);
    const density = lyricsLength < 650 ? 'size-large' : lyricsLength < 1400 ? 'size-medium' : lyricsLength < 2400 ? 'size-compact' : 'size-dense';
    const lyricClass = songLanguage(song) === 'telugu' ? 'projection-te' : 'projection-en';
    const sectionCards = visibleSections.map((section, index) => `
      <section class="projection-song-section">
        <h3>${escapeHtml(section.label || `Part ${index + 1}`)}</h3>
        <p class="${lyricClass}">${escapeHtml(section.lyrics || '')}</p>
      </section>`).join('');
    app.innerHTML = `
      <main class="projection-screen projection-song-screen ${density} ${themeClass}">
        <div class="display-local-controls">
          <button type="button" data-action="font-down" aria-label="Smaller text">A−</button>
          <button type="button" data-action="font-up" aria-label="Larger text">A+</button>
          <button type="button" data-action="toggle-fullscreen" aria-label="Fullscreen">Full</button>
        </div>
        ${projectionBrandingHtml()}
        <div class="projection-content projection-song-content">
          <article class="projection-item projection-song-item">
            <div class="projection-item-ref projection-song-title"><strong>${escapeHtml(song.title || 'Song')}</strong></div>
            ${sectionCards}
          </article>
        </div>
      </main>`;
    requestAnimationFrame(fitProjectionSongLayout);
    return;
  }
  if (payload?.type === 'notes') {
    const notes = Array.isArray(payload.notes) ? payload.notes : [];
    if (!notes.length) {
      app.innerHTML = `<main class="projection-screen projection-waiting ${themeClass}">${projectionBrandingHtml(true)}</main>`;
      return;
    }
    const cards = notes.map(note => `
      <article class="projection-note-card">
        <h2>${escapeHtml(note.names || 'Prayer note')}</h2>
        <p>${escapeHtml(note.note || '')}</p>
        ${projectionNoteScheduleHtml(note)}
        ${note.address ? `<div class="projection-note-address">${escapeHtml(note.address)}</div>` : ''}
      </article>`).join('');
    app.innerHTML = `
      <main class="projection-screen projection-notes-screen notes-${Math.min(notes.length, 3)} ${themeClass}">
        <div class="display-local-controls">
          <button type="button" data-action="font-down" aria-label="Smaller text">A−</button>
          <button type="button" data-action="font-up" aria-label="Larger text">A+</button>
          <button type="button" data-action="toggle-fullscreen" aria-label="Fullscreen">Full</button>
        </div>
        ${projectionBrandingHtml()}
        <div class="projection-notes-content">${cards}</div>
      </main>`;
    return;
  }
  if (!items.length) {
    app.innerHTML = `
      <main class="projection-screen projection-waiting ${themeClass}">
        <div class="display-local-controls">
          <button type="button" data-action="font-down" aria-label="Smaller text">A−</button>
          <button type="button" data-action="font-up" aria-label="Larger text">A+</button>
          <button type="button" data-action="toggle-fullscreen" aria-label="Fullscreen">Full</button>
        </div>
        ${projectionBrandingHtml(true)}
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
    <main class="projection-screen ${projectionSizeClass(items)} ${themeClass}">
      <div class="display-local-controls">
        <button type="button" data-action="font-down" aria-label="Smaller text">A−</button>
        <button type="button" data-action="font-up" aria-label="Larger text">A+</button>
        <button type="button" data-action="toggle-fullscreen" aria-label="Fullscreen">Full</button>
      </div>
      ${projectionBrandingHtml()}
      <div class="projection-content">${cards}</div>
    </main>`;
}
function renderDisplay() {
  renderDisplayPayload(readDisplayState());
}

function shortcutReferenceText(shortcut) {
  return (shortcut.refs || []).map(formatRef).join('  •  ');
}
function verseRowForRef(ref) {
  const book = state.bookData.get(Number(ref.book));
  const row = (book?.chapters?.[Number(ref.chapter) - 1] || []).find(item => Number(ref.verse) >= item[0] && Number(ref.verse) <= item[1]);
  return row || null;
}
function shortcutVerseTextHtml(ref) {
  const row = verseRowForRef(ref);
  if (!row) return '<span class="shortcut-verse-loading">Loading verse…</span>';
  const [, , english, telugu] = row;
  return `<span class="shortcut-verse-text te">${escapeHtml(summarizeText(telugu, 170))}</span><span class="shortcut-verse-text en">${escapeHtml(summarizeText(english, 150))}</span>`;
}
function updateShortcutVerseTexts() {
  document.querySelectorAll('.shortcut-verse-box[data-ref]').forEach(button => {
    const ref = parseRefKey(button.dataset.ref);
    if (!ref) return;
    button.innerHTML = shortcutReferenceMarkup(ref);
  });
}
function recentVerseTextHtml(entry) {
  const refs = normalizeRefs(entry?.refs || []);
  if (!refs.length) return '';
  const rows = refs.map(ref => verseRowForRef(ref));
  if (rows.some(row => !row)) return '<span class="shortcut-verse-loading">Loading Telugu verse…</span>';
  const telugu = rows.map(row => row[3]).join(' ');
  const english = rows.map(row => row[2]).join(' ');
  return `<span class="shortcut-verse-text te">${escapeHtml(summarizeText(telugu, 150))}</span><span class="shortcut-verse-text en">${escapeHtml(summarizeText(english, 120))}</span>`;
}
function updateRecentVerseTexts() {
  document.querySelectorAll('.recent-card[data-recent-open]').forEach(button => {
    const entry = state.recents.find(item => item.id === button.dataset.recentOpen);
    const target = button.querySelector('.recent-verse-copy');
    if (entry && target) target.innerHTML = recentVerseTextHtml(entry);
  });
}
function preloadShortcutBooks() {
  const ids = [...new Set([
    ...state.shortcuts.flatMap(shortcut => normalizeRefs(shortcut.refs || []).map(ref => Number(ref.book))),
    ...state.recents.flatMap(entry => normalizeRefs(entry.refs || []).map(ref => Number(ref.book))),
  ].filter(Boolean))];
  const missing = ids.filter(id => !state.bookData.has(id));
  if (!missing.length) return;
  Promise.all(missing.map(id => loadBook(id))).then(() => {
    if (parseHash().name === 'home') {
      updateShortcutVerseTexts();
      updateRecentVerseTexts();
    }
  }).catch(() => {});
}
function shortcutsSectionHtml() {
  const cards = state.shortcuts.map(shortcut => {
    const refs = normalizeRefs(shortcut.refs || []);
    const expanded = state.expandedShortcuts.has(shortcut.id);
    const verseButtons = refs.map(ref => `
      <button class="shortcut-verse-box" type="button" data-shortcut-verse="${escapeAttr(shortcut.id)}" data-ref="${escapeAttr(refKey(ref))}" title="Project ${escapeAttr(formatRef(ref))}">
        ${shortcutReferenceMarkup(ref)}
      </button>`).join('');
    return `
    <article class="shortcut-card collapsible-card ${expanded ? 'expanded' : ''}">
      <div class="shortcut-card-head collapsible-card-head">
        <button class="collapse-toggle shortcut-collapse-toggle" type="button" data-shortcut-toggle="${escapeAttr(shortcut.id)}" aria-expanded="${expanded ? 'true' : 'false'}">
          <span class="shortcut-main" title="${escapeAttr(shortcut.label || shortcutReferenceText(shortcut))}">
            <strong>${escapeHtml(shortcut.label || shortcutReferenceText(shortcut))}</strong>
            <span>${refs.length} verse${refs.length === 1 ? '' : 's'}</span>
          </span>
          <span class="collapse-arrow" aria-hidden="true">${expanded ? '▴' : '▾'}</span>
        </button>
        <button class="shortcut-head-show" type="button" data-shortcut-open="${escapeAttr(shortcut.id)}">Show</button>
      </div>
      <div class="collapsible-card-body shortcut-collapsible-body">
        <div class="shortcut-verse-list">${verseButtons}</div>
        ${refs.length > 1 ? `<button class="shortcut-show-all" type="button" data-shortcut-open="${escapeAttr(shortcut.id)}">Show all verses</button>` : ''}
        <div class="shortcut-expanded-actions">
          <button type="button" data-shortcut-edit="${escapeAttr(shortcut.id)}" aria-label="Edit ${escapeAttr(shortcut.label || 'shortcut')}">Edit</button>
          <button class="shortcut-delete-action" type="button" data-shortcut-delete="${escapeAttr(shortcut.id)}" aria-label="Delete ${escapeAttr(shortcut.label || 'shortcut')}">Delete</button>
        </div>
      </div>
    </article>`;
  }).join('');
  return `
    <section class="library-section compact-section" id="shortcuts">
      <div class="section-head slim">
        <div class="section-title"><h2>Shortcuts</h2><p>Open a compact shortcut, then tap a verse box or Show all verses.</p></div>
        <button class="button compact-primary" type="button" data-action="shortcut-add">+ Add</button>
      </div>
      <div class="shortcut-grid">${cards || '<div class="empty-state small-empty">No shortcuts yet. Add the verses your church uses often.</div>'}</div>
    </section>`;
}

function recentsSectionHtml() {
  const cards = state.recents.slice(0, 8).map(entry => `
    <button class="recent-card" type="button" data-recent-open="${escapeAttr(entry.id)}">
      <span class="recent-card-top"><strong>${escapeHtml(entry.label || 'Recent verses')}</strong><span>${new Date(entry.openedAt || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span></span>
      <span class="recent-verse-copy">${recentVerseTextHtml(entry)}</span>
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
  if (note.date) parts.push(`<span class="note-date"><small>Date</small><strong>${escapeHtml(formatNoteDate(note.date))}</strong></span>`);
  if (note.time) parts.push(`<span class="note-time"><small>Time</small><strong>${escapeHtml(formatNoteTime(note.time))}</strong></span>`);
  return parts.length ? `<div class="note-schedule">${parts.join('')}</div>` : '';
}
function projectionNoteScheduleHtml(note) {
  const parts = [];
  if (note.date) parts.push(escapeHtml(formatNoteDate(note.date)));
  if (note.time) parts.push(escapeHtml(formatNoteTime(note.time)));
  return parts.length ? `<div class="projection-note-schedule">${parts.join('<span aria-hidden="true">•</span>')}</div>` : '';
}
function notesSectionHtml() {
  const activeIds = new Set(state.notes.map(note => note.id));
  state.selectedNotes = new Set([...state.selectedNotes].filter(id => activeIds.has(id)));
  const cards = state.notes.map(note => {
    const expanded = state.expandedNotes.has(note.id);
    const schedule = [formatNoteDate(note.date), formatNoteTime(note.time)].filter(Boolean).join(' • ');
    return `
    <article class="note-card collapsible-card ${expanded ? 'expanded' : ''}">
      <div class="note-card-top note-collapsible-head">
        <label class="note-mark"><input type="checkbox" data-select-note="${escapeAttr(note.id)}" ${state.selectedNotes.has(note.id) ? 'checked' : ''}> Mark</label>
        <button class="collapse-toggle note-collapse-toggle" type="button" data-note-toggle="${escapeAttr(note.id)}" aria-expanded="${expanded ? 'true' : 'false'}">
          <span class="collapse-arrow" aria-hidden="true">${expanded ? '▴' : '▾'}</span>
          <span class="note-collapsed-copy"><strong>${escapeHtml(note.names || 'Prayer note')}</strong><small>${escapeHtml(schedule || summarizeText(note.note || '', 44))}</small></span>
        </button>
        <button class="note-show-button" type="button" data-note-show="${escapeAttr(note.id)}">Show</button>
      </div>
      <div class="collapsible-card-body note-collapsible-body">
        <p>${escapeHtml(note.note || '')}</p>
        ${noteScheduleHtml(note)}
        ${note.address ? `<div class="note-address">${escapeHtml(note.address)}</div>` : ''}
        <div class="note-actions">
          <button type="button" data-note-edit="${escapeAttr(note.id)}">Edit</button>
          <button type="button" data-note-delete="${escapeAttr(note.id)}">Delete</button>
        </div>
      </div>
    </article>`;
  }).join('');
  return `
    <section class="library-section compact-section" id="notes">
      <div class="section-head slim">
        <div class="section-title"><h2>Prayer notes</h2><p>Open a compact note, mark it, and show it on screen 2.</p></div>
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


const TELUGU_BROWSE_LETTERS = Array.from('అఆఇఈఉఊఎఏఐఒఓకఖగఘచజడతదధనపఫబభమయరలవశషసహ');
const ENGLISH_BROWSE_LETTERS = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
function songNumberValue(value) {
  const number = parseInt(String(value ?? '').trim(), 10);
  return Number.isFinite(number) && number > 0 ? number : null;
}
function nextSongNumber(excludeId = null, songs = state.songs) {
  const used = new Set((songs || [])
    .filter(song => song && song.id !== excludeId)
    .map(song => songNumberValue(song.number))
    .filter(Boolean));
  let number = 1;
  while (used.has(number)) number += 1;
  return number;
}
function ensureUniqueSongNumbers(items) {
  const used = new Set();
  return (Array.isArray(items) ? items : []).map(song => {
    let number = songNumberValue(song?.number);
    if (!number || used.has(number)) {
      number = 1;
      while (used.has(number)) number += 1;
    }
    used.add(number);
    return { ...song, number };
  });
}
function songLyricsPreview(song, limit = 76) {
  return summarizeText((song?.sections || []).map(section => section.lyrics || '').join(' '), limit);
}
function normalizeSongSections(sections) {
  return (Array.isArray(sections) ? sections : []).map((section, index) => ({
    id: section?.id || makeId(),
    label: String(section?.label || `Part ${index + 1}`).trim() || `Part ${index + 1}`,
    lyrics: String(section?.lyrics || '').trim(),
  })).filter(section => section.lyrics);
}
function songAutoTitle(sections) {
  const lyrics = (Array.isArray(sections) ? sections : []).map(section => String(section?.lyrics || '')).join(' ');
  return normalizeSpaces(lyrics).split(/\s+/).filter(Boolean).slice(0, 3).join(' ');
}
function cloneSongEditState(modal) {
  return {
    number: modal?.number || '',
    title: modal?.title || '',
    autoTitle: modal?.autoTitle !== false,
    sections: (modal?.sections || []).map(section => ({ ...section })),
  };
}
function pushSongUndo() {
  if (!state.songModal) return;
  captureSongModal();
  const undoStack = Array.isArray(state.songModal.undoStack) ? state.songModal.undoStack : [];
  undoStack.push(cloneSongEditState(state.songModal));
  state.songModal.undoStack = undoStack.slice(-25);
}
function songLanguage(song) {
  const explicit = String(song?.language || '').toLowerCase();
  if (explicit.startsWith('te')) return 'telugu';
  if (explicit.startsWith('en')) return 'english';
  const text = `${song?.title || ''} ${(song?.sections || []).map(section => section.lyrics || '').join(' ')}`;
  return /[\u0c00-\u0c7f]/.test(text) ? 'telugu' : 'english';
}
function songCategory(song) {
  return String(song?.category || 'General').trim() || 'General';
}
function songSearchText(song) {
  return `${songNumberValue(song.number) || ''} ${song.title || ''} ${song.transliteration || ''} ${(song.sections || []).map(section => `${section.label || ''} ${section.lyrics || ''}`).join(' ')}`.toLocaleLowerCase();
}
function songDigitCount() {
  return Math.max(1, ...state.songs.map(song => String(songNumberValue(song.number) || '').length));
}
function normalizedSongDigitSearch() {
  const count = songDigitCount();
  const digits = Array.isArray(state.songDigitSearch) ? state.songDigitSearch.slice(0, count) : [];
  while (digits.length < count) digits.push('');
  state.songDigitSearch = digits;
  return digits;
}
function songMatchesDigitSearch(song) {
  const selected = normalizedSongDigitSearch();
  if (!selected.some(Boolean)) return true;
  const numberDigits = String(songNumberValue(song.number) || 0).padStart(selected.length, '0');
  return selected.every((digit, index) => !digit || numberDigits[index] === digit);
}
function completeDigitSongNumber() {
  const selected = normalizedSongDigitSearch();
  return selected.length && selected.every(Boolean) ? Number(selected.join('')) : null;
}
function songMatchesSearch(song, query) {
  if (!query) return true;
  const numeric = query.replace(/^#/, '').trim();
  const number = songNumberValue(song.number);
  if (/^\d+$/.test(numeric) && number) {
    const normalizedNumber = String(Number(numeric));
    if (String(number).includes(normalizedNumber)) return true;
  }
  return songSearchText(song).includes(query);
}
function filteredSongs() {
  const query = normalizeSpaces(state.songSearch || '').toLocaleLowerCase();
  return state.songs.slice().sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)) || (songNumberValue(a.number) || 99999) - (songNumberValue(b.number) || 99999) || String(a.title || '').localeCompare(String(b.title || ''))).filter(song => {
    if (state.songFavoritesOnly && !song.favorite) return false;
    return songMatchesSearch(song, query);
  });
}
function songCategories() {
  return [...new Set(state.songs.map(songCategory))].sort((a, b) => a.localeCompare(b));
}
function saveRecentSongs() {
  state.recentSongs = state.recentSongs.slice(0, 10);
  saveStored('bible-recent-songs', state.recentSongs);
}
function recordRecentSong(songId) {
  if (!songId) return;
  state.recentSongs = [songId, ...state.recentSongs.filter(id => id !== songId)].slice(0, 10);
  saveRecentSongs();
}
function songModalHtml() {
  if (!state.songModal) return '';
  const modal = state.songModal;
  const sections = Array.isArray(modal.sections) && modal.sections.length ? modal.sections : [{ id: makeId(), label: 'Chorus', lyrics: '' }];
  const parts = sections.map((section, index) => songPartEditorHtml(section, index)).join('');
  return `
    <div class="modal-backdrop" data-song-modal-backdrop>
      <form class="shortcut-modal song-modal" data-song-form aria-label="Song lyrics editor">
        <div class="modal-head"><h2>${modal.id ? 'Edit song' : 'Add song'}</h2><button type="button" data-action="song-close" aria-label="Close">×</button></div>
        <div class="picker-select-row song-number-title-row">
          <label class="field-label">Song number
            <input type="number" name="number" min="1" step="1" inputmode="numeric" value="${escapeAttr(songNumberValue(modal.number) || nextSongNumber(modal.id))}" placeholder="1" autocomplete="off">
          </label>
          <label class="field-label">Song name
            <input name="title" value="${escapeAttr(modal.title || '')}" placeholder="Auto: first 3 lyrics words" autocomplete="off">
          </label>
        </div>
        <div class="song-parts-list" data-song-parts>${parts}</div>
        <div class="song-split-helper" data-song-split-helper hidden>
          <strong>Make a separate part here?</strong>
          <div>
            <button type="button" data-action="song-quick-part" data-split-here="true" data-part-label="Chorus">Chorus</button>
            <button type="button" data-action="song-quick-part" data-split-here="true" data-part-label="Verse">Verse</button>
            <button type="button" data-action="song-quick-part" data-split-here="true" data-part-label="Bridge">Bridge</button>
          </div>
        </div>
        <div class="song-quick-part-row" aria-label="Quick add song part">
          <span>Add at end</span>
          <button type="button" data-action="song-quick-part" data-part-label="Chorus">+ Chorus</button>
          <button type="button" data-action="song-quick-part" data-part-label="Verse">+ Verse</button>
          <button type="button" data-action="song-quick-part" data-part-label="Bridge">+ Bridge</button>
          <button class="song-undo-button" type="button" data-action="song-undo" ${modal.undoStack?.length ? '' : 'disabled'}>↶ Undo</button>
        </div>
        <button class="button secondary-light add-passage-button" type="button" data-action="song-add-part">+ Add custom part</button>
        <p class="modal-help">Tap inside the lyrics or at an empty line, then choose Chorus, Verse, or Bridge in the dark split box. Choosing one breaks the lyrics there automatically; otherwise use + Add custom part manually. Save when finished.</p>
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
    autoTitle: !String(song.title || '').trim(),
    undoStack: [],
    sections: (song.sections || []).map(section => ({ ...section })),
  } : {
    id: null,
    number: nextSongNumber(),
    title: '',
    autoTitle: true,
    undoStack: [],
    sections: [{ id: makeId(), label: 'Chorus', lyrics: '' }],
  };
  renderSongs();
}
function captureSongModal() {
  const form = document.querySelector('[data-song-form]');
  if (!form || !state.songModal) return;
  state.songModal.number = form.querySelector('input[name="number"]')?.value || '';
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
        <div class="song-part-head-actions">
          <button class="song-editor-show-part" type="button" data-action="song-editor-show-part" data-section-id="${escapeAttr(section.id || '')}" title="Show this part on screen 2" aria-label="Show this part on screen 2">▶ Show</button>
          <button class="song-remove-part" type="button" data-action="song-remove-part" aria-label="Remove lyrics part">×</button>
        </div>
      </div>
      <div class="song-part-type-row" aria-label="Mark lyrics part">
        <span>Mark as</span>
        <button type="button" data-action="song-part-type" data-part-type="Chorus">Chorus</button>
        <button type="button" data-action="song-part-type" data-part-type="Verse">Verse</button>
        <button type="button" data-action="song-part-type" data-part-type="Bridge">Bridge</button>
      </div>
      <label class="field-label">Lyrics
        <textarea name="partLyrics" rows="5" placeholder="Type this song part lyrics">${escapeHtml(section.lyrics || '')}</textarea>
      </label>
    </div>`;
}
function sendSongEditorPartToDisplay(sectionId) {
  if (!state.songModal) return;
  captureSongModal();
  const sections = normalizeSongSections(state.songModal.sections);
  const sectionIndex = sections.findIndex(section => section.id === sectionId);
  const section = sectionIndex >= 0 ? sections[sectionIndex] : null;
  if (!section || !String(section.lyrics || '').trim()) {
    showToast('Add lyrics before showing this part');
    return;
  }
  publishDisplay({
    type: 'song',
    items: [],
    activeSectionIndex: sectionIndex,
    song: {
      id: state.songModal.id || 'song-editor-preview',
      number: songNumberValue(state.songModal.number),
      title: String(state.songModal.title || songAutoTitle(sections) || 'Song').trim() || 'Song',
      sections,
    },
  });
  showToast(`${section.label || `Part ${sectionIndex + 1}`} sent to screen 2`);
}
function sendSongToDisplay(song, sectionId = null) {
  const sections = normalizeSongSections(song?.sections);
  if (!sections.length) {
    showToast('Add lyrics before showing this song');
    return;
  }
  const activeSectionIndex = sectionId ? Math.max(0, sections.findIndex(section => section.id === sectionId)) : null;
  recordRecentSong(song.id);
  publishDisplay({
    type: 'song',
    items: [],
    activeSectionIndex,
    song: {
      id: song.id || makeId(),
      number: songNumberValue(song.number),
      title: String(song.title || 'Song').trim() || 'Song',
      sections,
    },
  });
  if (parseHash().name === 'songs' && !state.songModal) renderSongs();
  showToast(sectionId ? 'Song part sent to second screen' : 'Song sent to second screen');
}
function handleSongSubmit(form) {
  const requestedNumber = songNumberValue(form.querySelector('input[name="number"]')?.value);
  const editingId = state.songModal?.id || null;
  let number = requestedNumber || nextSongNumber(editingId);
  const numberUsed = state.songs.some(song => song.id !== editingId && songNumberValue(song.number) === number);
  const sections = [...form.querySelectorAll('[data-song-part]')].map((part, index) => ({
    id: state.songModal?.sections?.[index]?.id || makeId(),
    label: String(part.querySelector('input[name="partLabel"]')?.value || '').trim() || `Part ${index + 1}`,
    lyrics: String(part.querySelector('textarea[name="partLyrics"]')?.value || '').trim(),
  })).filter(section => section.lyrics);
  const typedTitle = String(form.querySelector('input[name="title"]')?.value || '').trim();
  const title = typedTitle || songAutoTitle(sections);
  if (!sections.length) {
    showToast('Add at least one lyrics part');
    return;
  }
  if (numberUsed) {
    const suggested = nextSongNumber(editingId);
    const input = form.querySelector('input[name="number"]');
    if (input) input.value = String(suggested);
    state.songModal.number = String(suggested);
    showToast(`Song number ${number} is already used — new number ${suggested} added`);
    return;
  }
  const existingSong = editingId ? state.songs.find(item => item.id === editingId) : null;
  const song = {
    ...(existingSong || {}),
    id: editingId || makeId(),
    number,
    title,
    sections,
    userModified: existingSong?.bundled ? true : existingSong?.userModified,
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
function songCardHtml(song) {
  const sections = normalizeSongSections(song.sections);
  const language = songLanguage(song);
  const number = songNumberValue(song.number);
  const expanded = state.expandedSongs.has(song.id);
  const favorite = Boolean(song.favorite);
  const partRows = expanded ? sections.map(section => `
    <button class="song-part-row" type="button" data-song-part-show="${escapeAttr(song.id)}/${escapeAttr(section.id)}" title="Show ${escapeAttr(section.label)} on screen 2">
      <span class="song-part-label">${escapeHtml(section.label)}</span>
      <span class="song-part-copy">${escapeHtml(section.lyrics)}</span>
    </button>`).join('') : '';
  return `
    <article class="song-card ${language}-song-card ${expanded ? 'expanded' : ''} ${favorite ? 'favorite' : ''}" data-song-card="${escapeAttr(song.id)}">
      <button class="song-title-toggle" type="button" data-song-toggle="${escapeAttr(song.id)}" aria-expanded="${expanded ? 'true' : 'false'}" aria-label="${expanded ? 'Close' : 'Open'} ${escapeAttr(song.title || 'song')} lyrics">
        <span class="song-number-badge">${number ? `#${number}` : '#—'}</span>
        <span class="song-title-copy"><strong class="song-name">${escapeHtml(song.title || 'Song')}</strong><small>${sections.length} part${sections.length === 1 ? '' : 's'}</small></span>
        <span class="song-dropdown-chevron" aria-hidden="true">${expanded ? '▴' : '▾'}</span>
      </button>
      <div class="song-action-strip" aria-label="Song actions">
        <button class="song-favorite-button ${favorite ? 'active' : ''}" type="button" data-song-favorite="${escapeAttr(song.id)}" aria-pressed="${favorite ? 'true' : 'false'}" aria-label="${favorite ? 'Remove favorite' : 'Mark favorite'}">${favorite ? '★ Favorite' : '☆ Favorite'}</button>
        <button class="song-show-button song-show-icon" type="button" data-song-show="${escapeAttr(song.id)}" aria-label="Show song on screen 2">▶ Show</button>
      </div>
      <div class="song-lyrics-dropdown ${expanded ? 'open' : ''}"><div class="song-lyrics-dropdown-inner">
        ${partRows || '<div class="empty-state small-empty">No lyrics parts yet.</div>'}
        <div class="song-dropdown-footer">
          <button type="button" data-song-edit="${escapeAttr(song.id)}">Edit parts</button>
          <button class="song-delete-action" type="button" data-song-delete="${escapeAttr(song.id)}">Delete</button>
        </div>
      </div></div>
    </article>`;
}
function songsLanguageSection(language, songs) {
  const title = language === 'telugu' ? 'Telugu songs' : 'English songs';
  const subtitle = language === 'telugu' ? 'తెలుగు పాటలు' : 'English lyrics';
  return `
    <section class="song-language-section ${language}-songs-section">
      <div class="song-language-head"><h3>${title}</h3><span>${subtitle} • ${songs.length}</span></div>
      <div class="songs-grid">${songs.map(songCardHtml).join('') || '<div class="empty-state small-empty">No matching songs.</div>'}</div>
    </section>`;
}
function normalizeImportedSong(raw, index) {
  if (!raw || typeof raw !== 'object') return null;
  const title = String(raw.title || raw.name || raw.song || '').trim();
  if (!title) return null;
  let sourceSections = raw.sections || raw.parts || raw.lyricsParts || raw.lyrics || [];
  let sections = [];
  if (Array.isArray(sourceSections)) {
    sections = sourceSections.map((section, sectionIndex) => {
      if (typeof section === 'string') return { label: `Part ${sectionIndex + 1}`, lyrics: section };
      return {
        label: String(section?.label || section?.name || section?.title || `Part ${sectionIndex + 1}`),
        lyrics: String(section?.lyrics || section?.text || section?.content || ''),
      };
    });
  } else if (sourceSections && typeof sourceSections === 'object') {
    sections = Object.entries(sourceSections).map(([label, lyrics]) => ({ label, lyrics: String(lyrics || '') }));
  } else if (typeof sourceSections === 'string') {
    sections = sourceSections.split(/\n\s*\n/).map((lyrics, sectionIndex) => ({ label: sectionIndex ? `Part ${sectionIndex + 1}` : 'Chorus', lyrics }));
  }
  sections = sections.map((section, sectionIndex) => ({
    id: makeId(),
    label: String(section.label || `Part ${sectionIndex + 1}`).trim() || `Part ${sectionIndex + 1}`,
    lyrics: String(section.lyrics || '').trim(),
  })).filter(section => section.lyrics);
  if (!sections.length) return null;
  return {
    id: makeId(),
    number: songNumberValue(raw.number || raw.songNumber || raw.no || raw.id),
    title,
    sections,
    updatedAt: Date.now() + index,
  };
}
async function handleSongImportFile(file) {
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const rawSongs = Array.isArray(parsed) ? parsed : Array.isArray(parsed.songs) ? parsed.songs : [parsed];
    const imported = rawSongs.map(normalizeImportedSong).filter(Boolean);
    if (!imported.length) {
      showToast('No valid songs found in JSON');
      return;
    }
    if (!confirm(`Add ${imported.length} imported song${imported.length === 1 ? '' : 's'} to the Songs section?`)) {
      showToast('Song import cancelled');
      return;
    }
    const existing = new Set(state.songs.map(song => normalizeSpaces(song.title || '').toLowerCase()));
    const fresh = imported.filter(song => !existing.has(normalizeSpaces(song.title).toLowerCase()));
    const skipped = imported.length - fresh.length;
    if (!fresh.length) {
      showToast('Imported songs already exist');
      return;
    }
    state.songImportOpen = false;
    saveSongsLocal([...state.songs, ...fresh]);
    publishSongs();
    renderSongs();
    showToast(`${fresh.length} song${fresh.length === 1 ? '' : 's'} imported${skipped ? `, ${skipped} duplicate${skipped === 1 ? '' : 's'} skipped` : ''}`);
  } catch (error) {
    showToast('Could not read song JSON');
  }
}
function songsResultsHtml() {
  const matching = filteredSongs();
  return `<div class="songs-grid royal-songs-grid">${matching.map(songCardHtml).join('') || '<div class="empty-state small-empty">No matching songs.</div>'}</div>`;
}
function songDigitPickerHtml() {
  const digits = normalizedSongDigitSearch();
  const selects = digits.map((selected, index) => `
    <select data-song-digit="${index}" aria-label="Song number digit ${index + 1}">
      <option value="">•</option>
      ${Array.from({ length: 10 }, (_, digit) => `<option value="${digit}" ${String(digit) === selected ? 'selected' : ''}>${digit}</option>`).join('')}
    </select>`).join('');
  return `<div class="song-number-picker" aria-label="Search by song number"><span>Song number</span><div>${selects}</div></div>`;
}
function songImportFormatText() {
  return JSON.stringify([
    {
      number: 1,
      title: 'Song name',
      sections: [
        { label: 'Chorus', lyrics: 'Chorus lyrics here' },
        { label: 'Verse 1', lyrics: 'Verse lyrics here' },
      ],
    },
  ], null, 2);
}
function songImportModalHtml() {
  if (!state.songImportOpen) return '';
  return `
    <div class="modal-backdrop" data-song-import-backdrop>
      <div class="shortcut-modal song-import-modal" role="dialog" aria-label="Import songs JSON">
        <div class="modal-head"><h2>Import songs JSON</h2><button type="button" data-action="song-import-close" aria-label="Close">×</button></div>
        <p class="modal-help">Copy this format, prepare your songs JSON, then upload the file.</p>
        <textarea class="song-import-format" readonly rows="12" aria-label="Song JSON format">${escapeHtml(songImportFormatText())}</textarea>
        <div class="modal-actions song-import-actions">
          <button class="button secondary-light" type="button" data-action="song-import-copy">Copy format</button>
          <button class="button compact-primary" type="button" data-action="song-import-upload">Upload JSON file</button>
          <button class="button secondary-light" type="button" data-action="song-import-close">Cancel</button>
        </div>
      </div>
    </div>`;
}
function renderSongs() {
  document.title = 'Songs | verseVIEW';
  const previousModalScroll = state.songModal ? (document.querySelector('.modal-backdrop .shortcut-modal')?.scrollTop || 0) : 0;
  app.innerHTML = pageShell(`
    <div class="crumb-row"><nav class="crumbs"><a href="#/">Home</a><span>›</span><span>Songs</span></nav></div>
    <div class="songs-layout upgraded-songs-layout">
      <section class="songs-panel themed-panel songs-library-panel">
        <div class="section-head slim">
          <div class="section-title"><h2>${state.songFavoritesOnly ? 'Favorite songs' : 'Songs'}</h2><p>Numbered lyrics, favorites, and fast screen-2 control for the singing team.</p></div>
          <div class="section-actions">
            ${state.songFavoritesOnly ? '<button class="pill-control small-pill" type="button" data-action="song-favorites-back">← Back</button>' : '<button class="pill-control small-pill favorites-filter-button" type="button" data-action="song-favorites-open">★ Favorites</button>'}
            <button class="pill-control small-pill" type="button" data-action="song-import">Import JSON</button>
            <button class="button compact-primary" type="button" data-action="song-add">+ Add song</button>
          </div>
        </div>
        <input type="file" data-song-import-input accept=".json,application/json" hidden>
        <div class="song-search-row">
          <span class="search-icon">⌕</span>
          <input type="search" data-song-search value="${escapeAttr(state.songSearch)}" placeholder="Search song number, name, or lyrics" autocomplete="off" enterkeyhint="search">
          <button type="button" data-action="song-search-go">Search</button>
          <button type="button" data-action="song-search-clear">Clear</button>
        </div>
        <div data-song-results>${songsResultsHtml()}</div>
      </section>
      <div class="songs-sidebar">${previewPanelHtml()}</div>
    </div>
    ${songModalHtml()}
    ${songImportModalHtml()}`);
  if (previousModalScroll) {
    const modal = document.querySelector('.modal-backdrop .shortcut-modal');
    if (modal) modal.scrollTop = previousModalScroll;
  }
  if (state.songModal) updateSongSplitHelper();
}


function photoSrc(photo) {
  return photo?.dataUrl || photo?.url || '';
}
function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}
function readFileDataUrl(file, onProgress) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.onprogress = event => {
      if (event.lengthComputable && event.total) onProgress?.(event.loaded / event.total);
    };
    reader.readAsDataURL(file);
  });
}
function photoCanvasDataUrl(canvas, quality = .76) {
  const jpeg = canvas.toDataURL('image/jpeg', .72);
  const webp = canvas.toDataURL('image/webp', quality);
  return webp.startsWith('data:image/webp') && webp.length < jpeg.length ? webp : jpeg;
}
async function resizePhotoFile(file, onProgress) {
  const originalDataUrl = await readFileDataUrl(file, progress => onProgress?.(progress * .42));
  onProgress?.(.48);
  const image = await loadImageElement(originalDataUrl);
  onProgress?.(.66);
  const maxWidth = 1280;
  const maxHeight = 1280;
  const scale = Math.min(1, maxWidth / image.naturalWidth, maxHeight / image.naturalHeight);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  onProgress?.(.88);
  const dataUrl = photoCanvasDataUrl(canvas, .76);
  onProgress?.(1);
  return {
    dataUrl,
    width,
    height,
  };
}
async function resizeLogoFile(file) {
  const originalDataUrl = await readFileDataUrl(file);
  const image = await loadImageElement(originalDataUrl);
  const maxSize = 360;
  const scale = Math.min(1, maxSize / image.naturalWidth, maxSize / image.naturalHeight);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL('image/png');
}
function photoUploadHtml() {
  const upload = state.photoUpload;
  if (!upload) return '';
  const percent = clamp(Math.round(Number(upload.percent) || 0), 0, 100);
  return `<div class="photo-upload-progress" data-photo-upload role="status" aria-live="polite">
    <div><strong>${escapeHtml(upload.label || 'Uploading photos')}</strong><span data-photo-upload-percent>${percent}%</span></div>
    <div class="photo-upload-bar"><i data-photo-upload-fill style="width:${percent}%"></i></div>
  </div>`;
}
function updatePhotoUpload(patch) {
  state.photoUpload = { ...(state.photoUpload || {}), ...patch };
  const box = document.querySelector('[data-photo-upload]');
  if (!box) {
    if (parseHash().name === 'photos') renderPhotos();
    return;
  }
  const percent = clamp(Math.round(Number(state.photoUpload.percent) || 0), 0, 100);
  box.querySelector('strong').textContent = state.photoUpload.label || 'Uploading photos';
  box.querySelector('[data-photo-upload-percent]').textContent = `${percent}%`;
  box.querySelector('[data-photo-upload-fill]').style.width = `${percent}%`;
}
async function handlePhotoFiles(files) {
  const selected = [...(files || [])].filter(file => file.type.startsWith('image/'));
  if (!selected.length || state.photoUpload) return;
  const added = [];
  state.photoUpload = { percent: 0, label: `Preparing photo 1 of ${selected.length}` };
  renderPhotos();
  for (const [index, file] of selected.entries()) {
    try {
      const updateProgress = progress => updatePhotoUpload({
        percent: ((index + progress) / selected.length) * 90,
        label: `Uploading photo ${index + 1} of ${selected.length}`,
      });
      const resized = await resizePhotoFile(file, updateProgress);
      added.push({
        id: makeId(),
        name: file.name.replace(/\.[^.]+$/, '') || `Photo ${state.photos.length + added.length + 1}`,
        ...resized,
        crop: null,
        updatedAt: Date.now(),
      });
    } catch {}
  }
  if (!added.length) {
    state.photoUpload = null;
    renderPhotos();
    showToast('Could not read photo');
    return;
  }
  try {
    updatePhotoUpload({ percent: 93, label: 'Saving photos on this device' });
    savePhotosLocal([...added, ...state.photos]);
    state.photoIndex = 0;
    localStorage.setItem('bible-photo-index', '0');
    updatePhotoUpload({ percent: 96, label: 'Syncing photos to screen devices' });
    await publishPhotos(added);
    updatePhotoUpload({ percent: 100, label: 'Photos ready' });
    setTimeout(() => {
      state.photoUpload = null;
      if (parseHash().name === 'photos') renderPhotos();
    }, 450);
    renderPhotos();
    showToast(`${added.length} photo${added.length === 1 ? '' : 's'} added`);
  } catch {
    state.photoUpload = null;
    renderPhotos();
    showToast('Storage is full. Delete some photos first.');
  }
}
function clampPhotoIndex() {
  if (!state.photos.length) {
    state.photoIndex = 0;
    return 0;
  }
  state.photoIndex = clamp(Number(state.photoIndex) || 0, 0, state.photos.length - 1);
  return state.photoIndex;
}
function currentPhoto() {
  return state.photos[clampPhotoIndex()] || null;
}
function photoPreviewPanelHtml() {
  const photo = currentPhoto();
  const count = state.photos.length;
  const image = photo ? `<img src="${escapeAttr(photoSrc(photo))}" alt="${escapeAttr(photo.name || 'Photo')}">` : '<div class="photo-preview-empty">No photo selected.</div>';
  return `
    <aside class="preview-panel photo-preview-panel preview-theme-${escapeAttr(normalizeChurchSettings().theme)}" data-preview-panel>
      <div class="panel-heading"><span>Photo preview</span><small>${count ? `${clampPhotoIndex() + 1}/${count}` : '0'}</small></div>
      <div class="photo-preview-box">${image}</div>
      <div class="preview-actions">
        <button class="icon-text-button" type="button" data-action="photo-prev" ${count ? '' : 'disabled'}>‹ Prev</button>
        <button class="icon-text-button" type="button" data-action="photo-next" ${count ? '' : 'disabled'}>Next ›</button>
      </div>
      <label class="photo-auto-toggle"><input type="checkbox" data-photo-auto ${state.photoAutoSlides ? 'checked' : ''}> Auto slides</label>
      <div class="preview-actions main-actions">
        <button class="button compact-primary" type="button" data-action="photo-show-current" ${count ? '' : 'disabled'}>Show</button>
        <button class="button secondary-light" type="button" data-action="photos-show-slides" ${count ? '' : 'disabled'}>Slides</button>
      </div>
    </aside>`;
}
function photoCardHtml(photo, index) {
  return `
    <article class="photo-card ${index === clampPhotoIndex() ? 'active' : ''}">
      <button class="photo-thumb-button" type="button" data-photo-select="${index}" aria-label="Select ${escapeAttr(photo.name || 'photo')}">
        <img src="${escapeAttr(photoSrc(photo))}" alt="${escapeAttr(photo.name || 'Photo')}" loading="lazy">
      </button>
      <div class="photo-card-body">
        <strong>${escapeHtml(photo.name || 'Photo')}</strong>
        <div class="photo-actions">
          <button type="button" data-photo-show="${escapeAttr(photo.id)}">Show</button>
          <button type="button" data-photo-edit="${escapeAttr(photo.id)}">Edit</button>
          <button type="button" data-photo-delete="${escapeAttr(photo.id)}">Delete</button>
        </div>
      </div>
    </article>`;
}
function photoCropValue(photo) {
  return {
    zoom: Number(photo?.crop?.zoom) || 1,
    x: Number(photo?.crop?.x ?? 50),
    y: Number(photo?.crop?.y ?? 50),
    aspect: photo?.crop?.aspect || '16:9',
  };
}
function photoAspectValue(aspect, imageWidth, imageHeight) {
  if (aspect === '9:16') return 9 / 16;
  if (aspect === '4:3') return 4 / 3;
  if (aspect === '1:1') return 1;
  if (aspect === 'original') return imageWidth / imageHeight;
  return 16 / 9;
}
function photoCropRect(imageWidth, imageHeight, crop) {
  const target = photoAspectValue(crop.aspect, imageWidth, imageHeight);
  let baseWidth = imageWidth;
  let baseHeight = baseWidth / target;
  if (baseHeight > imageHeight) {
    baseHeight = imageHeight;
    baseWidth = baseHeight * target;
  }
  const zoom = clamp(Number(crop.zoom) || 1, 1, 3);
  const width = Math.min(imageWidth, baseWidth / zoom);
  const height = Math.min(imageHeight, baseHeight / zoom);
  const maxX = Math.max(0, imageWidth - width);
  const maxY = Math.max(0, imageHeight - height);
  return {
    sx: maxX * clamp(Number(crop.x ?? 50), 0, 100) / 100,
    sy: maxY * clamp(Number(crop.y ?? 50), 0, 100) / 100,
    sw: width,
    sh: height,
  };
}
function drawPhotoCropPreview() {
  const canvas = document.querySelector('[data-photo-crop-canvas]');
  const image = state.photoEditorImage;
  if (!canvas || !image || !state.photoModal) return;
  const crop = photoCropValue(state.photoModal);
  const rect = photoCropRect(image.naturalWidth, image.naturalHeight, crop);
  const targetAspect = photoAspectValue(crop.aspect, image.naturalWidth, image.naturalHeight);
  canvas.width = 760;
  canvas.height = Math.max(220, Math.round(canvas.width / targetAspect));
  const context = canvas.getContext('2d');
  context.fillStyle = '#111';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, canvas.width, canvas.height);
}
function photoModalHtml() {
  if (!state.photoModal) return '';
  const crop = photoCropValue(state.photoModal);
  return `
    <div class="modal-backdrop" data-photo-modal-backdrop>
      <form class="shortcut-modal photo-modal" data-photo-form aria-label="Edit photo">
        <div class="modal-head"><h2>Edit photo</h2><button type="button" data-action="photo-close" aria-label="Close">×</button></div>
        <label class="field-label">Photo name <span class="optional-label">operator only — hidden on screen 2</span>
          <input name="photoName" maxlength="90" value="${escapeAttr(state.photoModal.name || '')}" placeholder="Photo name" autocomplete="off">
        </label>
        <canvas data-photo-crop-canvas class="photo-crop-canvas" aria-label="Crop preview"></canvas>
        <div class="picker-select-row photo-crop-row">
          <label class="field-label">Shape
            <select name="aspect" data-photo-crop="aspect">${optionsHtml(['16:9', '9:16', '4:3', '1:1', 'original'], crop.aspect)}</select>
          </label>
          <label class="field-label">Zoom
            <input type="range" name="zoom" data-photo-crop="zoom" min="1" max="3" step="0.05" value="${crop.zoom}">
          </label>
        </div>
        <div class="picker-select-row photo-crop-row">
          <label class="field-label">Horizontal position
            <input type="range" name="x" data-photo-crop="x" min="0" max="100" step="1" value="${crop.x}">
          </label>
          <label class="field-label">Vertical position
            <input type="range" name="y" data-photo-crop="y" min="0" max="100" step="1" value="${crop.y}">
          </label>
        </div>
        <div class="modal-actions photo-modal-actions">
          <button class="button secondary-light" type="button" data-action="photo-revert" ${state.photoModal.originalDataUrl ? '' : 'disabled'}>Revert to Original</button>
          <span class="photo-modal-action-gap"></span>
          <button class="button secondary-light" type="button" data-action="photo-close">Cancel</button>
          <button class="button compact-primary" type="submit">Save photo</button>
        </div>
      </form>
    </div>`;
}
function openPhotoEditor(photo) {
  state.photoModal = { ...photo, crop: { ...photoCropValue(photo) } };
  state.photoEditorImage = null;
  renderPhotos();
  loadImageElement(photoSrc(photo)).then(image => {
    state.photoEditorImage = image;
    drawPhotoCropPreview();
  }).catch(() => showToast('Could not open photo'));
}
async function handlePhotoCropSubmit(form) {
  if (!state.photoModal) return;
  const photo = state.photos.find(item => item.id === state.photoModal.id);
  if (!photo || !state.photoEditorImage) {
    showToast('Photo is not ready yet');
    return;
  }
  const crop = photoCropValue(state.photoModal);
  const originalCrop = photoCropValue(photo);
  const cropUnchanged = JSON.stringify(originalCrop) === JSON.stringify(crop);
  const nextName = String(form.querySelector('input[name="photoName"]')?.value || '').trim();
  if (nextName) photo.name = nextName.slice(0, 90);
  if (cropUnchanged) {
    photo.updatedAt = Date.now();
    try {
      savePhotosLocal(state.photos);
      publishPhotos([photo]);
      state.photoModal = null;
      state.photoEditorImage = null;
      renderPhotos();
      showToast('Photo saved');
    } catch {
      showToast('Could not save photo name');
    }
    return;
  }
  const image = state.photoEditorImage;
  if (!photo.originalDataUrl && photo.dataUrl) {
    photo.originalDataUrl = photo.dataUrl;
    photo.originalWidth = Number(photo.width) || image.naturalWidth;
    photo.originalHeight = Number(photo.height) || image.naturalHeight;
  }
  const rect = photoCropRect(image.naturalWidth, image.naturalHeight, crop);
  const outputWidth = Math.min(1400, Math.max(900, Math.round(rect.sw)));
  const outputHeight = Math.max(1, Math.round(outputWidth * rect.sh / rect.sw));
  const canvas = document.createElement('canvas');
  canvas.width = outputWidth;
  canvas.height = outputHeight;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, outputWidth, outputHeight);
  context.drawImage(image, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, outputWidth, outputHeight);
  photo.dataUrl = photoCanvasDataUrl(canvas, .78);
  photo.width = outputWidth;
  photo.height = outputHeight;
  photo.crop = crop;
  photo.updatedAt = Date.now();
  try {
    savePhotosLocal(state.photos);
    publishPhotos([photo]);
    state.photoModal = null;
    state.photoEditorImage = null;
    renderPhotos();
    showToast('Photo saved');
  } catch {
    showToast('Storage is full. Crop did not save.');
  }
}
function projectPhotoWhenReady(photo) {
  if (!photo) {
    showToast('Add a photo first');
    return false;
  }
  if (photoSrc(photo)) {
    sendPhotosToDisplay([photo], 0, false);
    return true;
  }
  state.pendingPhotoProjectionId = photo.id;
  requestMissingPhotoData([photo]);
  showToast('Photo is syncing. It will open automatically.');
  return false;
}
function sendPhotosToDisplay(photos, startIndex = 0, autoSlides = false) {
  const clean = (photos || []).filter(photo => photoSrc(photo)).map(photo => ({
    id: photo.id || makeId(),
    url: photo.url || '',
    width: photo.width || 0,
    height: photo.height || 0,
  }));
  if (!clean.length) {
    showToast('Add a photo first');
    return;
  }
  publishDisplay({
    type: 'photos',
    items: [],
    photos: clean,
    photoIndex: clamp(Number(startIndex) || 0, 0, clean.length - 1),
    autoSlides: Boolean(autoSlides),
    slideDuration: 7000,
  });
  showToast(autoSlides ? 'Photo slideshow sent to second screen' : 'Photo sent to second screen');
}
function showCurrentPhotoToDisplay() {
  const photo = currentPhoto();
  if (!photo) {
    showToast('Add a photo first');
    return;
  }
  if (state.photoAutoSlides && state.photos.length > 1) sendPhotosToDisplay(state.photos, clampPhotoIndex(), true);
  else sendPhotosToDisplay([photo], 0, false);
}
function stepPhoto(delta) {
  if (!state.photos.length) return;
  state.photoIndex = (clampPhotoIndex() + delta + state.photos.length) % state.photos.length;
  localStorage.setItem('bible-photo-index', String(state.photoIndex));
  renderPhotos();
  if (readDisplayState().type === 'photos') showCurrentPhotoToDisplay();
}
function renderPhotos() {
  document.title = 'Photos | verseVIEW';
  clampPhotoIndex();
  const cards = state.photos.map(photoCardHtml).join('');
  const uploadHtml = photoUploadHtml();
  app.innerHTML = pageShell(`
    <div class="crumb-row"><nav class="crumbs"><a href="#/">Home</a><span>›</span><span>Photos</span></nav></div>
    <div class="photos-layout">
      <section class="photos-panel themed-panel">
        <div class="section-head slim">
          <div class="section-title"><h2>Photos</h2><p>Add photos, crop them, control slides, and show them on screen 2.</p></div>
          <div class="section-actions">
            <button class="pill-control small-pill" type="button" data-action="photos-show-slides" ${state.photos.length ? '' : 'disabled'}>Show slides</button>
            <button class="button compact-primary" type="button" data-action="photo-add">+ Add photos</button>
          </div>
        </div>
        <input type="file" data-photo-input accept="image/*" multiple hidden>
        ${uploadHtml}
        <div class="photos-grid">${cards || '<div class="empty-state small-empty">No photos yet. Add church photos or announcement slides.</div>'}</div>
      </section>
      <div class="photos-sidebar">${photoPreviewPanelHtml()}</div>
    </div>
    ${photoModalHtml()}`);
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
function updateChurchSettings(patch, { render = true, publish = true } = {}) {
  try {
    saveChurchSettingsLocal({ ...normalizeChurchSettings(), ...patch });
    if (publish) publishChurchSettings();
    if (render) renderSettings();
    if (parseHash().name === 'display') renderDisplayPayload(readDisplayState());
    return true;
  } catch {
    showToast('Could not save branding. Image may be too large.');
    return false;
  }
}
let churchPublishTimer = null;
function queueChurchPublish() {
  clearTimeout(churchPublishTimer);
  churchPublishTimer = setTimeout(publishChurchSettings, 800);
}
function accentColors() {
  return [
    { id: 'electric', name: 'Electric blue', color: '#0077ff' },
    { id: 'blue', name: 'Sky blue', color: '#0a84ff' },
    { id: 'teal', name: 'Teal', color: '#30b0c7' },
    { id: 'pink', name: 'Pink', color: '#ff2d92' },
    { id: 'orange', name: 'Orange', color: '#ff9f0a' },
    { id: 'green', name: 'Green', color: '#30d158' },
  ];
}
function appThemeOptions() {
  return [
    { id: 'navy', name: 'Electric Navy', description: 'Dark electric blue app', colors: ['#030816', '#004bb3', '#eaf4ff'] },
    { id: 'dark', name: 'Dark Mode', description: 'Black, white, and gray', colors: ['#000000', '#e5e7eb', '#4b5563'] },
  ];
}
function projectionThemes() {
  return [
    { id: 'classic', name: 'Classic', description: 'White and black', colors: ['#ffffff', '#111111', '#e5e5e5'] },
    { id: 'xbox', name: 'Xbox Green', description: 'Deep green glow', colors: ['#06170c', '#52e36e', '#f4fff6'] },
    { id: 'midnight', name: 'Midnight', description: 'Dark navy', colors: ['#070b12', '#38bdf8', '#f8fafc'] },
    { id: 'royal', name: 'Royal Blue', description: 'Blue auditorium', colors: ['#071536', '#4da3ff', '#ffffff'] },
    { id: 'violet', name: 'Worship Violet', description: 'Purple stage', colors: ['#16071f', '#d98bff', '#fff7ff'] },
  ];
}
function projectionThemeClass() {
  return `projection-theme-${normalizeChurchSettings().theme}`;
}
function fitProjectionSongLayout() {
  const screen = document.querySelector('.projection-song-screen');
  if (!screen) return;
  const computed = getComputedStyle(screen);
  if (!screen.dataset.baseSongTop) screen.dataset.baseSongTop = String(parseFloat(computed.paddingTop) || 0);
  const base = Number(screen.dataset.baseSongTop) || 0;
  const brand = screen.querySelector('.projection-brand');
  const needed = brand ? Math.ceil(brand.getBoundingClientRect().bottom + 24) : 0;
  if (needed > base) screen.style.setProperty('--song-top-space', `${needed}px`);
  else screen.style.removeProperty('--song-top-space');
}
function projectionBrandingHtml(waiting = false) {
  const church = normalizeChurchSettings();
  if (!church.logo && !church.churchName) {
    return waiting ? '<div class="waiting-mark">✝</div><h1>verseVIEW</h1>' : '';
  }
  const logo = church.logo ? `<img src="${escapeAttr(church.logo)}" alt="">` : '<span>✝</span>';
  return `<div class="projection-brand ${waiting ? 'waiting-brand' : ''}">${logo}<strong>${escapeHtml(church.churchName || 'verseVIEW')}</strong></div>`;
}
async function renderSettings() {
  document.title = 'Settings | verseVIEW';
  const appBytes = localStorageBytes();
  let usage = 0;
  let quota = 0;
  try {
    const estimate = await navigator.storage?.estimate?.() || {};
    usage = Number(estimate.usage) || 0;
    quota = Number(estimate.quota) || 0;
  } catch {}
  usage = Math.max(usage, appBytes);
  const firebaseStatus = firebaseBackend.disabled ? 'Local/MQTT fallback' : firebaseBackend.ready ? 'Firebase connected' : 'Connecting';
  const percent = quota ? Math.min(100, Math.round((usage / quota) * 100)) : 0;
  app.innerHTML = pageShell(`
    <div class="crumb-row"><nav class="crumbs"><a href="#/">Home</a><span>›</span><span>Settings</span></nav></div>
    <section class="settings-panel themed-panel">
      <div class="section-head slim">
        <div class="section-title"><h2>Settings</h2><p>Storage and app information for this device.</p></div>
      </div>
      <div class="church-settings-grid">
        <section class="church-brand-card">
          <div class="settings-subhead"><h3>Church branding</h3><p>Name and logo shown on screen 2.</p></div>
          <label class="field-label">Church name
            <input data-church-name value="${escapeAttr(normalizeChurchSettings().churchName)}" placeholder="Your church name" autocomplete="off" maxlength="90">
          </label>
          <input type="file" data-church-logo-input accept="image/*" hidden>
          <div class="logo-control-row">
            <div class="church-logo-preview">${normalizeChurchSettings().logo ? `<img src="${escapeAttr(normalizeChurchSettings().logo)}" alt="Church logo">` : '<span>✝</span>'}</div>
            <button class="button compact-primary" type="button" data-action="logo-upload">${normalizeChurchSettings().logo ? 'Change logo' : 'Upload logo'}</button>
            ${normalizeChurchSettings().logo ? '<button class="button secondary-light" type="button" data-action="logo-remove">Remove</button>' : ''}
          </div>
        </section>
        <section class="theme-picker-card app-theme-card">
          <div class="settings-subhead"><h3>App theme</h3><p>Choose the operator app design.</p></div>
          <div class="theme-choice-grid app-theme-choice-grid" aria-label="App themes">${appThemeOptions().map(theme => `
            <button type="button" class="theme-choice app-theme-choice ${normalizeChurchSettings().appTheme === theme.id ? 'active' : ''}" data-app-theme-choice="${theme.id}">
              <span class="theme-swatch" style="background:linear-gradient(135deg,${theme.colors[0]} 0 48%,${theme.colors[1]} 48% 68%,${theme.colors[2]} 68%)"></span>
              <strong>${theme.name}</strong><small>${theme.description}</small>
            </button>`).join('')}</div>
        </section>
        <section class="theme-picker-card screen-theme-card">
          <div class="settings-subhead"><h3>Screen 2 theme</h3><p>Colors only the projection screen.</p></div>
          <div class="theme-choice-grid">${projectionThemes().map(theme => `
            <button type="button" class="theme-choice ${normalizeChurchSettings().theme === theme.id ? 'active' : ''}" data-projection-theme="${theme.id}">
              <span class="theme-swatch" style="background:linear-gradient(135deg,${theme.colors[0]} 0 48%,${theme.colors[1]} 48% 68%,${theme.colors[2]} 68%)"></span>
              <strong>${theme.name}</strong><small>${theme.description}</small>
            </button>`).join('')}</div>
        </section>
      </div>
      <div class="storage-grid">
        <article class="storage-card wide-storage-card">
          <span>Browser storage used</span>
          <strong>${formatBytes(usage)}</strong>
          <div class="storage-meter"><i style="width:${percent}%"></i></div>
          <p>${percent}% used${quota ? ` of ${formatBytes(quota)}` : ''}</p>
        </article>
        <article class="storage-card">
          <span>verseVIEW app data</span><strong>${formatBytes(appBytes)}</strong><p>Shortcuts, notes, songs, recents, and settings saved here.</p>
        </article>
        <article class="storage-card cloud-status-card">
          <span>Cloud backend</span><strong>${firebaseStatus}</strong><p>Firebase is used when the project permits it; MQTT/local sync remains available.</p>
        </article>
      </div>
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
function homeLibraryQuickNavHtml() {
  const items = [
    ['shortcuts', 'Shortcuts'],
    ['notes', 'Prayer note'],
    ['recent', 'Recent'],
  ];
  return `<nav class="home-quick-nav" aria-label="Home library sections">
    ${items.map(([id, label]) => `<button type="button" class="${state.homeLibrary === id ? 'active' : ''}" data-home-library="${id}"><i>‹</i><span>${label}</span><i>›</i></button>`).join('')}
  </nav>`;
}
function homeLibraryBrowserHtml() {
  return `<section class="home-library-browser" aria-label="Operator libraries">
    <div class="home-library-track" data-home-library-track>
      <div class="home-library-slide" data-library-pane="shortcuts">${shortcutsSectionHtml()}</div>
      <div class="home-library-slide" data-library-pane="notes">${notesSectionHtml()}</div>
      <div class="home-library-slide" data-library-pane="recent">${recentsSectionHtml()}</div>
    </div>
  </section>`;
}
function scrollHomeLibrary(key, instant = false) {
  const target = ['shortcuts', 'notes', 'recent'].includes(key) ? key : 'shortcuts';
  state.homeLibrary = target;
  document.querySelectorAll('[data-home-library]').forEach(button => {
    button.classList.toggle('active', button.dataset.homeLibrary === target);
  });
  const track = document.querySelector('[data-home-library-track]');
  const pane = document.querySelector(`[data-library-pane="${target}"]`);
  if (!track || !pane) return;
  track.style.height = `${pane.offsetHeight}px`;
  const left = pane.offsetLeft;
  track.vvTarget = target;
  track.vvProgrammaticUntil = Date.now() + (instant ? 180 : 950);
  if (instant) {
    const previous = track.style.scrollBehavior;
    track.style.scrollBehavior = 'auto';
    track.scrollTo({ left, behavior: 'auto' });
    track.style.scrollBehavior = previous;
  } else {
    track.scrollTo({ left, behavior: 'smooth' });
    track.closest('.home-library-browser')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
function renderHome() {
  document.title = 'verseVIEW 10.0.0 | English Telugu';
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
        ${homeLibraryQuickNavHtml()}
        ${homeLibraryBrowserHtml()}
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
    ${shortcutModalHtml()}
    ${noteModalHtml()}`);
  preloadShortcutBooks();
  const track = document.querySelector('[data-home-library-track]');
  if (track && !track.dataset.vvScrollBound) {
    track.dataset.vvScrollBound = 'true';
    track.addEventListener('scroll', () => {
      clearTimeout(track.vvScrollTimer);
      track.vvScrollTimer = setTimeout(() => {
        const width = Math.max(1, track.clientWidth);
        const keys = ['shortcuts', 'notes', 'recent'];
        if (track.vvProgrammaticUntil && Date.now() < track.vvProgrammaticUntil && track.vvTarget) {
          state.homeLibrary = track.vvTarget;
        } else {
          const index = clamp(Math.round(track.scrollLeft / width), 0, keys.length - 1);
          state.homeLibrary = keys[index];
        }
        document.querySelectorAll('[data-home-library]').forEach(button => {
          button.classList.toggle('active', button.dataset.homeLibrary === state.homeLibrary);
        });
      }, 120);
    }, { passive: true });
  }
  requestAnimationFrame(() => scrollHomeLibrary(state.homeLibrary, true));
}
async function renderBook(bookId) {
  const meta = bookMeta(bookId);
  if (!meta) throw new Error('Book not found');
  document.title = `${meta.english} | verseVIEW`;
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
    return `<button type="button" class="number-tile verse-number-link" data-book-scroll-verse="${verse}" aria-label="Scroll to verse ${verse}">${verse}</button>`;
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
          <p class="book-picker-help">Tap a verse number to scroll to it here. Press <strong>Show</strong> beside a verse to display only that verse on screen 2. Use <strong>Show all</strong> to read the full chapter.</p>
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
  document.title = `${meta.english} ${chapter} | verseVIEW`;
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
  document.title = `${displayReference} | verseVIEW`;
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
  document.title = `Search: ${query} | verseVIEW`;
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
    else if (name === 'photos') renderPhotos();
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
  let savedShortcutId = modal.id || '';
  if (modal.id) {
    const existing = state.shortcuts.find(shortcut => shortcut.id === modal.id);
    if (existing) {
      existing.label = label || defaultLabel;
      existing.refs = normalized;
    }
  } else {
    savedShortcutId = makeId();
    state.shortcuts.unshift({ id: savedShortcutId, label: label || defaultLabel, refs: normalized });
  }
  if (savedShortcutId) state.expandedShortcuts.add(savedShortcutId);
  saveShortcutsLocal(state.shortcuts);
  publishShortcuts();
  state.shortcutModal = null;
  renderHome();
  showToast('Shortcut saved');
}

function songCaretIsAtEmptyLine(text, position) {
  const value = String(text || '');
  const pos = clamp(Number(position) || 0, 0, value.length);
  const lineStart = value.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
  const nextBreak = value.indexOf('\n', pos);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;
  return !value.slice(lineStart, lineEnd).trim();
}
function updateSongSplitHelper() {
  const helper = document.querySelector('[data-song-split-helper]');
  if (!helper) return;
  const caret = state.songCaret;
  const textareas = [...document.querySelectorAll('[data-song-form] textarea[name="partLyrics"]')];
  const textarea = Number.isInteger(Number(caret?.index)) ? textareas[Number(caret.index)] : null;
  const show = Boolean(state.songModal && caret && textarea);
  helper.hidden = !show;
  if (!show) return;
  const editor = textarea.closest('[data-song-part]');
  if (editor && editor.nextElementSibling !== helper) editor.insertAdjacentElement('afterend', helper);
  const emptyLine = songCaretIsAtEmptyLine(textarea.value, caret.start);
  helper.classList.toggle('at-empty-line', emptyLine);
  const label = helper.querySelector('strong');
  if (label) label.textContent = emptyLine ? 'Empty line found — add a separate part here?' : 'Make a separate part here?';
}
function captureSongCaret(target = document.activeElement) {
  if (!target || !target.matches?.('[data-song-form] textarea[name="partLyrics"]')) return;
  const textareas = [...document.querySelectorAll('[data-song-form] textarea[name="partLyrics"]')];
  const index = textareas.indexOf(target);
  if (index >= 0) {
    state.songCaret = { index, start: target.selectionStart || 0, end: target.selectionEnd || 0 };
    updateSongSplitHelper();
  }
}
function scrollToSongSearchMatch() {
  const matching = filteredSongs();
  const numericQuery = normalizeSpaces(state.songSearch || '').replace(/^#/, '');
  const digitNumber = completeDigitSongNumber();
  const exactNumber = digitNumber != null
    ? matching.find(song => songNumberValue(song.number) === digitNumber)
    : /^\d+$/.test(numericQuery) ? matching.find(song => String(songNumberValue(song.number)) === String(Number(numericQuery))) : null;
  const first = exactNumber || matching[0];
  if (!first) {
    showToast('No matching song found');
    return;
  }
  state.expandedSongs.add(first.id);
  renderSongs();
  setTimeout(() => {
    const card = document.querySelector(`[data-song-card="${CSS.escape(first.id)}"]`);
    if (!card) return;
    card.scrollIntoView({ block: 'center' });
    card.classList.add('song-search-highlight');
    setTimeout(() => card.classList.remove('song-search-highlight'), 1800);
  }, 80);
}

function bindEvents() {
  document.addEventListener('click', event => {
    captureSongCaret(event.target);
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
    if (event.target.matches('[data-song-import-backdrop]')) {
      state.songImportOpen = false;
      renderSongs();
      return;
    }

    const bookScrollVerse = event.target.closest('[data-book-scroll-verse]');
    if (bookScrollVerse) {
      const { name, parts } = parseHash();
      const bookId = name === 'book' ? Number(parts[1]) : null;
      const chapter = bookId ? Number(state.bookBrowse[bookId]) || 1 : 1;
      const row = document.getElementById(`verse-${bookId}-${chapter}-${bookScrollVerse.dataset.bookScrollVerse}`);
      if (row) {
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        row.classList.add('verse-scroll-highlight');
        setTimeout(() => row.classList.remove('verse-scroll-highlight'), 1800);
      }
      return;
    }

    const bookBrowseChapter = event.target.closest('[data-book-browse-chapter]');
    if (bookBrowseChapter) {
      const { name, parts } = parseHash();
      const bookId = name === 'book' ? Number(parts[1]) : null;
      if (bookId) {
        state.bookBrowse[bookId] = Number(bookBrowseChapter.dataset.bookBrowseChapter);
        saveStored('bible-book-browse', state.bookBrowse);
        Promise.resolve(renderBook(bookId)).then(() => {
          if (window.innerWidth <= 920) setTimeout(() => document.querySelector('.book-verse-picker')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
        });
      }
      return;
    }

    const pickerChapter = event.target.closest('[data-picker-chapter]');
    if (pickerChapter) {
      state.picker = { ...normalizePicker(), chapter: Number(pickerChapter.dataset.pickerChapter), verse: 1 };
      savePicker();
      renderHome();
      setTimeout(() => document.querySelector('.passage-panel .verse-numbers')?.scrollIntoView({ block: 'center' }), 70);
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

    const homeLibraryButton = event.target.closest('[data-home-library]');
    if (homeLibraryButton) {
      scrollHomeLibrary(homeLibraryButton.dataset.homeLibrary);
      return;
    }
    const shortcutToggle = event.target.closest('[data-shortcut-toggle]');
    if (shortcutToggle) {
      const id = shortcutToggle.dataset.shortcutToggle;
      if (state.expandedShortcuts.has(id)) state.expandedShortcuts.delete(id);
      else state.expandedShortcuts.add(id);
      renderHome();
      return;
    }
    const noteToggle = event.target.closest('[data-note-toggle]');
    if (noteToggle) {
      const id = noteToggle.dataset.noteToggle;
      if (state.expandedNotes.has(id)) state.expandedNotes.delete(id);
      else state.expandedNotes.add(id);
      renderHome();
      return;
    }
    const shortcutRead = event.target.closest('[data-shortcut-read]');
    if (shortcutRead) {
      const ref = parseRefKey(shortcutRead.dataset.shortcutRead);
      if (ref) location.hash = verseHref(ref.book, ref.chapter, ref.verse).slice(1);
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
    const songLetter = event.target.closest('[data-song-letter]');
    if (songLetter) {
      state.songLetter = songLetter.dataset.songLetter;
      renderSongs();
      return;
    }
    const songCategoryButton = event.target.closest('[data-song-category]');
    if (songCategoryButton) {
      state.songCategory = songCategoryButton.dataset.songCategory;
      renderSongs();
      return;
    }

    const songToggle = event.target.closest('[data-song-toggle]');
    if (songToggle) {
      const id = songToggle.dataset.songToggle;
      if (state.expandedSongs.has(id)) state.expandedSongs.delete(id);
      else state.expandedSongs.add(id);
      renderSongs();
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
    const songFavorite = event.target.closest('[data-song-favorite]');
    if (songFavorite) {
      const song = state.songs.find(item => item.id === songFavorite.dataset.songFavorite);
      if (song) {
        song.favorite = !song.favorite;
        song.updatedAt = Date.now();
        saveSongsLocal(state.songs);
        publishSongs();
        renderSongs();
        showToast(song.favorite ? 'Song marked favorite' : 'Favorite removed');
      }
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

    const photoSelect = event.target.closest('[data-photo-select]');
    if (photoSelect) {
      state.photoIndex = Number(photoSelect.dataset.photoSelect) || 0;
      localStorage.setItem('bible-photo-index', String(state.photoIndex));
      const photo = state.photos[state.photoIndex];
      renderPhotos();
      if (photo) projectPhotoWhenReady(photo);
      return;
    }
    const photoShow = event.target.closest('[data-photo-show]');
    if (photoShow) {
      const photo = state.photos.find(item => item.id === photoShow.dataset.photoShow);
      const index = state.photos.indexOf(photo);
      if (photo) projectPhotoWhenReady(photo);
      if (index >= 0) {
        state.photoIndex = index;
        localStorage.setItem('bible-photo-index', String(index));
        setTimeout(renderPhotos, 0);
      }
      return;
    }
    const photoEdit = event.target.closest('[data-photo-edit]');
    if (photoEdit) {
      const photo = state.photos.find(item => item.id === photoEdit.dataset.photoEdit);
      if (photo) openPhotoEditor(photo);
      return;
    }
    const photoDelete = event.target.closest('[data-photo-delete]');
    if (photoDelete) {
      const photo = state.photos.find(item => item.id === photoDelete.dataset.photoDelete);
      if (photo && confirm(`Delete photo “${photo.name || 'Photo'}”?`)) {
        savePhotosLocal(state.photos.filter(item => item.id !== photo.id));
        publishPhotos();
        clampPhotoIndex();
        renderPhotos();
        showToast('Photo deleted');
      }
      return;
    }

    const accentChoice = event.target.closest('[data-accent-choice]');
    if (accentChoice) {
      updateChurchSettings({ accent: accentChoice.dataset.accentChoice });
      showToast('App color updated');
      return;
    }
    const appThemeChoice = event.target.closest('[data-app-theme-choice]');
    if (appThemeChoice) {
      updateChurchSettings({ appTheme: appThemeChoice.dataset.appThemeChoice });
      showToast('App theme updated');
      return;
    }
    const projectionTheme = event.target.closest('[data-projection-theme]');
    if (projectionTheme) {
      updateChurchSettings({ theme: projectionTheme.dataset.projectionTheme });
      showToast('Screen 2 theme updated');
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
    } else if (type === 'app-dark-toggle') {
      const current = normalizeChurchSettings();
      const appTheme = current.appTheme === 'dark' ? 'navy' : 'dark';
      saveChurchSettingsLocal({ ...current, appTheme });
      publishChurchSettings();
      route();
      showToast(appTheme === 'dark' ? 'Dark mode on' : 'Dark mode off');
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
    } else if (type === 'goto-photos') {
      state.menuOpen = false;
      if (parseHash().name === 'photos') renderPhotos();
      else location.hash = '#/photos';
    } else if (type === 'goto-settings') {
      state.menuOpen = false;
      if (parseHash().name === 'settings') renderSettings();
      else location.hash = '#/settings';
    }
    else if (type === 'copy-display-link') {
      navigator.clipboard?.writeText(displayLink()).then(() => showToast('Display link copied'));
    } else if (type === 'display-prev') stepDisplayVerse(-1);
    else if (type === 'display-next') stepDisplayVerse(1);
    else if (type === 'display-song-prev') stepDisplaySong(-1);
    else if (type === 'display-song-next') stepDisplaySong(1);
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
    else if (type === 'song-import') {
      state.songImportOpen = true;
      renderSongs();
    }
    else if (type === 'song-import-close') {
      state.songImportOpen = false;
      renderSongs();
    }
    else if (type === 'song-import-upload') document.querySelector('[data-song-import-input]')?.click();
    else if (type === 'song-import-copy') {
      navigator.clipboard?.writeText(songImportFormatText()).then(() => showToast('Song JSON format copied')).catch(() => showToast('Could not copy format'));
    }
    else if (type === 'song-favorites-open') {
      state.songFavoritesOnly = true;
      state.songSearch = '';
      state.songDigitSearch = [];
      renderSongs();
    }
    else if (type === 'song-favorites-back') {
      state.songFavoritesOnly = false;
      state.songSearch = '';
      state.songDigitSearch = [];
      renderSongs();
    }
    else if (type === 'song-search-go') scrollToSongSearchMatch();
    else if (type === 'song-search-clear') {
      state.songSearch = '';
      state.songDigitSearch = [];
      renderSongs();
      showToast('Song search cleared');
    }
    else if (type === 'photo-add') document.querySelector('[data-photo-input]')?.click();
    else if (type === 'logo-upload') document.querySelector('[data-church-logo-input]')?.click();
    else if (type === 'logo-remove') updateChurchSettings({ logo: '' });
    else if (type === 'photo-prev') stepPhoto(-1);
    else if (type === 'photo-next') stepPhoto(1);
    else if (type === 'photo-show-current') showCurrentPhotoToDisplay();
    else if (type === 'photos-show-slides') sendPhotosToDisplay(state.photos, clampPhotoIndex(), true);
    else if (type === 'photo-revert') {
      const photo = state.photos.find(item => item.id === state.photoModal?.id);
      if (!photo?.originalDataUrl) {
        showToast('No original photo saved for this edit');
        return;
      }
      photo.dataUrl = photo.originalDataUrl;
      photo.width = Number(photo.originalWidth) || photo.width;
      photo.height = Number(photo.originalHeight) || photo.height;
      photo.crop = null;
      photo.originalDataUrl = '';
      photo.originalWidth = 0;
      photo.originalHeight = 0;
      photo.updatedAt = Date.now();
      try {
        savePhotosLocal(state.photos);
        publishPhotos([photo]);
        state.photoModal = null;
        state.photoEditorImage = null;
        renderPhotos();
        showToast('Photo reverted to original');
      } catch {
        showToast('Could not revert photo');
      }
    }
    else if (type === 'photo-close') {
      state.photoModal = null;
      state.photoEditorImage = null;
      renderPhotos();
    }
    else if (type === 'song-close') {
      state.songModal = null;
      renderSongs();
    } else if (type === 'song-add-part') {
      pushSongUndo();
      const count = (state.songModal?.sections || []).length;
      state.songModal.sections.push({ id: makeId(), label: count ? `Verse ${count}` : 'Chorus', lyrics: '' });
      renderSongs();
    } else if (type === 'song-quick-part') {
      pushSongUndo();
      let label = action.dataset.partLabel || 'Verse';
      if (label === 'Verse') {
        const verseCount = (state.songModal.sections || []).filter(section => /^verse\b/i.test(section.label || '')).length;
        label = `Verse ${verseCount + 1}`;
      }
      const caret = state.songCaret;
      const sections = state.songModal.sections || [];
      const caretIndex = Number(caret?.index);
      if (action.dataset.splitHere === 'true' && Number.isInteger(caretIndex) && caretIndex >= 0 && caretIndex < sections.length) {
        const source = sections[caretIndex];
        const lyrics = String(source.lyrics || '');
        const splitAt = clamp(Number(caret.start) || 0, 0, lyrics.length);
        source.lyrics = lyrics.slice(0, splitAt).trimEnd();
        const nextLyrics = lyrics.slice(splitAt).trimStart();
        sections.splice(caretIndex + 1, 0, { id: makeId(), label, lyrics: nextLyrics });
        state.songCaret = { index: caretIndex + 1, start: 0, end: 0 };
        renderSongs();
        setTimeout(() => {
          const textarea = document.querySelectorAll('[data-song-form] textarea[name="partLyrics"]')[caretIndex + 1];
          if (textarea) {
            textarea.focus();
            textarea.setSelectionRange(0, 0);
          }
        }, 0);
        showToast('Lyrics split at cursor — save when finished');
      } else {
        state.songModal.sections.push({ id: makeId(), label, lyrics: '' });
        renderSongs();
      }
    } else if (type === 'song-remove-part') {
      pushSongUndo();
      const part = action.closest('[data-song-part]');
      const parts = [...document.querySelectorAll('[data-song-part]')];
      const index = parts.indexOf(part);
      if (index >= 0) state.songModal.sections.splice(index, 1);
      if (!state.songModal.sections.length) state.songModal.sections.push({ id: makeId(), label: 'Chorus', lyrics: '' });
      renderSongs();
    } else if (type === 'song-undo') {
      const undoStack = Array.isArray(state.songModal?.undoStack) ? state.songModal.undoStack : [];
      const previous = undoStack.pop();
      if (!previous) {
        showToast('Nothing to undo');
        return;
      }
      state.songModal = { ...state.songModal, ...previous, sections: (previous.sections || []).map(section => ({ ...section })), undoStack };
      renderSongs();
      showToast('Song edit undone');
    } else if (type === 'song-part-type') {
      const part = action.closest('[data-song-part]');
      const parts = [...document.querySelectorAll('[data-song-part]')];
      const index = parts.indexOf(part);
      if (!state.songModal || index < 0) return;
      pushSongUndo();
      let label = action.dataset.partType || 'Verse';
      if (label === 'Verse') {
        const verseCount = (state.songModal.sections || []).filter((section, sectionIndex) => sectionIndex !== index && /^verse\b/i.test(section.label || '')).length;
        label = `Verse ${verseCount + 1}`;
      }
      if (!state.songModal.sections[index]) state.songModal.sections[index] = { id: makeId(), label, lyrics: '' };
      state.songModal.sections[index].label = label;
      renderSongs();
      showToast(`Marked as ${label}`);
    }
    else if (type === 'song-editor-show-part') {
      sendSongEditorPartToDisplay(action.dataset.sectionId || '');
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
    const songDigit = event.target.closest('select[data-song-digit]');
    if (songDigit) {
      const digits = normalizedSongDigitSearch();
      digits[Number(songDigit.dataset.songDigit)] = songDigit.value;
      state.songDigitSearch = digits;
      const results = document.querySelector('[data-song-results]');
      if (results) results.innerHTML = songsResultsHtml();
      if (completeDigitSongNumber() != null) setTimeout(scrollToSongSearchMatch, 60);
      return;
    }
    const songImportInput = event.target.closest('[data-song-import-input]');
    if (songImportInput) {
      handleSongImportFile(songImportInput.files?.[0]);
      songImportInput.value = '';
      return;
    }
    const churchLogoInput = event.target.closest('[data-church-logo-input]');
    if (churchLogoInput) {
      const file = churchLogoInput.files?.[0];
      churchLogoInput.value = '';
      if (file) {
        resizeLogoFile(file).then(logo => {
          if (updateChurchSettings({ logo })) showToast('Church logo saved');
        }).catch(() => showToast('Could not read logo image'));
      }
      return;
    }
    const photoInput = event.target.closest('[data-photo-input]');
    if (photoInput) {
      handlePhotoFiles(photoInput.files);
      photoInput.value = '';
      return;
    }
    const photoAuto = event.target.closest('[data-photo-auto]');
    if (photoAuto) {
      state.photoAutoSlides = photoAuto.checked;
      localStorage.setItem('bible-photo-auto', photoAuto.checked ? 'on' : 'off');
      renderPhotos();
      return;
    }
    const photoCropSelect = event.target.closest('select[data-photo-crop]');
    if (photoCropSelect && state.photoModal) {
      state.photoModal.crop[photoCropSelect.dataset.photoCrop] = photoCropSelect.value;
      drawPhotoCropPreview();
      return;
    }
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
      loadBook(state.picker.book).catch(() => {});
      renderHome();
      setTimeout(() => document.querySelector('.passage-panel .chapter-numbers')?.scrollIntoView({ block: 'center' }), 70);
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
    if (event.target.matches('[data-church-name]')) {
      state.church = normalizeChurchSettings({ ...state.church, churchName: event.target.value });
      saveStored('bible-church-settings', state.church);
      localStorage.setItem('bible-church-settings-updated-at', String(Date.now()));
      queueChurchPublish();
      return;
    }
    const photoCropInput = event.target.closest('input[data-photo-crop]');
    if (photoCropInput && state.photoModal) {
      state.photoModal.crop[photoCropInput.dataset.photoCrop] = Number(photoCropInput.value);
      drawPhotoCropPreview();
      return;
    }
    captureSongCaret(event.target);
    if (event.target.matches('[data-song-form] input[name="title"]') && state.songModal) {
      state.songModal.title = event.target.value;
      const generated = songAutoTitle(state.songModal.sections || []);
      state.songModal.autoTitle = !event.target.value.trim() || normalizeSpaces(event.target.value) === generated;
      return;
    }
    if (event.target.matches('[data-song-form] textarea[name="partLyrics"]') && state.songModal) {
      captureSongModal();
      if (state.songModal.autoTitle !== false) {
        const generated = songAutoTitle(state.songModal.sections || []);
        const titleInput = document.querySelector('[data-song-form] input[name="title"]');
        if (titleInput) titleInput.value = generated;
        state.songModal.title = generated;
      }
    }
    if (event.target.matches('[data-song-search]')) {
      state.songSearch = event.target.value;
      const results = document.querySelector('[data-song-results]');
      if (results) results.innerHTML = songsResultsHtml();
      const recentStrip = document.querySelector('.recently-viewed-strip');
      if (recentStrip) recentStrip.hidden = Boolean(normalizeSpaces(state.songSearch));
      return;
    }
    if (event.target.matches('.search-form input[type="search"]')) updateSearchSuggestions(event.target);
    if (event.target.matches('[data-shortcut-form] input[name="label"]') && state.shortcutModal) {
      state.shortcutModal.label = event.target.value;
    }
  });

  document.addEventListener('submit', event => {
    const photoForm = event.target.closest('[data-photo-form]');
    if (photoForm) {
      event.preventDefault();
      handlePhotoCropSubmit(photoForm);
      return;
    }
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

  document.addEventListener('keyup', event => captureSongCaret(event.target));

  document.addEventListener('keydown', event => {
    if (event.target.matches('[data-song-search]') && event.key === 'Enter') {
      event.preventDefault();
      scrollToSongSearchMatch();
      return;
    }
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
    if (event.key === 'bible-church-settings') {
      state.church = loadStored('bible-church-settings', state.church);
      applyAppTheme();
      if (parseHash().name === 'display') renderDisplayPayload(readDisplayState());
      else if (parseHash().name === 'settings') renderSettings();
    }
    if (event.key === 'bible-photos' && parseHash().name === 'display' && readDisplayState().type === 'photos') {
      state.photos = loadStored('bible-photos', state.photos);
      renderDisplayPayload(readDisplayState());
    }
    if (event.key === 'bible-display-state') {
      if (parseHash().name === 'display') renderDisplayPayload(readDisplayState());
      else if (document.querySelector('[data-preview-panel]')) refreshPreviewPanel();
    }
  });
  window.addEventListener('resize', () => {
    if (document.querySelector('.projection-song-screen')) requestAnimationFrame(fitProjectionSongLayout);
  });
  window.addEventListener('hashchange', route);
  getDisplayChannel();
}

async function init() {
  applyAppTheme();
  applyReaderScale();
  const migratedSongs = ensureUniqueSongNumbers(state.songs);
  if (JSON.stringify(migratedSongs) !== JSON.stringify(state.songs)) {
    saveSongsLocal(migratedSongs);
    setTimeout(publishSongs, 900);
  }
  bindEvents();
  connectSharedDisplay();
  initFirebaseBackend();
  try {
    await loadBooks();
    await loadBundledSongLibrary();
    await route();
    setTimeout(() => loadBook(normalizePicker().book).catch(() => {}), 250);
    warmupBooksInBackground();
  } catch (error) {
    console.error(error);
    errorShell(error);
  }
}
init();
