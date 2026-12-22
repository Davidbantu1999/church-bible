# Bible

A fast English–Telugu Bible projection app for church use.

## Features

- Operator screen and automatic second-screen/projector display
- White projection background with black English and Telugu text
- Click any verse to send it to the display
- Mark multiple verses and show them together
- Add, edit, and delete shortcut verses
- Recent verses for quick reuse
- Full Bible book/chapter navigation and keyword/reference search
- Responsive desktop, tablet, and mobile layouts
- Installable browser app manifest; no build step or external runtime dependency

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

1. Open the app and press **Open second screen**.
2. Move the new window to the projector or second monitor and press **Full** in that window.
3. Keep the main window on the operator screen. Clicking verses, shortcuts, or recent items updates the projector window automatically.

Browsers do not allow a web page to force a window onto a particular monitor or enter fullscreen without a user action. The app requests second-screen placement where the browser supports it; positioning and fullscreening once is a one-time setup step.

## Scripture text

- English: King James Version, public domain.
- Telugu: Free Bibles India, Creative Commons Attribution-ShareAlike 4.0. Original work available at http://www.freebiblesindia.in.
- Telugu source license: `data/telugu-license.txt`.
