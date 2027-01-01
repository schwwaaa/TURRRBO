<div align="center">

<img src="./assets/banner.png" alt="TURRRBO — stylegan instrument" width="700">

<br>

[![license](https://img.shields.io/badge/license-non--commercial-c8ff00?style=for-the-badge&labelColor=0a0a0a)](#-a-note-on-licensing)
[![platform](https://img.shields.io/badge/platform-macOS-ff2f92?style=for-the-badge&labelColor=0a0a0a)](#-technical-requirements)
[![status](https://img.shields.io/badge/status-free_4ever-c8ff00?style=for-the-badge&labelColor=0a0a0a)](#-download)
[![stack](https://img.shields.io/badge/stack-tauri_%2B_stylegan2-ff2f92?style=for-the-badge&labelColor=0a0a0a)](#-built-with)

**`FREE 4EVER`** ✦ **`NO WI-FI NEEDED`** ✦ **`NON-COMMERCIAL & PROUD`** ✦ **`WEIRD ON PURPOSE`**

</div>

<img src="./assets/divider.png" width="100%" height="14" alt="">

## ✦ What this is

TURRRBO is a free, offline desktop application for generating images from latent space using pretrained StyleGAN2 models. It runs entirely on your machine — no internet connection, no API key, no subscription.

This is not a text-to-image tool. You are not typing prompts and getting illustrations. You are navigating a mathematical space that a neural network learned by looking at thousands of real images — and pulling out what lives there.

**The results are weirder. More specific. More yours.**

<img src="./assets/divider.png" width="100%" height="14" alt="">

## ✦ Download

Get the current build free on Gumroad — pay what you want, no account required.

<div align="center">

### **[→ schwwaaa.gumroad.com/l/turrrbo](https://schwwaaa.gumroad.com/l/turrrbo)**

</div>

Full usage docs live at **[turrrbo.schwwaaa.net/docs.html](https://turrrbo.schwwaaa.net/docs.html)**.

<img src="./assets/divider.png" width="100%" height="14" alt="">

## ✦ Table of Contents

- [What's Inside](#-whats-inside)
- [Controls](#-controls-that-actually-mean-something)
- [Style Routes](#-9-style-routes)
- [CLIP Text Guidance](#-clip-text-guidance-optional)
- [Templates](#-10-built-in-templates)
- [Who This Is For](#-fit-check)
- [Technical Requirements](#-technical-requirements)
- [A Note on Licensing](#-a-note-on-licensing)
- [Development](#-development)
- [Built With](#-built-with)

<img src="./assets/divider.png" width="100%" height="14" alt="">

## ✦ What's Inside

11 pretrained models, each a different visual territory. You download the ones you want inside the app. The core five:

| Model | Dataset | Resolution | Territory |
|---|---|---|---|
| **Synthetic Portraits** | FFHQ | 1024px | 70,000 human faces collapsed and remixed into synthetic identities. Coherent at mid settings. Dissolves into anatomy-horror at the extremes. |
| **Museum Wreckage** | MetFaces | 1024px | Portrait paintings from the Metropolitan Museum of Art. Painterly surfaces, visible brushwork, art-historical drift. |
| **Haunted Schematics** | LSUN Churches | 256px | Architecture with recombinant structural logic — arches and spires merged in ways that feel almost recognizable. |
| **Animal Forms** | AFHQ Cats | 512px | Feline anatomy that abstracts into fur-texture fields under pressure. |
| **Automotive Drift** | LSUN Cars | 512px | Chrome logic, strange reflections, body lines that almost make sense. |

And six more:

| Model id | Dataset | Resolution |
|---|---|---|
| `afhq_wild_512` | AFHQ Wild | 512px |
| `brecahad_512` | BreCaHAD histopathology | 512px |
| `lsun_horse_256` | LSUN Horses | 256px |
| `maps_1024` | Maps (community checkpoint) | 1024px |
| `trypophobia_1024` | Clustered-pattern imagery (community checkpoint) | 1024px |
| `wikiart_1024` | WikiArt (community checkpoint) | 1024px |

<img src="./assets/divider.png" width="100%" height="14" alt="">

## ✦ Controls that actually mean something

| Control | What it does |
|---|---|
| **Seed** | Each integer is a different identity, a different location in the model's learned world. |
| **Truncation ψ** | How far from the average to go. Low = safe. High = strange. Below zero = the seed's opposite. |
| **Split truncation** | Push pose and texture in different directions simultaneously. |
| **Noise** | Turn up the random texture the network adds while it draws. High values grow hair, crust and shards. |
| **Contrast** | Push the finished image: above 1 is harsher and blows out, below 1 is flatter and greyer. |
| **Bend** | Invert, rotate or mirror part of the network's signal halfway through drawing, then let it finish. Early layers break the layout, later ones break the texture. |
| **Layers** | One slider per layer, to exaggerate, mute or reverse each one. |
| **Batch** | Make 4, 9 or 16 images in a row with the same settings on consecutive seeds. |
| **Style mixing** | Let two seeds share one image — coarse structure from one, fine texture from another. |

<img src="./assets/divider.png" width="100%" height="14" alt="">

## ✦ 9 Style Routes

Named artistic modes, not sliders you have to guess at:

`None` · `Ghost Contour` · `Thermal Hallucination` · `Overexposed Memory` · `Broken Chroma` · `TV Wreckage` · `Cartoon Corrosion` · `Structure Transplant` · `Fine Transplant`

Routes that raise ψ stop at 1.0, so at high ψ settings some of them look alike.

### ✎ CLIP Text Guidance (optional)

Type a description and the latent vector optimizes toward it. Not a prompt engine — a steering mechanism. Effective prompts describe visual qualities, not subjects.

<img src="./assets/divider.png" width="100%" height="14" alt="">

## ✦ 10 Built-in Templates

Starting points that demonstrate what the models can do:

`Raw Output` · `Average Collapse` · `Full Chaos` · `Structure Swap` · `Texture Donor` · `Split Truncation` · `Noise Flood` · `Ghost` · `Bent Mask` · `Double Front`

<img src="./assets/divider.png" width="100%" height="14" alt="">

## ✦ Fit Check

<table>
<tr>
<td valign="top" width="50%">

**This is for you if —**

- You're an artist bored of the same AI aesthetic.
- You're a designer who wants source material that doesn't look like everyone else's source material.
- You're a photographer or collage artist looking for synthetic textures, faces, and forms to work with.
- You're an experimenter who wants to understand how these models actually behave — not just what they produce when you ask nicely.
- You find glitches, artifacts, and model failures more interesting than clean photorealistic output.

</td>
<td valign="top" width="50%">

**This is not for you if —**

- You want photorealistic images from text prompts — use Midjourney or Stable Diffusion instead.
- You want an image that could have come from anywhere. TURRRBO is for images that feel like they came from somewhere specific — a model with character, trained on a particular dataset, pushed into territory it was never meant to go.

</td>
</tr>
</table>

<img src="./assets/divider.png" width="100%" height="14" alt="">

## ✦ Technical Requirements

| | |
|---|---|
| **OS** | macOS 12 Monterey or later (Apple Silicon M1/M2/M3 recommended) |
| **Memory** | 8 GB RAM minimum, 16 GB recommended for the 1024px models |
| **Storage** | About 330–400 MB per model, ~4 GB for all 11 |
| **Setup** | No Python, no terminal, no setup — for end users. (Building from source needs both — see below.) |
| **Network** | Needed to download models. Offline after that. (Text prompts download CLIP the first time you use one.) |

<img src="./assets/divider.png" width="100%" height="14" alt="">

## ✦ A Note on Licensing

> TURRRBO uses pretrained model weights from NVIDIA Research. These weights are licensed for **non-commercial use only**. That means TURRRBO is free — and must stay free.
>
> This is not a limitation. It's the whole point.

<img src="./assets/divider.png" width="100%" height="14" alt="">

## ✦ Development

This section is for building TURRRBO from source, not for end users — grab the packaged app from [Gumroad](https://schwwaaa.gumroad.com/l/turrrbo) instead unless you're contributing.

### Stack

- **Shell:** [Tauri](https://tauri.app/) (Rust)
- **Frontend:** React + TypeScript, Vite
- **Backend:** Python / FastAPI, packaged as a PyInstaller sidecar
- **Inference:** [StyleGAN2-ADA-PyTorch](https://github.com/NVlabs/stylegan2-ada-pytorch)

### Prerequisites

- Node.js + npm
- Rust toolchain (`rustup`)
- Python 3.10, 3.11 or 3.12

### Setup

```bash
git clone <this-repo>
cd TURRRBO
npm run setup
npm run check
```

### Run in dev mode

```bash
npm run tauri:dev
```

This runs the Python backend (`backend/api/server.py`, port `47474`) and the Tauri/Vite frontend concurrently. The first time, click **Download** next to a model in the app.

### Build a release

```bash
npm run tauri:build
npm run make:dmg
```

The models aren't in the `.dmg`. More in [`RUNBOOK.md`](RUNBOOK.md).

### Scripts

| Script | What it does |
|---|---|
| `npm run setup` | Installs everything git leaves out |
| `npm run check` | Tests the backend with a tiny fake model |
| `npm run tauri:dev` | Backend + frontend + Tauri shell, all together, hot-reloading |
| `npm run tauri:build` | Full production build |
| `npm run make:dmg` | Package the `.dmg` |
| `npm run backend` | Run just the Python backend |
| `npm run sidecar` | Packs the Python backend and tests the result |

<img src="./assets/divider.png" width="100%" height="14" alt="">

## ✦ Built With

`Tauri` · `Rust` · `React` · `TypeScript` · `Python` · `FastAPI` · `PyInstaller` · `StyleGAN2-ADA-PyTorch`

Model weights courtesy of **NVIDIA Research**, non-commercial license.

<br>

<div align="center">
<sub>No servers were harmed in the making of this image, because there are no servers.</sub>
</div>
