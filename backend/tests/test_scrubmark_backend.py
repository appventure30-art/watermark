"""ScrubMark backend API tests - Phase 2: health(+storage), transcode, shares.

Run: pytest /app/backend/tests/test_scrubmark_backend.py -v
"""
import io
import os
import struct
import subprocess
import tempfile
import zlib

import pytest
import requests
from PIL import Image

BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api"


# ---------------- Helpers ----------------
def _tiny_png_bytes(color=(255, 0, 0)) -> bytes:
    """Generate a 4x4 PNG entirely in-memory (no external deps)."""
    w, h = 4, 4
    raw = b""
    for _ in range(h):
        raw += b"\x00" + bytes(color) * w  # filter byte + RGB pixels
    def chunk(tag, data):
        return (struct.pack(">I", len(data)) + tag + data +
                struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff))
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)  # 8-bit RGB
    idat = zlib.compress(raw)
    return sig + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


@pytest.fixture(scope="session")
def tiny_webm_path():
    """Build a tiny webm with ffmpeg once per session for /api/transcode tests."""
    path = os.path.join(tempfile.gettempdir(), "scrubmark_test.webm")
    if not os.path.exists(path):
        subprocess.run(
            ["ffmpeg", "-y",
             "-f", "lavfi", "-i", "color=c=red:s=320x240:d=2",
             "-f", "lavfi", "-i", "anullsrc",
             "-shortest", "-c:v", "libvpx-vp9", "-c:a", "libopus", path],
            check=True, capture_output=True, timeout=60,
        )
    return path


# ---------------- Health ----------------
class TestHealth:
    def test_health_returns_ok_and_storage(self):
        r = requests.get(f"{API}/health", timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert data.get("ok") is True
        # Phase 2 contract: storage flag must be present (boolean)
        assert "storage" in data and isinstance(data["storage"], bool)

    def test_root(self):
        r = requests.get(f"{API}/", timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert data.get("status") == "ok"
        assert data.get("app") == "ScrubMark"


# ---------------- Status (regression) ----------------
class TestStatus:
    def test_create_and_get_status(self):
        payload = {"client_name": "TEST_scrubmark_client"}
        r = requests.post(f"{API}/status", json=payload, timeout=15)
        assert r.status_code == 200, r.text
        created = r.json()
        assert created["client_name"] == "TEST_scrubmark_client"
        assert isinstance(created.get("id"), str)

        r2 = requests.get(f"{API}/status", timeout=15)
        assert r2.status_code == 200
        items = r2.json()
        assert any(it.get("id") == created["id"] for it in items)


# ---------------- URL proxy (regression) ----------------
class TestUrlProxy:
    PEXELS = "https://images.pexels.com/photos/15103188/pexels-photo-15103188.png?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940"

    def test_proxy_streams_image(self):
        r = requests.get(f"{API}/url-proxy", params={"u": self.PEXELS}, timeout=30, stream=True)
        assert r.status_code == 200
        assert r.headers.get("content-type", "").startswith("image/")

    def test_proxy_rejects_file_scheme(self):
        r = requests.get(f"{API}/url-proxy", params={"u": "file:///etc/passwd"}, timeout=15)
        assert r.status_code == 400


# ---------------- Transcode (Phase 2) ----------------
class TestTranscode:
    def test_transcode_webm_to_mp4(self, tiny_webm_path):
        with open(tiny_webm_path, "rb") as fh:
            files = {"file": ("t.webm", fh, "video/webm")}
            data = {"target": "mp4", "quality": "fast"}
            r = requests.post(f"{API}/transcode", files=files, data=data, timeout=180)
        assert r.status_code == 200, r.text[:400]
        assert r.headers.get("content-type") == "video/mp4"
        # Save and run ffprobe to validate mov/mp4 container
        with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as tf:
            tf.write(r.content)
            out_path = tf.name
        try:
            proc = subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries",
                 "format=format_name", "-of", "default=nw=1:nk=1", out_path],
                capture_output=True, text=True, timeout=30,
            )
            assert proc.returncode == 0, proc.stderr
            fmt = proc.stdout.strip().lower()
            assert "mp4" in fmt or "mov" in fmt, f"Unexpected format: {fmt}"
        finally:
            os.unlink(out_path)

    def test_transcode_unsupported_target(self, tiny_webm_path):
        with open(tiny_webm_path, "rb") as fh:
            files = {"file": ("t.webm", fh, "video/webm")}
            data = {"target": "xyz", "quality": "fast"}
            r = requests.post(f"{API}/transcode", files=files, data=data, timeout=30)
        assert r.status_code == 400
        assert "unsupported" in r.json().get("detail", "").lower()


