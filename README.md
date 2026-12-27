# Bible

A fast English–Telugu Bible projection app for church use.

## Features

- Fast book, chapter, and verse number picker
- Operator screen with live preview and previous/next verse controls
- Automatic second-screen/projector display updates without reopening the window
- Shared display state across devices using a secure WebSocket MQTT broker, with same-browser local fallback
- White projection background with black English and Telugu text
- Mark multiple verses and show them together
- Guided add, edit, and delete shortcut verses using Bible book/chapter/verse pickers, synchronized across devices
- Multi-verse shortcuts show each verse as a separate one-tap projection box
- Prayer notes with names, date, 12-hour time with AM/PM, optional address, marking, editing, deletion, and projection on screen 2
- Songs library separated into Telugu and English songs with search, recently viewed songs, browse-by-letter, browse-by-category, JSON import confirmation, part-wise lyrics, projection, and cross-device synchronization
- Recent verses for quick reuse, kept to one item per chapter and synchronized across devices
- Full Bible book/chapter navigation with inline chapter verses and per-verse Show controls
- Photos page with multi-photo upload, crop editing, delete, next/previous preview controls, automatic slideshow, and screen-2 projection
- Settings page with church name/logo upload, separate modern app themes, five screen-2 color themes, browser storage used, and Bible app data size
- Firebase backend integration using the supplied Firebase project, with MQTT and local synchronization as fallback
- Reference search with first-letter book suggestions and direct verse suggestions
- Responsive desktop, tablet, and mobile layouts
- Installable browser app manifest; no build step

## Public deployment

The app is static and is published by GitHub Pages from the repository root. The current public site is:

https://davidbantu1999.github.io/church-bible/

No build step is required. `index.html`, `app.js`, `styles.css`, fonts, icons, and the chunked Bible data in `data/` are served directly.

## Run locally

```bash
python3 server.py
```

Open `http://localhost:4173`.

## Operation

1. Open the app and press **Open 2nd screen** in the preview panel or hamburger menu.
2. Move the new window to the projector or second monitor and press **Full** in that window.
3. Choose a book, chapter, and verse number. The second screen updates automatically; clicking verses, shortcuts, or recent items does not reopen the window.
4. Use **Prev** and **Next** beside the live preview to move through verses on the second screen.
5. To display on another device, copy the display link from the hamburger menu and open it there. Devices share the same display state, shortcuts, prayer notes, songs, photos, church branding, themes, and recents when online.
6. Use **Show all** on a book page to read a full chapter. Tap a verse number to read it on the operator device, or press **Show** beside a verse to project only that verse.
7. Open **Songs** from the hamburger menu to add or import Telugu and English song lyrics. Search, filter by letter/category, open recently viewed songs, and use a song or part **Show** button to project it.
8. Open **Photos** from the hamburger menu to upload photos, crop them, preview them, move with **Prev**/**Next**, or start automatic slides on screen 2.
9. Open **Settings** from the hamburger menu to set the church name/logo, choose separate app and screen-2 themes, and see browser storage used and Bible app data size.

Browsers do not allow a web page to force a window onto a particular monitor or enter fullscreen without a user action. The app requests second-screen placement where the browser supports it; positioning and fullscreening once is a one-time setup step.

## Scripture text

- English: King James Version, public domain.
- Telugu: Telugu Old Version (BSI/TELUBSI), imported from the XML file supplied by the church/app owner. The source XML file is not committed.
- Telugu source note: `data/telugu-license.txt`.
- MQTT.js browser client: MIT license, `mqtt-license.txt`.

Shared projection uses Firebase when available and a public MQTT broker as a lightweight fallback transport. Retained synchronization messages can include display state, shortcuts, prayer notes, songs, photos, church branding, themes, and recents; do not use this app for private or sensitive content.

## Firebase setup

The supplied Firebase web configuration is already included in `app.js`. For Firebase cloud synchronization and photo storage to work, the Firebase project must allow the app to read and write its shared document. Recommended setup:

1. In Firebase Console → Authentication → Sign-in method, enable **Anonymous**.
2. In Firestore Database → Rules, allow the shared app document for authenticated users, for example:

```txt
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /churchBible/shared {
      allow read, write: if request.auth != null;
    }
  }
}
```

3. In Storage → Rules, allow app photos for authenticated users, for example:

```txt
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /church-bible/photos/{photoId} {
      allow read, write: if request.auth != null;
    }
  }
}
```

Until those Firebase project permissions are enabled, the app automatically continues working through MQTT and same-browser local synchronization.
