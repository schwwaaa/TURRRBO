<p align="center"><a href="https://turrrbo.schwwaaa.net"><img src="docs/assets/readme/banner.jpg" alt="TURRRBO" width="100%"></a></p>

TURRRBO is a free app for Mac and Windows that pulls strange pictures out of 11 StyleGAN2 models. Pick a model, push it too far, and keep what falls out. It runs on your own machine, with no account, no subscription and no cloud.

<h3 align="center"><a href="https://buy.polar.sh/polar_cl_reZC2UlFoJOXTfiUKhwKDrElePRubAvYX2nhV10PhW2">Download it free</a> &nbsp; <a href="https://turrrbo.schwwaaa.net">See the website</a> &nbsp; <a href="https://turrrbo.schwwaaa.net/docs.html">Read the docs</a></h3>

![The TURRRBO window](docs/assets/readme/app.jpg)

The frames, eyeballs, buttons and logo were all cut out of images the app's own models made.

## What falls out

![Images made with TURRRBO](docs/assets/readme/wall.jpg)

## What you can do to a picture

**Say something to it.** Words drag the picture toward a color, a material or a mood. They can't leave what the model knows: a cat model only makes cats.

![Before and after text prompts](docs/assets/readme/words.jpg)

**Choose how wrong.** Zero is the average of everything the model has seen. Push ψ away from it until the picture breaks, or go below zero for the opposite picture.

![The same face at different ψ values](docs/assets/readme/psi.jpg)

**Hurt it.** A bend damages the picture halfway through drawing, then lets the network finish.

![The same face with each bend](docs/assets/readme/bends.jpg)

**Breed it.** Mix two seeds halfway, or keep one you like and make its cousins.

![One animal turning into another](docs/assets/readme/blend.jpg)

**Sew two heads together.** One model starts the picture and another one finishes it.

![Portraits repainted by another model](docs/assets/readme/graft.jpg)

There's also a slider for each layer, noise that grows like mold, 10 templates, 9 style routes, batches of 16, and a button called Hallucinate that rolls the dice on everything you haven't locked. They all have pictures in [the docs](https://turrrbo.schwwaaa.net/docs.html).

## It's raw material

![A torn-paper collage made from eleven TURRRBO images](docs/assets/readme/collage.jpg)

Eleven images from the app, torn and stacked. Everything you make is saved at full size as a PNG. One click cuts out the subject, and wide, tall and panoramic canvases make backgrounds.

![Subjects cut out with transparent backgrounds](docs/assets/readme/cuts.jpg)

## What it needs

- A Mac with Apple Silicon (M1 or newer) and macOS 12 or later. Intel Macs won't work.
- Or a 64-bit PC with Windows 10 or 11. It's slower there, because it uses the processor and not the graphics card.
- 8 GB of memory, or 16 GB for the 1024px models
- About 4 GB of space for all 11 models, which you download inside the app
- Internet for those downloads, and once for the first text prompt. Everything else works offline.

## Build it yourself

You need Node, Rust and Python 3.10, 3.11 or 3.12. Run these in Terminal, one at a time.

```bash
git clone https://github.com/schwwaaa/TURRRBO.git
cd TURRRBO
npm run setup
npm run check
npm run tauri:dev
```

`setup` ends with `Setup done.`, `check` ends with `All 45 checks passed.`, and `tauri:dev` opens the app.

| To | Read |
|---|---|
| Run, test and release it | [RUNBOOK.md](RUNBOOK.md) |
| Understand or change the code | [TURRRBO_DEV_REFERENCE.md](TURRRBO_DEV_REFERENCE.md) |
| Make a release build | [docs/BUILDING.md](docs/BUILDING.md) |
| Add a model | [docs/ADDING_MODELS.md](docs/ADDING_MODELS.md) |
| Look up a model | [docs/MODELS.md](docs/MODELS.md) |
| Fix a build problem | [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) |

## Licenses

TURRRBO is free to use for non-commercial purposes. The terms are in [LICENSE](LICENSE).

It uses NVIDIA's StyleGAN2-ADA code and eight of NVIDIA's models. Their [license](src-tauri/resources/licenses/NVIDIA_STYLEGAN2_ADA_LICENSE.txt) is for non-commercial use, meaning research or evaluation, so TURRRBO can't be sold. The licenses of three community models (Forgery Wing, Phantom Atlas and Stain Field) aren't confirmed. Everything else the app uses is in [THIRD_PARTY_LICENSES.txt](src-tauri/resources/licenses/THIRD_PARTY_LICENSES.txt).

Made by [schwwaaa](https://linktr.ee/schwwaaa).