# ---------------- Shares (Phase 2) ----------------
class TestShares:
    @pytest.fixture(scope="class")
    def created_share(self):
        before = _tiny_png_bytes((255, 0, 0))
        after = _tiny_png_bytes((0, 255, 0))
        files = {
            "before": ("before.png", before, "image/png"),
            "after": ("after.png", after, "image/png"),
        }
        data = {"media_kind": "image", "title": "TEST_share_pytest"}
        r = requests.post(f"{API}/shares", files=files, data=data, timeout=60)
        if r.status_code == 503:
            pytest.skip(f"Object storage unavailable: {r.text}")
        assert r.status_code == 200, r.text[:400]
        body = r.json()
        assert isinstance(body.get("id"), str) and len(body["id"]) >= 6
        assert body.get("view_url") == f"/share/{body['id']}"
        return {"id": body["id"], "before": before, "after": after}

    def test_create_share(self, created_share):
        # Validated within fixture; nothing extra needed.
        assert created_share["id"]

    def test_get_share_returns_record(self, created_share):
        share_id = created_share["id"]
        r = requests.get(f"{API}/shares/{share_id}", timeout=15)
        assert r.status_code == 200
        rec = r.json()
        assert rec["id"] == share_id
        assert rec["media_kind"] == "image"
        assert rec["before_content_type"] == "image/png"
        assert rec["after_content_type"] == "image/png"
        assert rec["before_url"] == f"/api/shares/{share_id}/file/before"
        assert rec["after_url"] == f"/api/shares/{share_id}/file/after"
        assert rec.get("title") == "TEST_share_pytest"

    def test_get_share_file_before(self, created_share):
        share_id = created_share["id"]
        r = requests.get(f"{API}/shares/{share_id}/file/before", timeout=30)
        assert r.status_code == 200
        assert r.headers.get("content-type") == "image/png"
        assert r.content[:8] == b"\x89PNG\r\n\x1a\n"
        assert r.content == created_share["before"]

    def test_get_share_file_after(self, created_share):
        share_id = created_share["id"]
        r = requests.get(f"{API}/shares/{share_id}/file/after", timeout=30)
        assert r.status_code == 200
        assert r.headers.get("content-type") == "image/png"
        assert r.content == created_share["after"]

    def test_get_share_nonexistent_returns_404(self):
        r = requests.get(f"{API}/shares/nonexistent", timeout=15)
        assert r.status_code == 404

    def test_get_share_file_invalid_side(self, created_share):
        share_id = created_share["id"]
        r = requests.get(f"{API}/shares/{share_id}/file/middle", timeout=15)
        assert r.status_code == 400


# ---------------- Phase 3: OG image + embed page ----------------
class TestSharesOG:
    @pytest.fixture(scope="class")
    def og_share(self):
        before = _tiny_png_bytes((255, 0, 0))
        after = _tiny_png_bytes((0, 255, 0))
        files = {
            "before": ("before.png", before, "image/png"),
            "after": ("after.png", after, "image/png"),
        }
        data = {"media_kind": "image", "title": "TEST_phase3_og"}
        r = requests.post(f"{API}/shares", files=files, data=data, timeout=120)
        if r.status_code == 503:
            pytest.skip(f"Object storage unavailable: {r.text}")
        assert r.status_code == 200, r.text[:400]
        body = r.json()
        return body

    def test_create_share_returns_phase3_urls(self, og_share):
        assert og_share.get("view_url") == f"/share/{og_share['id']}"
        assert og_share.get("embed_url") == f"/api/shares/{og_share['id']}/embed"
        assert og_share.get("og_url") == f"/api/shares/{og_share['id']}/og.png"

    def test_get_share_includes_og_url(self, og_share):
        sid = og_share["id"]
        r = requests.get(f"{API}/shares/{sid}", timeout=15)
        assert r.status_code == 200
        rec = r.json()
        assert rec.get("og_url") == f"/api/shares/{sid}/og.png"

    def test_og_png_is_1200x630(self, og_share):
        sid = og_share["id"]
        r = requests.get(f"{API}/shares/{sid}/og.png", timeout=30)
        assert r.status_code == 200
        assert r.headers.get("content-type") == "image/png"
        assert r.content[:8] == b"\x89PNG\r\n\x1a\n"
        img = Image.open(io.BytesIO(r.content))
        assert img.size == (1200, 630), f"Expected 1200x630, got {img.size}"

    def test_embed_html_contains_og_and_twitter_meta(self, og_share):
        sid = og_share["id"]
        r = requests.get(f"{API}/shares/{sid}/embed", timeout=15)
        assert r.status_code == 200
        assert r.headers.get("content-type", "").startswith("text/html")
        html = r.text
        # OG tags
        assert 'property="og:title"' in html
        assert 'property="og:description"' in html
        assert 'property="og:image"' in html
        assert 'property="og:image:width" content="1200"' in html
        assert 'property="og:image:height" content="630"' in html
        # Twitter card
        assert 'name="twitter:card" content="summary_large_image"' in html
        # og:image must reference the og.png endpoint
        assert f"/api/shares/{sid}/og.png" in html
        # Redirect via meta refresh AND JS
        assert 'http-equiv="refresh"' in html
        assert f"/share/{sid}" in html
        assert "window.location.replace" in html

    def test_embed_for_unknown_share_returns_404(self):
        r = requests.get(f"{API}/shares/__nope__/embed", timeout=15)
        assert r.status_code == 404

    def test_og_for_unknown_share_returns_404(self):
        r = requests.get(f"{API}/shares/__nope__/og.png", timeout=15)
        assert r.status_code == 404


