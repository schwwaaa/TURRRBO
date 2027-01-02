# What's in this folder

This folder is the website, [turrrbo.schwwaaa.net](https://turrrbo.schwwaaa.net), plus the guides for people working on the code.

| File | What it is |
|---|---|
| `index.html` | The home page |
| `docs.html` | How to use the app, with pictures |
| `404.html` | What people see at a wrong address |
| `sitemap.xml`, `robots.txt` | Tell search engines which pages to look at. Update the dates in the sitemap when a page changes |
| `assets/` | Styles, fonts and pictures for both pages |
| [BUILDING.md](BUILDING.md) | Make a release build |
| [ADDING_MODELS.md](ADDING_MODELS.md) | Add a model |
| [MODELS.md](MODELS.md) | The 11 models |
| [TROUBLESHOOTING.md](TROUBLESHOOTING.md) | Fix a build problem |

The site is plain HTML with no build step. To see it on your machine, run this from the TURRRBO folder and open <http://localhost:8000>:

```bash
python3 -m http.server 8000 -d docs
```

The download address appears twice in `index.html`.
