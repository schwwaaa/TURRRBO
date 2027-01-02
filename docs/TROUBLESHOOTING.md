# Fix a build problem

This page is for building TURRRBO from source. Problems with the app itself are in [the docs](https://turrrbo.schwwaaa.net/docs.html#trouble).

Run commands in the regular Mac Terminal, from the TURRRBO folder.

## `backend/env` is missing, or a Python package is

```bash
npm run setup
```

It's safe to run again. If it says `backend/env exists but doesn't work`, the folder was moved or uses the wrong Python. Delete `backend/env` and run it again.

## `module 'torch.jit' has no attribute 'load'`

PyTorch is too new for text prompts. `backend/requirements.txt` pins version 2.11.0. Run `npm run setup` to get it back.

## PyTorch won't install: "no matching distribution"

You're on an Intel Mac, or on a Python other than 3.10, 3.11 or 3.12.

## The app stays on "I'm starting the backend"

In development, look for an error in the Terminal lines that start with `[BACKEND]`. If it says the address is already in use, an old copy is still running. This stops whatever is using port 47474:

```bash
kill $(lsof -ti:47474)
```

With the built app, start it from Terminal to see its messages:

```bash
/Applications/TURRRBO.app/Contents/MacOS/TURRRBO
```

## The app says the backend didn't start

Everything the backend says is in `backend.log`. It starts over each time the app opens.

- Mac: `~/Library/Application Support/art.turrrbo.app/backend.log`
- Windows: `%APPDATA%\art.turrrbo.app\backend.log`

## `There is no packed backend`

`npm run tauri:build` makes it, so use that instead of `npx tauri build`.

## It works in development but not in the built app

The packed backend is probably missing a Python package. Add it to `hiddenimports` in `backend/turrrbo_backend.spec`, then:

```bash
npm run sidecar
```

That packs the backend and runs the 45 checks on the result.

## A model you added doesn't show up

Check that `model_card.json` has all nine fields, and that `id` matches the folder name. Then restart. See [ADDING_MODELS.md](ADDING_MODELS.md).

## A model's download is broken

Delete its folder in `backend/models/` and download it again in the app.
