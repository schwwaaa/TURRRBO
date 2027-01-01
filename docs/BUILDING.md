# Make a release build

To build on your own Mac, use an Apple Silicon one, in the regular Mac Terminal, from the TURRRBO folder. The PyTorch version TURRRBO uses isn't made for Intel Macs.

## Once

```bash
npm run setup
```

Needs Node, Rust and Python 3.10, 3.11 or 3.12. Ends with `Setup done.`

## Every release

**1. Build the app.**

```bash
npm run tauri:build
```

This packs the Python backend into one file, runs the 45 checks on that packed file, and then builds the app. If a check fails, it stops, so a broken backend can't end up in a release.

**2. Make the installer.**

```bash
npm run make:dmg
```

It ends with `Built:` and the location of the `.dmg`:
`src-tauri/target/release/bundle/dmg/TURRRBO_0.1.0.dmg`

**3. Try it like a user would.** Open the `.dmg`, drag TURRRBO to Applications, open it, download a model and make an image.

The models aren't in the `.dmg`. Each user downloads them inside the app.

## Let GitHub build it, for Mac and Windows

`.github/workflows/build.yml` builds both installers on GitHub's own Mac and Windows machines. It runs the 45 checks on the code and on the packed backend, on each of them. It's free for public repositories.

1. On GitHub, open the repository and click **Actions**.
2. Click **Build installers**, then **Run workflow**.
3. When it's done, open the run and download the installers under **Artifacts**.

Pushing a tag such as `v0.1.0` starts it too.

## On a Windows PC

You need Node, Rust (with the Visual Studio C++ build tools), Python 3.10, 3.11 or 3.12, and Git for Windows. Run these in **Git Bash**, from the TURRRBO folder:

```bash
npm run setup
npm run tauri:build:windows
```

The installer ends up in `src-tauri/target/release/bundle/nsis/`.

The Windows version draws with the processor, not the graphics card. PyTorch's NVIDIA version is several gigabytes, which is too big for this kind of installer.

## Signing

The build isn't signed or notarized. macOS will warn people who download it, and the [docs](https://turrrbo.schwwaaa.net/docs.html#trouble) tell them how to get past that. Removing the warning takes an Apple Developer account.

## Changing the version

The version is in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `package.json` and the `make:dmg` script in `package.json`.
