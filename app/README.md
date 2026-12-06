# The app wrapper (iOS / Android)

The Mushaf as a store app: a native shell (Capacitor) that opens the live site, so every update to the site reaches
the app at once — no store review, nothing for the user to update. Only changes to the shell itself (this folder)
go through Apple's / Google's review.

- `capacitor.config.json` — the address it opens (`/book/?src=ios`), the hosts it may navigate to
- `www/index.html` — shown only when the server cannot be reached
- built by `.github/workflows/app-ios.yml` on GitHub's macOS machines (no Mac needed)
