from __future__ import annotations

import hashlib
import os
import urllib.request
from pathlib import Path

MODEL_REVISION = "abf8e4481008a8ffe36149ea4d7d0dc5a65d1296"
MODEL_REPOSITORY = "https://huggingface.co/bulpara/piano-to-score-onnx/resolve"
MODELS = {
    "pm2s-beat.onnx": (37_802_062, "c113726d91585f5880cb158f3c0cafdacc7bd5c4b5ba70d75c5802e5efe80900"),
    "pm2s-hand.onnx": (20_989_208, "e32f473b7d83f04ecdf49962f18dbb4e2b1e50a7eab88c14729e58098a765dc3"),
    "pm2s-key.onnx": (20_999_600, "4f038529e1e92afd8091c0b56889fce5c1af72b01a0dc5d169ac11e3ab204cb5"),
    "pm2s-timesig.onnx": (1_354_204, "edf7296e3df0f860485c6ff3b5213c6b4757ecbd74a23cdf231a2bf4ca650792"),
}


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def download_models() -> None:
    root = Path(os.environ.get("PM2S_MODEL_DIR", "/opt/pm2s-models"))
    root.mkdir(parents=True, exist_ok=True)
    for filename, (expected_bytes, expected_sha256) in MODELS.items():
        destination = root / filename
        url = f"{MODEL_REPOSITORY}/{MODEL_REVISION}/{filename}"
        request = urllib.request.Request(url, headers={"User-Agent": "PIL-PM2S-runtime/1.0"})
        temporary = destination.with_suffix(destination.suffix + ".download")
        try:
            with urllib.request.urlopen(request, timeout=120) as response, temporary.open("wb") as output:
                while chunk := response.read(1024 * 1024):
                    output.write(chunk)
            actual_bytes = temporary.stat().st_size
            actual_sha256 = sha256_file(temporary)
            if actual_bytes != expected_bytes or actual_sha256 != expected_sha256:
                raise RuntimeError(f"Checksum/size mismatch for {filename}")
            temporary.replace(destination)
        finally:
            temporary.unlink(missing_ok=True)


if __name__ == "__main__":
    download_models()
