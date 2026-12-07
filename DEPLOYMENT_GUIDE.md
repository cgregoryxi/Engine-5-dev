# Engine 5: Playful Patrol — deployment and installation

Release 1.0.0 • Based directly on your approved Fun Patrol 3.1 HTML.

## Start here: what this ZIP is

This is a release/source project, not an already signed Windows installer or iOS app. Extract the ZIP on a computer. Do not expect the ZIP itself to open as a game on an iPad.

The quickest route is A: upload the `web` folder contents to an HTTPS website, then install from that address. No Node, Xcode or local server is required for players. Routes C and D are developer build workflows that create native applications.

| Route | What you get | What must happen first |
|---|---|---|
| A/B: Hosted web app/PWA | Desktop/Home Screen icon; offline after complete caching | Publish `web` over HTTPS; finish the offline-files check |
| C: Electron desktop | Windows/macOS application with local assets | Install developer dependencies, prepare local libraries, build/sign |
| D: Capacitor iOS | iPhone/iPad native-shell app with local assets | Mac/Xcode, developer setup, signing, device testing |

Ready now: the `web` folder is structured for static hosting. Its first visit fetches the same pinned Three.js library your approved HTML used, and the service worker caches all declared dependencies. Initial downloads need internet. The package does not contain downloaded Three.js module source yet.

Native projects are provided as build scaffolds, not compiled/verified binaries. `npm run prepare:offline` copies the pinned Three.js package into `web/vendor`, follows its static module dependencies, rewrites the import map and offline manifest, and writes a bundle-verification record. Native builds must use that prepared folder. There is intentionally no runtime CDN fallback in the desktop app: it refuses an incomplete bundle.

## What changed in this release

- App name: Engine 5: Playful Patrol. New app icons and installation metadata.
- Command Center moved immediately LEFT of Settings in a shared upper-right action bar.
- Both buttons stay together on small screens; mobile labels are compact and touch targets are at least 44 pixels.
- Added safe-area handling and moved notifications out of the action-button area.
- Settings > Display now reports offline-file preparation, supports retry/repair, offers browser installation when supported and prompts for app updates rather than reloading in the middle of play.
- The approved sound, gameplay, accessory and parked-wiper classic modules are byte-identical to the source you attached. No new sound tuning or vehicle-physics changes.

## A. Publish the web app — recommended first

### Option 1: a static hosting dashboard

1. Extract the ZIP on your computer.
2. Locate `web`. Its top level must contain `index.html`, `sw.js`, `offline-manifest.json`, `manifest.webmanifest`, and the `icons` folder.
3. In a static hosting provider, create a static site/manual deployment and upload the CONTENTS of `web` (or choose that folder as the publish directory). No build command is needed for this CDN-first web release.
4. Open the provider's final HTTPS website address. Do not use a dashboard preview or document-sharing URL as the installed app's address.
5. Play the game once online. Open Settings > Display.
6. Wait for **Offline files ready**. If it reports incomplete, stay online and choose **Check offline files again**.
7. Complete the offline acceptance test below before relying on it away from internet access.

The provider must serve JavaScript with a JavaScript content type and keep these files at the same relative paths. Do not redirect `sw.js` to a login page. Service workers need HTTPS in production; localhost is a development exception. [web:59]

### Option 2: GitHub Pages

1. Create a repository for this game. Use a public repository only if you are comfortable publishing this source; Pages visibility/features depend on your GitHub plan.
2. Put the CONTENTS of `web` at the repository root, not the entire source-project ZIP. Preserve `icons` and `.nojekyll` if your upload tool shows hidden files.
3. Commit the files to your publishing branch, normally `main`.
4. Open repository **Settings > Pages**.
5. Under Build and deployment choose **Deploy from a branch**.
6. Select your branch and **/(root)**, then Save.
7. Wait for GitHub to publish, then open the HTTPS address it supplies. Do not guess the URL.
8. Check Settings > Display > Offline files ready.

GitHub documents the Pages publishing-source workflow and plan/visibility availability. [web:166]

### Optional: publish an all-local-library web build

If you do not want the initial install to depend on a CDN:

1. Install Node.js 24+ on the build computer.
2. Open a terminal in the extracted PROJECT ROOT (where `package.json` is).
3. Run:

```sh
npm install
npm run prepare:offline
npm run verify
```

4. Upload the resulting `web` folder contents, including `vendor` and `vendor-ready.json`.

The preparation step pins Three.js to 0.160.0, includes its license and changes the cache revision to `1.0.0-bundled`. It does not alter the separate `source` copy. Keep the generated `package-lock.json` after your first successful install/build so future builds use the same resolved native tool versions.

## B. Install the hosted app

### iPhone

