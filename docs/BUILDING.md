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

This packs the Python backend into one folder, runs the 45 checks on that packed backend, and then builds the app. If a check fails, it stops, so a broken backend can't end up in a release.

**2. Make the installer.**

```bash
npm run make:dmg
```

It ends with `Built:` and the location of the `.dmg`:
`src-tauri/target/release/bundle/dmg/TURRRBO_<version>.dmg`

**3. Try it like a user would.** Open the `.dmg`, drag TURRRBO to Applications, open it, download a model and make an image.

The models aren't in the `.dmg`. Each user downloads them inside the app.

## Release a new version

In the regular Mac Terminal, from the TURRRBO folder, with your own version number:

```bash
npm run release 0.2.0
```

That's the whole release. It writes the version everywhere, commits, tags and pushes. Then GitHub (`.github/workflows/build.yml`), on its own machines:

1. checks the version and the Polar token, which takes seconds
2. builds the Mac `.dmg` and the Windows `.exe`, runs the 45 checks, installs each one and opens it
3. sends both files to Polar, makes them the download, and switches the previous ones off

People who already have TURRRBO see the new files in their Polar account. If anything fails, Polar stays as it was. Old versions stay in Polar, switched off, so you can switch one back on.

Watch it at <https://github.com/schwwaaa/TURRRBO/actions>. If a step is red, open it to read why, fix it, then click **Re-run jobs**, **Re-run failed jobs**.

### Who can release

Only people with write access to `schwwaaa/TURRRBO` on GitHub. Anyone can download or fork the code, but they can't put anything on Polar:

- `npm run release` pushes to GitHub, and GitHub refuses a push from anyone without write access.
- In a fork, it pushes to that person's own copy. Forks don't get the `POLAR_TOKEN` secret, so the release stops at the first step.
- A pull request doesn't start a release, and neither does merging one.

So be careful who you give write access to: they can release, and they can change the workflow that uses the token. To see who has it, open <https://github.com/schwwaaa/TURRRBO/settings/access>.

## Set up Polar, once

**1. Make a token.** In the Polar dashboard: **Settings**, **Access Tokens**, **Create token**.

- Name: `turrrbo-github`
- Expiration: **No expiration** (otherwise releases stop working on that day)
- Scopes: `files:read`, `files:write`, `benefits:read`, `benefits:write`, and nothing else

Copy it. Polar shows it once.

**2. Give it to GitHub.** Open <https://github.com/schwwaaa/TURRRBO/settings/secrets/actions/new>.

- Name: `POLAR_TOKEN`
- Secret: paste the token

Click **Add secret**. Never put the token in a file, a commit or a chat.

**3. Make the first release** with the command above and wait for all four jobs to turn green. It creates a File Downloads benefit called **TURRRBO for Mac and Windows**, with both installers in it.

**4. Make the product.** In Polar: **Catalog**, **New Product**.

- Name: `TURRRBO`
- Pricing: one-time, **Free**
- Automated Benefits: switch on **TURRRBO for Mac and Windows**

Click **Create Product**.

**5. Make the link.** In Polar: **Catalog**, **Checkout Links**, **+**. Label it `Website`, pick TURRRBO, click **Create Link** and copy the URL. That link never changes, so the website never needs updating for a new version.

Don't rename the installers in Polar or delete the benefit: the next release looks for them.

## A test build, without releasing

On GitHub, open **Actions**, **Build installers**, **Run workflow**. It builds and tests the same way but sends nothing to Polar. The installers are at the bottom of the run's page, under **Artifacts**.

## On a Windows PC

You need Node, Rust (with the Visual Studio C++ build tools), Python 3.10, 3.11 or 3.12, and Git for Windows. Run these in **Git Bash**, from the TURRRBO folder:

```bash
npm run setup
npm run tauri:build:windows
```

The installer ends up in `src-tauri/target/release/bundle/nsis/`.

The Windows version draws with the processor, not the graphics card. PyTorch's NVIDIA version is several gigabytes, which is too big for this kind of installer.

## Signing

`npm run make:dmg` gives the Mac app a free "ad-hoc" signature, so macOS doesn't call it damaged. It isn't signed with an Apple account or notarized. macOS will warn people who download it, and the [docs](https://turrrbo.schwwaaa.net/docs.html#trouble) tell them how to get past that. Removing the warning takes an Apple Developer account.

## After changing a dependency

If you add, remove or update a Python, npm or Rust package, collect the licenses again and commit the file it changes:

```bash
npm run licenses
```
