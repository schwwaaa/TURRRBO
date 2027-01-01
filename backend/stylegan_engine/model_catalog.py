"""
backend/stylegan_engine/model_catalog.py
The 11 models TURRRBO offers. Each one is a StyleGAN2 network trained on a
different set of images, and each is downloaded separately from inside the app.

"url" is where the file comes from. Everything else is copied into the model's
model_card.json once it is downloaded. Older TensorFlow files (churches, cars,
horse, maps, trypophobia, wikiart) need no separate conversion step: NVIDIA's
loader converts them each time they are opened.
"""

NVIDIA_ADA = "https://nvlabs-fi-cdn.nvidia.com/stylegan2-ada-pytorch/pretrained/"
NVIDIA_TF = "https://nvlabs-fi-cdn.nvidia.com/stylegan2/networks/"
NVIDIA = "NVIDIA, non-commercial license"


def _model(id, name, description, resolution, category, url, file, psi, tags, source=NVIDIA):
    return {
        "url": url,
        "card": {
            "id": id, "name": name, "description": description, "resolution": resolution,
            "category": category, "provenance": source, "checkpoint_file": file,
            "recommended_psi": psi, "tags": tags,
        },
    }


CATALOG = [
    _model("ffhq_1024", "Synthetic Portraits",
           "70,000 human faces collapsed and remixed into synthetic identities.",
           1024, "face", NVIDIA_ADA + "ffhq.pkl",
           "ffhq-res1024-mirror-stylegan2-noaug.pkl", 0.7, ["faces", "portrait"]),
    _model("metfaces_1024", "Museum Wreckage",
           "Portrait paintings from the Metropolitan Museum of Art. Brushwork and art-historical drift.",
           1024, "art", NVIDIA_ADA + "metfaces.pkl",
           "metfaces-res1024-mirror-paper256-ada.pkl", 0.7, ["painting", "portrait"]),
    _model("wikiart_1024", "Forgery Wing",
           "Brushwork and composition drift across centuries within a single frame.",
           1024, "art", "https://archive.org/download/wikiart-stylegan2-conditional-model/WikiArt_Uncond2.pkl",
           "wikiart_1024.pkl", 0.65, ["painting", "art"], "archive.org, license not confirmed"),
    _model("lsun_churches_256", "Haunted Schematics",
           "Arches and spires merged in ways that feel almost recognizable.",
           256, "architecture", NVIDIA_TF + "stylegan2-church-config-f.pkl",
           "stylegan2-church-config-f.pkl", 0.7, ["building", "gothic"]),
    _model("lsun_cars_512", "Automotive Drift",
           "Chrome logic, strange reflections, body lines that almost make sense.",
           512, "object", NVIDIA_TF + "stylegan2-car-config-f.pkl",
           "stylegan2-car-config-f.pkl", 0.7, ["vehicle", "industrial"]),
    _model("afhq_cats_512", "Animal Forms",
           "Feline anatomy that abstracts into fur-texture fields under pressure.",
           512, "animal", NVIDIA_ADA + "afhqcat.pkl",
           "afhqcat.pkl", 0.7, ["animal", "fur"]),
    _model("afhq_wild_512", "Feral Composite",
           "Fur, fangs and extra eyes recombine into animals that were never one species.",
           512, "animal", NVIDIA_ADA + "afhqwild.pkl",
           "afhq_wild_512.pkl", 0.65, ["animal", "wild", "hybrid"]),
    _model("lsun_horse_256", "Glue Factory",
           "Somewhere between anatomy and taxidermy. Coherent from a distance, wrong up close.",
           256, "animal", NVIDIA_TF + "stylegan2-horse-config-f.pkl",
           "lsun_horse_256.pkl", 0.7, ["animal", "anatomy"]),
    _model("brecahad_512", "Cluster Dread",
           "Tissue slides read as pure texture: cellular clusters and stain patterns.",
           512, "specimen", NVIDIA_ADA + "brecahad.pkl",
           "brecahad_512.pkl", 0.6, ["texture", "organic", "medical"]),
    _model("trypophobia_1024", "Stain Field",
           "Dense hole and pore patterns. Skip it if clustered holes bother you.",
           1024, "specimen",
           "https://drive.usercontent.google.com/download?id=12yYXZymadSIj74Yue1Q7RrlbIqrXggo3&export=download&confirm=t",
           "trypophobia_1024.pkl", 0.6, ["texture", "pattern"], "Google Drive, license not confirmed"),
    _model("maps_1024", "Phantom Atlas",
           "Road networks and coastlines recombine into places that don't exist on any map.",
           1024, "cartography", "https://archive.org/download/mapdreamer/mapdreamer.pkl",
           "maps_1024.pkl", 0.7, ["map", "abstract"], "archive.org, license not confirmed"),
]