1. Open the published HTTPS address in Safari.
2. Let it load online and verify Offline files ready in Settings > Display.
3. Open Safari's sharing menu and select **Add to Home Screen**.
4. Turn on **Open as Web App**, then tap Add.
5. Launch the new Engine 5 icon. Wait for the offline-files check there as well; do not assume storage is shared identically with the Safari tab.
6. Tap Drive or a sound-preview button to initialize audio.

Apple documents these Home Screen installation steps. [web:46]

### iPad

1. Open the same HTTPS address in Safari and complete the offline check.
2. Open the sharing menu > **View More > Add to Home Screen**.
3. Turn on **Open as Web App**, then Add.
4. Open the new icon and repeat the offline check in that installed context.
5. Try both orientations. Joystick layout should be detected automatically; Settings > Controls & Play can force it on.

Apple documents this iPad workflow. [web:49]

### Windows or Mac desktop using Chrome

1. Open the published game in Chrome.
2. Choose **More > Cast, save, and share > Install page as app**, or use the address-bar Install icon when shown.
3. Confirm the app name and install.
4. Open it from the desktop/Start menu/application launcher. Verify Offline files ready.

Chrome documents these installation options. [web:162]

On supported macOS Safari versions, you can instead open the site and choose Share > Add to Dock. This is a web-app installation route, not a separately compiled native binary. [web:125]

### Mandatory offline acceptance test

1. Use the actual installed icon, online, and wait for Offline files ready.
2. Close the app fully.
3. Disable Wi-Fi and cellular/Airplane Mode.
4. Relaunch from the icon. Confirm the truck/world render—not just a cached menu.
5. Test driving, touch joystick, camera, sound, at least one incident and water.
6. Reconnect afterward.

Offline-file readiness means required files were cached; it is not GPU/gameplay certification. Browsers/OSes can clear stored data. If a PWA loses its cache, reconnect and use the retry check. A native app with bundled files is the better route when you need installed assets independent of browser cache retention.

## C. Build a desktop application with bundled assets

These steps are for the developer/build computer. Players do not run a terminal or local server after installing the completed app.

1. Install Node.js 24+ and extract the project to a normal folder.
2. Review `package.json` before installing. The native tools are not downloaded in this ZIP. `electron` and `electron-builder` resolve from their current releases on first install; preserve the generated lockfile after verifying the build.
3. For distribution, replace the example `appId` in `desktop/builder.json` with an identifier appropriate for you/your organization.
4. In a terminal at the project root:

```sh
npm install
npm run prepare:offline
npm run verify
npm run desktop:run
```

5. Confirm the app opens in its own window, then test with network disabled.
6. Build on Windows for the simplest Windows workflow:

```sh
npm run desktop:build:win
```

7. Or build on macOS for Mac:

```sh
npm run desktop:build:mac
```

8. Inspect `desktop-dist` for the generated installer/artifacts. The included configuration requests a Windows NSIS installer and Mac DMG/ZIP; these do not already exist in this release.
9. Sign the app for distribution. Mac distribution also needs notarization. Signing identities, Apple credentials and certificates are not supplied. Do not instruct recipients to disable their operating-system security protections. [web:167]
10. Install the BUILT artifact on a second machine and repeat offline/input/audio tests.

The Electron shell serves only its bundled assets over a custom secure protocol, keeps Node integration off, enables context isolation/sandboxing and refuses new external windows/navigation. It has no development HTTP server to start. Those security settings follow Electron's guidance, but are not a substitute for an application security audit. [web:151][web:152]

If npm blocks Electron's installation script, follow npm's specific approval prompt. Capacitor's environment guide discusses npm 12 script approvals. Approve only the required packages (for example Electron), then rebuild them; do not blanket-approve unknown scripts. [web:165]

## D. Build an iPhone/iPad app with Capacitor

This project selects Capacitor major 9. Its current documentation requires Node.js 24+ and Xcode 27+, with a Mac for local iOS builds. Use a compatible current macOS/Xcode environment and current device OS. No native iOS project or signed IPA is generated in this ZIP. [web:165]

1. On a Mac, install the required Node.js and Xcode versions. Launch Xcode once and finish its initial setup.
2. Install command-line tools if prompted:

```sh
xcode-select --install
```

3. Extract the ZIP on the Mac; open Terminal in its project root.
4. Edit `capacitor.config.json`. Replace `com.example.enginefive.playfulpatrol` with your unique app identifier. The add-platform script intentionally rejects the placeholder.
5. Run:

```sh
npm install
npm run prepare:offline
npm run verify
npm run ios:add
npm run ios:sync
npm run ios:open
```

