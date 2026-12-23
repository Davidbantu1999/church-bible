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
- Songs page with part-wise lyrics entry, per-part or whole-song projection, editing, deletion, and cross-device synchronization
- Recent verses for quick reuse, kept to one item per chapter and synchronized across devices
- Full Bible book/chapter navigation with inline chapter verses and per-verse Show controls
- Settings page with browser storage used, available storage, and Bible app data size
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
5. To display on another device, copy the display link from the hamburger menu and open it there. Devices share the same display state, shortcuts, prayer notes, songs, and recents when online.
6. Use **Show all** on a book page to read a full chapter. Tap a verse number to read it on the operator device, or press **Show** beside a verse to project only that verse.
7. Open **Songs** from the hamburger menu to add song lyrics in parts such as Chorus, Verse 1, and Bridge. Use a song or part **Show** button to project it.
8. Open **Settings** from the hamburger menu to see browser storage used, storage available, and Bible app data size.

Browsers do not allow a web page to force a window onto a particular monitor or enter fullscreen without a user action. The app requests second-screen placement where the browser supports it; positioning and fullscreening once is a one-time setup step.

## Scripture text

- English: King James Version, public domain.
- Telugu: Free Bibles India, Creative Commons Attribution-ShareAlike 4.0. Original work available at http://www.freebiblesindia.in.
- Telugu source license: `data/telugu-license.txt`.
- MQTT.js browser client: MIT license, `mqtt-license.txt`.

Shared projection uses a public MQTT broker as a lightweight transport. Retained synchronization messages can include display state, shortcuts, prayer notes, songs, and recents; do not use this app for private or sensitive content.
