from __future__ import annotations

import hashlib
import io
import os
import tempfile
import unittest
import urllib.error
from email.message import Message
from pathlib import Path
from unittest.mock import patch

import download_models


class DownloadRetryTests(unittest.TestCase):
    def http_error(self, status: int, headers: dict[str, str] | None = None):
        message = Message()
        for key, value in (headers or {}).items():
            message[key] = value
        return urllib.error.HTTPError(
            "https://huggingface.co/model", status, "temporary failure", message, None
        )

    def test_429_retries_and_honors_retry_after(self):
        with patch.object(
            download_models.urllib.request,
            "urlopen",
            side_effect=[self.http_error(429, {"Retry-After": "3"}), io.BytesIO(b"ok")],
        ) as urlopen, patch.object(download_models.time, "sleep") as sleep:
            response = download_models.open_with_retries(
                download_models.urllib.request.Request("https://example.test/model")
            )
            self.assertEqual(response.read(), b"ok")
        self.assertEqual(urlopen.call_count, 2)
        sleep.assert_called_once_with(3.0)

    def test_429_without_retry_after_uses_long_backoff_window(self):
        failures = [self.http_error(429) for _ in range(7)]
        with patch.object(
            download_models.urllib.request,
            "urlopen",
            side_effect=[*failures, io.BytesIO(b"ok")],
        ) as urlopen, patch.object(download_models.time, "sleep") as sleep:
            response = download_models.open_with_retries(
                download_models.urllib.request.Request("https://example.test/model")
            )
            self.assertEqual(response.read(), b"ok")
        self.assertEqual(urlopen.call_count, 8)
        self.assertEqual(
            [call.args[0] for call in sleep.call_args_list],
            [1, 2, 4, 8, 16, 32, 64],
        )

    def test_503_uses_exponential_backoff(self):
        with patch.object(
            download_models.urllib.request,
            "urlopen",
            side_effect=[self.http_error(503), self.http_error(503), io.BytesIO(b"ok")],
        ), patch.object(download_models.time, "sleep") as sleep:
            response = download_models.open_with_retries(
                download_models.urllib.request.Request("https://example.test/model")
            )
            self.assertEqual(response.read(), b"ok")
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [1, 2])

    def test_404_is_not_retried(self):
        with patch.object(
            download_models.urllib.request, "urlopen", side_effect=self.http_error(404)
        ) as urlopen, patch.object(download_models.time, "sleep") as sleep:
            with self.assertRaises(urllib.error.HTTPError):
                download_models.open_with_retries(
                    download_models.urllib.request.Request("https://example.test/model")
                )
        urlopen.assert_called_once()
        sleep.assert_not_called()

    def test_existing_verified_model_is_not_downloaded_again(self):
        content = b"already cached model"
        digest = hashlib.sha256(content).hexdigest()
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / "fixture.onnx"
            target.write_bytes(content)
            with patch.dict(os.environ, {"PM2S_MODEL_DIR": directory}), patch.dict(
                download_models.MODELS, {"fixture.onnx": (len(content), digest)}, clear=True
            ), patch.object(download_models.urllib.request, "urlopen") as urlopen:
                download_models.download_models()
            urlopen.assert_not_called()
            self.assertEqual(target.read_bytes(), content)


if __name__ == "__main__":
    unittest.main()
