# TURRRBO developer reference

How the code works and where to change it. Commands are in [RUNBOOK.md](RUNBOOK.md).

## How it fits together

```
React window  →  Tauri (Rust)  →  Python server on 127.0.0.1:47474  →  StyleGAN2
src/             src-tauri/       backend/api/server.py                backend/stylegan_engine/
```

The window never talks to Python directly. It calls a Rust command with `invoke()`, and Rust passes that on over HTTP. The server only listens on the Mac itself.

There are two ways to run it, and most confusion comes from mixing them up:

| | Development | The built app |
|---|---|---|
| Start it | `npm run tauri:dev` | Open TURRRBO.app |
| Python runs from | `backend/env`, started by the npm script | One packed file inside the app, started by `sidecar.rs` |
| Models are in | `backend/models/` | `~/Library/Application Support/art.turrrbo.app/models/` |
| After changing the window | Updates by itself | Rebuild |
| After changing Rust | Recompiles by itself | Rebuild |
| After changing Python | Stop and run it again | Rebuild |

`src-tauri/tauri.dev.conf.json` turns off the packed backend in development, so you don't have to build it first.

## Where to change things

| To change | Go to |
|---|---|
| The models on offer | `backend/stylegan_engine/model_catalog.py` |
| Downloading, resuming, verifying | `backend/stylegan_engine/model_download.py` |
| How images are made | `backend/stylegan_engine/inference.py` |
| Cutouts | `backend/stylegan_engine/cutout.py` |
| Style routes | `backend/stylegan_engine/style_routes.py` |
| Templates | `backend/stylegan_engine/templates.py` |
| Server addresses and limits on settings | `backend/api/server.py` |
| Rust commands | `src-tauri/src/commands.rs` |
| Starting and stopping the backend | `src-tauri/src/sidecar.rs` |
| Window size, app name, permissions | `src-tauri/tauri.conf.json` |
| All the window's data and actions | `src/store/generatorStore.ts` |
| What Hallucinate rolls, and the locks | `src/store/hallucinate.ts` |
| Heads panel | `src/components/ModelCatalog.tsx` |
| Image, seed, button, trough | `src/components/PreviewPanel.tsx` |
| Words, Shape and Break | `src/components/ParameterControls.tsx` |
| Logo and what the assistant says | `src/components/Masthead.tsx` |
| Sliders, pills, eyes and melting faces | `src/components/Art.tsx` |
| Colors, frames and layout | `src/styles/app.css` |
| Shortcuts | `src/App.tsx` |
| Python packages in the built app | `backend/turrrbo_backend.spec` |
| The tests | `scripts/check.py` |

## How an image is made

1. **Seed.** The number becomes 512 random values, always the same ones for the same seed. Mutate turns them part of the way toward another seed's values. This is `_z`.
2. **Style.** The mapping network turns those into one set of instructions per layer, called W. ψ scales how far W sits from the average. Split ψ, mixing and the layer sliders change it one layer at a time. This is `_build_w`.
3. **Plan.** The network is a row of blocks: 4×4, 8×8 and so on. `_plan` lists which blocks draw the picture. With a graft, the later ones come from another head.
4. **Drawing.** `_draw` runs the blocks in order. Bends, noise growth and wide canvases change the network while this happens, and `_altered` always puts it back afterwards.
5. **Finish.** Contrast is applied and the PNG is saved. This is `_render`.

With a text prompt, step 2 repeats: draw, compare the picture with the words using CLIP, and adjust W. That's `generate_clip_guided`. It changes W instead of the seed's random values, because in W each layer can move on its own.

## The look

Everything decorative in `src/assets/gui/` was made by the app's own models and then cut up. Rules that keep it usable:

- Anything you have to read sits on the plain pale background, never on a texture.
- The assistant's first words are a joke. The rest always says what's really happening.
- Labels say what a control does. Jokes go in headings.
- The Mac app draws with WebKit, so avoid new CSS that only works in Chrome.
- Fonts and pictures have to be files in the app. The security policy blocks anything from the web, and the app works offline.

The website uses the same pictures, from `docs/assets/gui/`. If you change one, copy it there too.

## Common changes

**A style route.** Add an entry to `STYLE_ROUTES`. It appears in the menu after a restart.

```python
{
    "id": "your_route", "label": "Your Route", "description": "Shown under the menu.",
    "psi_offset": 0.2,            # added to ψ, up to 1.5
    "noise_mode_override": None,  # or "const", "random", "none"
    "mix_layer_preset": None,     # or a list of layers, such as [0, 1, 2, 3]
},
```

**A template.** Add an entry to `TEMPLATES`. Settings you leave out use their defaults.

**A new setting.** It has to be added in four places: `StyleGANParams` in `server.py`, the function that uses it in `inference.py`, `StyleGANParams` and `DEFAULT_PARAMS` in `generatorStore.ts`, and a control in `ParameterControls.tsx`. Rust passes settings through untouched.

**A new action.** Add the address in `server.py`, a command in `commands.rs`, and its name to the list in `main.rs`. Then call it with `invoke("your_command")`.

A new setting also needs a place in `hallucinate.ts`: in `LOCKS`, and in the dice if Hallucinate should roll it.

After any of these, run `npm run check`.

## Things that break if you change them

- **PyTorch is pinned to 2.11.0.** Newer versions removed something text prompts need.
- **NumPy has to stay below 2.** StyleGAN2 uses parts that NumPy 2 removed.
- **Older NVIDIA models need their source code at run time.** Churches, cars, horses and the community models are in an old format that is converted when opened. The packed app has no source files to read, so `load_model` patches around that.
- **The backend is stopped with SIGTERM, not SIGKILL.** The packed file is a launcher plus the real program. Killing it hard leaves the real one running.
- **ONNX Runtime is pinned to 1.19.2.** Cutouts use it, and newer versions need a newer macOS than TURRRBO does.
- **Model files never go in git.** The one exception is `backend/assets/u2netp.onnx`, the 4.6 MB cutout network. It's Apache-licensed and ships inside the app. `.gitignore` blocks `.pkl` and partial downloads.
