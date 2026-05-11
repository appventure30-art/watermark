# ScrubMark — Watermark Remover (PRD)

## Original problem statement
Build a complete, production-ready Watermark Remover web application for images and videos with three removal methods (AI inpainting, visual masking, crop & reframe), smart auto-detection, manual selection, URL inputs, watermark reference matching, video processing with progress UI, before/after comparison, settings panel with Replicate API key, keyboard shortcuts.

## Architecture
- React (CRA + Craco) frontend, FastAPI backend, MongoDB.
- Frontend does media processing client-side using Canvas API + MediaRecorder. FFmpeg.wasm path skipped in favour of a server-side `/api/transcode` endpoint (real FFmpeg) for strict MP4/MOV/AVI output — works without COOP/COEP headers and produces standards-compliant containers.
- Backend: `/api/url-proxy` (CORS fetch, SSRF-guarded), `/api/transcode` (FFmpeg re-encode webm → mp4/mov/avi/webm), `/api/shares` + `/api/shares/{id}` + `/api/shares/{id}/file/{side}` (Emergent object storage round-trip for shareable public viewer page), `/api/status`, `/api/health`.
- Replicate AI inpainting: direct client → api.replicate.com with the user's localStorage key; auto-fallback to browser inpainting if CORS/network blocks.
- Emergent object storage for share-page assets, MongoDB stores share records.

## User personas
- Content creator removing logos/watermarks from images & short clips
- Marketer/designer cleaning stock-media samples in batch

## Core requirements (all shipped)
- Drag & drop / file picker / URL input for image + video
- Watermark reference upload (optional) with single-frame and **multi-frame template-matched tracking** for video
- Smart detection (edge density grid + connected hotspots) + template matching when reference provided
- Manual bounding box drawing with drag-to-move and remove buttons
- Three removal methods: inpainting (browser patch-fill or Replicate fallback), masking (blur / pixelate / solid), crop & reframe
- Video: per-frame processing with MediaRecorder, progress UI (% / elapsed / ETA / fps), cancellable
- Server-side FFmpeg transcoding to MP4 / MOV / AVI (auto-applied when user picks those formats)
- Before/after slider for images, zoom controls, region overlay toggle
- Image download in original/JPG/PNG/WEBP
- Settings dialog: Replicate API key, default removal/format, processing quality, clear data
- Keyboard shortcuts: Space, Z, Esc
- **Batch upload + queue**: pick multiple files, auto-detect per item, process sequentially, download each
- **Share before/after** with public `/share/:id` viewer page, hosted on Emergent object storage. Includes "Made with ScrubMark" badge and a return CTA.

## What's been implemented
### 2026-02 initial release
- 3-pane control room UI (left sidebar / workspace / right panel) per design guidelines
- Full image + video pipelines (browser-side)
- Replicate AI integration with auto-fallback
- URL proxy backend route with 2 GB cap
- Settings dialog persisted to localStorage
- Keyboard shortcuts + box undo stack

### 2026-02 phase 2
- Server-side `/api/transcode` (FFmpeg) for strict MP4/MOV/AVI containers
- Multi-frame template-matched watermark tracker (`buildVideoTracker`) — 8 keyframe samples with linear interpolation for moving watermarks
- Batch upload + queue UI with per-item status, progress, and download
- Share dialog + Emergent object storage uploads + `/share/:id` public viewer page (image slider + video side-by-side)
- Clipboard fallback (execCommand textarea) for sandboxed/non-secure contexts
- SSRF guard on URL proxy

### 2026-02 phase 3
- **Auto-generated 1200×630 Open Graph composite** rendered with Pillow at share creation (uses ffmpeg's first frame for videos). Uploaded to object storage alongside the before/after.
- `/api/shares/:id/og.png` — public CDN-cached endpoint serving the composite.
- `/api/shares/:id/embed` — crawler-friendly HTML page with full `og:*` and `twitter:*` meta tags (uses `X-Forwarded-Host` so URLs resolve to the public origin). Humans get bounced to `/share/:id` via meta-refresh + JS. User-supplied titles are HTML-escaped to prevent injection.
- ShareDialog now displays the embed URL (the social-shareable one) along with an inline OG preview thumbnail; the "Open" button still navigates to the React viewer.

### 2026-02 phase 4
- **Per-share view analytics** — every fetch of `/api/shares/:id/embed` and `/api/shares/:id/og.png` `$inc`-s the `views` counter on the share record. `GET /api/shares/:id` returns the current count without incrementing.
- **View badge** on `/share/:id` (`share-views-badge`) — lime pulsing dot + "{N} view(s)" with proper singular/plural.
- Cache-Control on `og.png` reduced to 60 s so analytics remain useful without thrashing the backend.

## Prioritized backlog
- P2: Extract processCurrent/processImage/processVid/onProcessBatch into a `useProcessing` hook (App.js is ~830 lines)
- P2: Backend `requests` → `httpx.AsyncClient` for the transcode/storage proxies (event-loop friendliness)
- P2: Open Graph preview image for `/share/:id` so links unfurl nicely on social
- P3: Multi-user share history and "my shares" page
- P3: Streaming transcode (chunked upload) for files near the 500 MB cap

## Test status
- Backend pytest: 13/13 ✅
- Frontend end-to-end (iteration_3): all targeted regressions ✅

## Environment notes
- `EMERGENT_LLM_KEY` set in `backend/.env` — required for object storage init at startup
- `ffmpeg` binary installed via apt (Debian 5.1.8) — required for `/api/transcode`
