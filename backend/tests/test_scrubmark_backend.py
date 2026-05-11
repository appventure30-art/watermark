"""ScrubMark backend API tests - health, status, url-proxy."""
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://watermark-remover-157.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


# ---------------- Health ----------------
class TestHealth:
    def test_health_returns_ok(self):
        r = requests.get(f"{API}/health", timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert data == {"ok": True}

    def test_root(self):
        r = requests.get(f"{API}/", timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert data.get("status") == "ok"
        assert data.get("app") == "ScrubMark"


# ---------------- Status ----------------
class TestStatus:
    def test_create_and_get_status(self):
        payload = {"client_name": "TEST_scrubmark_client"}
        r = requests.post(f"{API}/status", json=payload, timeout=15)
        assert r.status_code == 200, r.text
        created = r.json()
        assert created["client_name"] == "TEST_scrubmark_client"
        assert "id" in created and isinstance(created["id"], str)
        assert "timestamp" in created

        # Verify retrievable
        r2 = requests.get(f"{API}/status", timeout=15)
        assert r2.status_code == 200
        items = r2.json()
        assert isinstance(items, list)
        assert any(it.get("id") == created["id"] for it in items)


# ---------------- URL proxy ----------------
class TestUrlProxy:
    PEXELS = "https://images.pexels.com/photos/15103188/pexels-photo-15103188.png?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940"

    def test_proxy_streams_image(self):
        r = requests.get(f"{API}/url-proxy", params={"u": self.PEXELS}, timeout=30, stream=True)
        assert r.status_code == 200, r.text[:200]
        ct = r.headers.get("content-type", "")
        assert ct.startswith("image/"), f"Expected image content-type, got {ct}"
        # read some bytes (collect a few chunks since streaming may emit small initial pieces)
        collected = b""
        for chunk in r.iter_content(chunk_size=4096):
            collected += chunk
            if len(collected) > 1024:
                break
        assert len(collected) > 1024, f"Expected non-trivial image bytes, got {len(collected)}"
        # JPEG / PNG header signatures
        assert collected[:3] == b"\xff\xd8\xff" or collected[:8] == b"\x89PNG\r\n\x1a\n"

    def test_proxy_rejects_file_scheme(self):
        r = requests.get(f"{API}/url-proxy", params={"u": "file:///etc/passwd"}, timeout=15)
        assert r.status_code == 400
        # FastAPI default error shape
        body = r.json()
        assert "http" in (body.get("detail", "").lower())

    def test_proxy_rejects_ftp_scheme(self):
        r = requests.get(f"{API}/url-proxy", params={"u": "ftp://example.com/file"}, timeout=15)
        assert r.status_code == 400

    def test_proxy_missing_param(self):
        r = requests.get(f"{API}/url-proxy", timeout=15)
        # Missing required query param -> 422
        assert r.status_code in (400, 422)


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