6. The CLI creates the native iOS project and opens it in Xcode. Use the default supported dependency manager unless your project specifically needs another. `cap sync` copies the prepared web assets into that project. [web:35]
7. In Xcode select the App target > Signing & Capabilities. Select your Apple team and configure signing. Confirm the Bundle Identifier matches your configuration.
8. Confirm the target supports both iPhone and iPad. Check portrait/landscape settings for both device families.
9. Set the AppIcon in the asset catalog using `assets/icon-only.png` (1024 square). The `assets` folder also supplies splash artwork; finish native launch-screen branding in the generated project rather than assuming it was applied automatically.
10. Connect your iPhone or iPad. Follow device trust/Developer Mode prompts. Select that device in Xcode and click Run.
11. In the installed app, Settings > Display should report bundled files. Then fully quit, enable Airplane Mode and relaunch. Check actual 3D startup, touches, audio, safe areas, orientation and ten-minute performance.
12. For a web-code update, repeat prepare/verify and `npm run ios:sync`, then rebuild in Xcode. Changing the HTML in iCloud will not update an installed signed app.

For sharing beta builds: create the matching app in App Store Connect, archive/upload the signed build from Xcode, add TestFlight information, and invite testers. External testing needs Apple's beta review. Testers install through TestFlight, not from the source ZIP. [web:75]

Free Personal Team installs are temporary: Apple says their provisioning profiles expire after seven days and need rebuild/reinstallation. TestFlight builds are also time-limited, not a permanent install-and-forget release. Use an appropriate signed distribution/release route for long-term sharing. [web:74]

## iCloud, AirDrop, email and sharing

- You CAN store this ZIP in iCloud Drive and transfer/extract it on your build computer.
- You CAN share the PUBLISHED WEBSITE ADDRESS by email/message; recipients install that site using the browser steps above.
- You CAN transfer a desktop installer after building/signing it, subject to normal OS security checks.
- Uploading HTML/ZIP to iCloud does NOT publish this PWA at an HTTPS app origin or perform Apple's app signing/installation process. Do not promise that tapping an HTML attachment in Files will run the full game.
- A native iOS app is installed through an appropriate signed distribution route, such as Xcode testing or TestFlight—not by opening the project ZIP.

## Updating the web release

1. Make changes to the CURRENT release master, not an old attachment.
2. Bump the release/cache version in `package.json`, `web/sw.js` and `web/offline-manifest.json` together. Keep the bootstrap/build labels consistent.
3. If using bundled assets, rerun prepare:offline; it derives the bundled cache revision from package.json.
4. Run verification and the tests, then upload ALL changed web files together. Do not manually edit production cache entries.
5. Existing users see Update available in Settings > Display after the new worker finishes caching. They choose when to apply it; the game should not reload mid-drive automatically.
6. Test an upgrade from the previous hosted build as well as a fresh install.

## Troubleshooting

- **ZIP does not play:** extract it on a computer. Start with this guide; deploy `web` rather than opening the ZIP as an app.
- **Standalone HTML preview:** it can still play online in a full desktop browser, but its neighboring PWA assets are in `web`. Deploy that complete folder for installation/offline support.
- **Offline setup incomplete:** stay online, check HTTPS and content types, then retry. A blocked CDN/module request prevents the ready indicator. Use a bundled web build if the network blocks the CDN.
- **Black/loading scene:** cached assets do not guarantee WebGL support. Use a current browser, check WebGL/hardware acceleration and try Battery saver graphics. Capture the actual error for diagnosis.
- **Silent sound:** tap Drive/Play and check master volume, theme mix, theme audio toggle and device volume. Test again after an OS audio interruption.
- **Desktop says prepare bundle:** run prepare:offline and verify from the project root. Do not bypass its asset check.
- **Old app after upload:** wait for the update prompt, close other old tabs and apply/reopen. Check that the SW/cache version was bumped.
- **iOS edits not appearing:** prepare again, run ios:sync, then rebuild/reinstall; browser and native copies are separate.

## Testing status and release gate

See `TEST_REPORT.md` and `tests/results.json`. Automated checks passed for preserved models/audio, responsive input/UI fixtures, service-worker caching/update/repair and native-preparation scripts. The cache and vendor tests use synthetic library modules; they do NOT claim real-Three.js offline gameplay validation.

NOT executed: real-Three.js CDN downloads/full-scene WebGL startup in this environment, physical iPhone/iPad/Android tests, Safari/Firefox/Edge engine runs, native dependency installation, Electron packaging, Xcode compilation/signing, App Store review, installer signing/notarization or production deployment. The web folder is prepared for static hosting; native installers still require the documented build and acceptance steps.

Before sharing broadly, test current desktop browsers, iPad and iPhone portrait/landscape, joystick + GO + camera with separate fingers, cancellation/blur/resize, all themes/steering/wipers, both water sources, dispatch/extinguishing/reset, background/audio resume, cold offline launch, updates and at least ten minutes of device performance.
