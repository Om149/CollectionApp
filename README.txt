MILK COLLECTION MANAGER - SETUP

FILES
- index.html, style.css, app.js: application
- manifest.json, sw.js, icon.svg: installable PWA support

RUN ON COMPUTER
For a quick local test, open index.html in a browser. PWA installation/offline caching requires HTTPS or localhost.

RUN ON ANDROID
1. Upload the entire folder contents to a static HTTPS host such as GitHub Pages or Netlify.
2. Open the published HTTPS address in Chrome on Android.
3. Open Chrome menu (three dots) > Install app or Add to Home screen.
4. Launch it from the new home-screen icon.

RUN ON IPHONE
1. Open the HTTPS address in Safari.
2. Tap Share > Add to Home Screen.

FEATURES
- Customer IDs generated as CUST001, CUST002, etc.
- One Save Collection action calculates and saves the record.
- Blank Fat/SNF fields use the selected customer's average from saved records in the 10 calendar days before the collection date/time.
- If there is no history for a blank field, the app asks for manual entry rather than guessing.
- Manual Fat or SNF values override averages independently.
- Cow and Buffalo default base rates: Rs 45 and Rs 80.
- Each 0.1 point Fat and each 0.1 point SNF adjusts rate by the configured adjustment (default Rs 0.50).
- Customer history, monthly totals and CSV export.
- JSON backup and restore.
- Offline app shell after first successful online load.

IMPORTANT DATA NOTE
Data is stored in localStorage in the browser on the device. This is a single-device app, not a cloud-synced multi-user database. Use Download full backup regularly. Do not clear browser storage if you need the records.
The app uses new storage keys (v3), so records from the earlier prototype are not automatically imported. Keep/export the old data before switching if needed.

AVERAGE RULE
For a collection at date/time T, use that customer's saved collection records from T minus 10 days up to (but not including) T. Average all matching saved entries. A blank Fat or SNF is filled independently. The resulting values are saved in the collection record and used for the rate calculation.
