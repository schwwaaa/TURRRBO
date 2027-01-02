# TURRRBO runbook

Run every command in the regular Mac Terminal, from the TURRRBO folder.

## Once, after cloning

```bash
npm run setup
```

Installs the frontend packages, creates `backend/env`, and gets NVIDIA's StyleGAN2
code and CLIP. Needs Node, Rust and Python 3.10, 3.11 or 3.12. Ends with `Setup done.`

## Every day

| Command | What it does |
|---|---|
| `npm run check` | Tests the backend with a tiny fake model. No download. Ends with `All 45 checks passed.` |
| `npm run tauri:dev` | Opens the app. The first time, click **Download** next to a model. |

## Release

```bash
npm run release 0.2.0
```

Use your own version number. GitHub builds and tests the Mac and Windows installers and
puts them on Polar. Set up Polar once first: see `docs/BUILDING.md`.

## Build the Mac app on this Mac

```bash
npm run tauri:build
npm run make:dmg
```

`tauri:build` packs the Python backend, runs the same 45 checks on the packed file,
and stops if any of them fail. So a broken or fake backend can't end up in the app.
The models are not in the `.dmg`: each user downloads them inside the app.

## Where things are

| What | Development | Installed app |
|---|---|---|
| Models | `backend/models/` | `~/Library/Application Support/art.turrrbo.app/models/` |
| Generated images | `~/turrrbo_outputs/` | `~/turrrbo_outputs/` |

To see a model's download again, delete its folder.

## The models

There are 11, listed in `backend/stylegan_engine/model_catalog.py`: names, descriptions
and where each file comes from. Users download the ones they want inside the app.
A custom model still works too: put its folder, with a `model_card.json`, next to the others.
