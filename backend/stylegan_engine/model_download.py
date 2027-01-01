"""
backend/stylegan_engine/model_download.py
Downloads one model from inside the app. There is one ModelDownloader for each
model in model_catalog.py.

How it works:
  1. The file is downloaded to "<name>.part", never to its final name.
  2. If the download stops (quit, lost Wi-Fi, Cancel), the .part file stays and
     the next attempt asks the server for only the missing bytes.
  3. The finished file is checked, then renamed. A rename is all-or-nothing, so
     a file with the final name is always a complete model.
  4. model_card.json is written next to it. ModelRegistry finds models by that
     card, so a model without one would be invisible to the app.
"""

import json
import os
import shutil
import threading
from pathlib import Path
from typing import Optional

import requests

CHUNK = 1 << 20                    # 1 MB
SPARE_DISK = 500 * 1024 * 1024     # leave at least this much disk free


class DownloadError(Exception):
    """A problem with a message that can be shown to the user as it is."""


class ModelDownloader:
    def __init__(self, models_dir: Path, card: dict, url: str):
        self.url = url
        self.card = card
        self.folder = Path(models_dir) / card["id"]
        self.final = self.folder / card["checkpoint_file"]
        self.part = self.final.with_name(self.final.name + ".part")
        self.etag = self.final.with_name(self.final.name + ".part.etag")
        self._lock = threading.Lock()
        self._thread: Optional[threading.Thread] = None
        self._cancel = threading.Event()
        self._downloaded = 0
        self._total = 0
        self._error: Optional[str] = None

    # ── Used by the API ──────────────────────────────────────────────────────

    def status(self) -> dict:
        running = self._thread is not None and self._thread.is_alive()
        if running:
            state = "downloading"
        elif self.final.exists():
            state = "ready"
        elif self._error:
            state = "error"
        else:
            state = "missing"
        have = self._downloaded if running else self._part_size()
        return {
            "state": state,
            "downloaded": have,
            "total": self._total,
            "error": self._error if state == "error" else None,
        }

    def start(self) -> dict:
        with self._lock:
            running = self._thread is not None and self._thread.is_alive()
            if not running and not self.final.exists():
                self._error = None
                self._cancel.clear()
                self._downloaded = self._part_size()
                self._thread = threading.Thread(target=self._run, daemon=True)
                self._thread.start()
        return self.status()

    def cancel(self) -> dict:
        self._cancel.set()
        thread = self._thread
        if thread is not None:
            thread.join(timeout=5)
        return self.status()

    def ensure_card(self) -> None:
        """Write the model card if the model is there without one."""
        card = self.folder / "model_card.json"
        if self.final.exists() and not card.exists():
            card.write_text(json.dumps(self.card, indent=2))

    # ── The download ─────────────────────────────────────────────────────────

    def _part_size(self) -> int:
        try:
            return self.part.stat().st_size
        except OSError:
            return 0

    def _run(self) -> None:
        try:
            self._download()
        except DownloadError as e:
            self._error = str(e)
        except requests.exceptions.RequestException as e:
            print(f"[model] network error: {e}")
            self._error = "The download was interrupted. Check your internet connection and try again."
        except OSError as e:
            print(f"[model] file error: {e}")
            self._error = f"The model could not be saved: {e.strerror or e}"
        except Exception as e:
            print(f"[model] unexpected error: {e!r}")
            self._error = f"The download failed: {e}"
        if self._error:
            print(f"[model] {self._error}")

    def _download(self) -> None:
        self.folder.mkdir(parents=True, exist_ok=True)
        have = self._part_size()
        headers = {"Accept-Encoding": "identity"}
        if have and self.etag.exists():
            # If-Range: continue only if the file on the server is still the same
            # one. Otherwise the server sends the whole new file.
            headers["Range"] = f"bytes={have}-"
            headers["If-Range"] = self.etag.read_text()
        else:
            have = 0

        with requests.get(self.url, headers=headers, stream=True, timeout=(15, 60)) as r:
            if r.status_code == 416:
                self._discard_part()
                raise DownloadError("The partial download could not be continued. Try again.")
            if r.status_code not in (200, 206):
                raise DownloadError(
                    f"The model server answered with error {r.status_code}. Try again later.")
            if "text/html" in r.headers.get("Content-Type", ""):
                raise DownloadError(
                    "The site that hosts this model sent a web page instead of the file. "
                    "It may be limiting downloads. Try again later.")
            if r.status_code == 200:
                have = 0
            length = int(r.headers.get("Content-Length") or 0)
            if not length:
                raise DownloadError("The model server didn't say how big the file is. Try again later.")
            self._total = have + length
            self._downloaded = have

            if shutil.disk_usage(self.folder).free < length + SPARE_DISK:
                need = (length + SPARE_DISK) // 1_000_000
                raise DownloadError(f"Not enough disk space. Free up at least {need} MB and try again.")

            etag = r.headers.get("ETag", "")
            if etag and not etag.startswith("W/"):
                self.etag.write_text(etag)
            else:
                self.etag.unlink(missing_ok=True)

            with open(self.part, "ab" if have else "wb") as f:
                for chunk in r.iter_content(CHUNK):
                    if self._cancel.is_set():
                        print(f"[model] cancelled at {self._downloaded} bytes")
                        return
                    f.write(chunk)
                    self._downloaded += len(chunk)

        self._check()
        os.replace(self.part, self.final)
        self.etag.unlink(missing_ok=True)
        self.ensure_card()
        print(f"[model] ready: {self.final}")

    def _check(self) -> None:
        size = self._part_size()
        if size < self._total:
            raise DownloadError("The download was interrupted. Try again to continue it.")
        with open(self.part, "rb") as f:
            head = f.read(2)
        # Python pickles start with 0x80, gzip files with 1f 8b. An error page
        # saved as if it were the model starts with neither.
        if size != self._total or not (head[:1] == b"\x80" or head == b"\x1f\x8b"):
            self._discard_part()
            raise DownloadError("The server sent something that isn't the model. Try again later.")

    def _discard_part(self) -> None:
        self.part.unlink(missing_ok=True)
        self.etag.unlink(missing_ok=True)
