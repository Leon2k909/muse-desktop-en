# Muse Desktop

> Based on [Kongbai333/muse-desktop](https://github.com/Kongbai333/muse-desktop).

An unofficial, single-account English desktop client for Muse.ai, with a native Studio and a node canvas. It is built with Rust, GPUI, and WebView2, and runs on Windows 10/11 x64 only. It is not affiliated with Muse.ai.

## Features

- One Muse account in its own WebView2 browser profile. Sign in on the Muse page once and the login is kept.
- Tabs, back / forward / reload, remembered page zoom, and a light / dark / follow-system theme.
- Remembered window position and size, a resizable sidebar, and keyboard shortcuts.
- The sidebar card shows the account's plan, weekly quota, extra quota, invite code and remaining invite uses, and avatar. The values are read from pages Muse already loads; the app never generates an invite code or clicks reveal or claim buttons. When a refresh fails, the last good value is kept and marked as out of date.
- Studio: native image and video creation, reference images, generation progress, and a local media viewer.
- Canvas: create, name, switch between, and delete several canvases. Each keeps its own nodes, connections, view position, and undo / redo history. Text, image, and video nodes can be connected; canvases autosave and can be exported and imported as JSON. Canvas generation runs in the account's open browser and supports one reference image per task.
- The canvas background, nodes, toolbar, menus, and minimap follow the app theme.

## Data

Account data is stored on this PC only, by default in `%LOCALAPPDATA%\MuseDesktopNext`. To use another folder, start the app with `--data-dir "absolute path"`.

On first start the app creates one account named **Muse**. Rename it in the account settings. A data folder written by an older multi-account version still opens: the app uses the account that was selected (or else the first one) and leaves the other accounts' data on disk untouched.

The development scripts use `.runtime/development` in the project folder, and diagnostic mode uses `.runtime/diagnostics`, so they never touch the default folder above.

## Building from source

Requirements: Rust / rustup, the Visual Studio 2022 C++ build tools (with the Windows SDK), Node.js 22 or later, and the Microsoft Edge WebView2 Evergreen Runtime. The repository's `rust-toolchain.toml` pins Rust 1.95.0, and `Cargo.lock` pins the dependency versions.

```powershell
cargo test --workspace --locked
cargo build --release --locked -p muse-desktop
.\scripts\package-windows.ps1
```

The program is `target/release/muse-desktop.exe`. The packaging script writes a portable ZIP and its SHA-256 checksum file to `dist/`; the ZIP contains no account data.

To build and run a development copy: `.\scripts\run.ps1`. Add `-Diagnostics` to open a local test page instead of Muse, or `-SmokeTest` to run the native startup check. Browser data, test data, and caches are ignored by Git.

Checks:

```powershell
cargo fmt --all -- --check
node --test scripts/check-observer.cjs tests/diagnostics-marker.test.cjs
node scripts/check-studio.cjs
node scripts/check-original-media.cjs
node scripts/check-reference-upload.cjs
.\scripts\check-package.ps1
```

GitHub Actions runs the formatting check, the browser-adapter checks, the Rust tests, a release build, the native startup check, and packaging on every push to `main` and every pull request. The ZIP is kept as a build artifact for 14 days.

## Community thanks

Thanks to the [LINUX DO](https://linux.do/) community for the discussion and sharing. This project recognizes and supports the open-source exchange and mutual help of the LINUX DO community.

## License

The original code is under the MIT license. The input components adapted from GPUI keep their Apache-2.0 license, and the Tabler icons and the Studio page selectors informed by MUSE2API keep their MIT notices. See `NOTICE`, `THIRD_PARTY_NOTICES.md`, and `LICENSES/` for details.
