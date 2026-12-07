# Engine 5: Playful Patrol

Open START_HERE.html after extracting this ZIP on a computer.

- Fastest route: upload the contents of `web` to an HTTPS static host. No build command is needed for the initial CDN-first web release.
- Install through Safari Add to Home Screen or Chrome Install page as app. Wait for Offline files ready and verify a cold offline launch.
- Desktop native source: Electron configuration in `desktop`, bundled via `npm run prepare:offline` before building.
- iPhone/iPad native source: Capacitor configuration at root; needs Mac/Xcode/signing and local-asset preparation.
- No .exe, .dmg or signed iOS application is included. This is a source/deployment ZIP, not a ZIP that plays directly on a phone.

Read DEPLOYMENT_GUIDE.md or docs/Deployment_Guide.html for numbered instructions. Read TEST_REPORT.md for executed tests and remaining device checks.