# ---------------- Phase 4: Per-share view analytics ----------------
class TestSharesViews:
    @pytest.fixture(scope="class")
    def views_share(self):
        before = _tiny_png_bytes((10, 20, 30))
        after = _tiny_png_bytes((200, 210, 220))
        files = {
            "before": ("before.png", before, "image/png"),
            "after": ("after.png", after, "image/png"),
        }
        data = {"media_kind": "image", "title": "TEST_phase4_views"}
        r = requests.post(f"{API}/shares", files=files, data=data, timeout=120)
        if r.status_code == 503:
            pytest.skip(f"Object storage unavailable: {r.text}")
        assert r.status_code == 200, r.text[:400]
        return r.json()

    def test_initial_views_is_zero(self, views_share):
        sid = views_share["id"]
        r = requests.get(f"{API}/shares/{sid}", timeout=15)
        assert r.status_code == 200
        rec = r.json()
        assert "views" in rec, "Response missing 'views' field"
        assert isinstance(rec["views"], int), f"views should be int, got {type(rec['views'])}"
        assert rec["views"] == 0

    def test_embed_increments_views_three_times(self, views_share):
        sid = views_share["id"]
        for _ in range(3):
            r = requests.get(f"{API}/shares/{sid}/embed", timeout=15)
            assert r.status_code == 200
        # Verify count
        r = requests.get(f"{API}/shares/{sid}", timeout=15)
        assert r.status_code == 200
        assert r.json()["views"] == 3

    def test_og_png_increments_views_two_more(self, views_share):
        sid = views_share["id"]
        for _ in range(2):
            r = requests.get(f"{API}/shares/{sid}/og.png", timeout=30)
            assert r.status_code == 200
        r = requests.get(f"{API}/shares/{sid}", timeout=15)
        assert r.status_code == 200
        assert r.json()["views"] == 5

    def test_get_share_does_not_increment_views(self, views_share):
        sid = views_share["id"]
        # Read 5 times via the data endpoint
        for _ in range(5):
            r = requests.get(f"{API}/shares/{sid}", timeout=15)
            assert r.status_code == 200
        # Should still be 5
        r = requests.get(f"{API}/shares/{sid}", timeout=15)
        assert r.json()["views"] == 5

    def test_file_endpoints_do_not_increment_views(self, views_share):
        sid = views_share["id"]
        for side in ("before", "after", "before", "after"):
            r = requests.get(f"{API}/shares/{sid}/file/{side}", timeout=30)
            assert r.status_code == 200
        r = requests.get(f"{API}/shares/{sid}", timeout=15)
        assert r.json()["views"] == 5

    def test_nonexistent_embed_returns_404_no_record_created(self):
        nope = "doesnotexist_xyz_999"
        r = requests.get(f"{API}/shares/{nope}/embed", timeout=15)
        assert r.status_code == 404
        # Confirm no spurious record was created
        r2 = requests.get(f"{API}/shares/{nope}", timeout=15)
        assert r2.status_code == 404

    def test_nonexistent_og_returns_404_no_record_created(self):
        nope = "doesnotexist_og_999"
        r = requests.get(f"{API}/shares/{nope}/og.png", timeout=15)
        assert r.status_code == 404
        r2 = requests.get(f"{API}/shares/{nope}", timeout=15)
        assert r2.status_code == 404

    def test_single_view_for_pluralization(self):
        """Create a fresh share, hit embed once, verify views==1 (singular)."""
        before = _tiny_png_bytes((1, 2, 3))
        after = _tiny_png_bytes((4, 5, 6))
        files = {
            "before": ("before.png", before, "image/png"),
            "after": ("after.png", after, "image/png"),
        }
        data = {"media_kind": "image", "title": "TEST_phase4_singular"}
        r = requests.post(f"{API}/shares", files=files, data=data, timeout=120)
        if r.status_code == 503:
            pytest.skip(f"Object storage unavailable: {r.text}")
        assert r.status_code == 200
        sid = r.json()["id"]
        # Hit embed once
        r = requests.get(f"{API}/shares/{sid}/embed", timeout=15)
        assert r.status_code == 200
        # Verify views == 1
        r = requests.get(f"{API}/shares/{sid}", timeout=15)
        assert r.status_code == 200
        assert r.json()["views"] == 1


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
