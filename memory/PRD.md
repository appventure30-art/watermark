# ScrubMark — Watermark Remover (PRD)

## Original problem statement
Build a complete, production-ready Watermark Remover web application for images and videos with three removal methods (AI inpainting, visual masking, crop & reframe), smart auto-detection, manual selection, URL inputs, watermark reference matching, video processing with progress UI, before/after comparison, settings panel with Replicate API key, keyboard shortcuts.

## Architecture
- React (CRA + Craco) frontend, FastAPI backend, MongoDB.
- Frontend does 100% of media processing client-side using Canvas API + MediaRecorder (no FFmpeg.wasm because COOP/COEP headers unavailable in preview env; MediaRecorder is universal).
- Backend exposes `/api/url-proxy` to fetch remote URLs (CORS workaround), plus status/health endpoints.
- Replicate AI inpainting is a direct client → api.replicate.com call using the user's API key from localStorage. If CORS/network blocks, browser inpainting is used automatically.

## User personas
- Content creator removing logos/watermarks from images & short clips
- Marketer/designer cleaning stock-media samples

## Core requirements
- Drag & drop / file picker / URL input for image + video
- Watermark reference upload (optional)
- Smart detection (edge density grid + connected hotspots) + template matching when ref provided
- Manual bounding box drawing
- Three removal methods: inpainting (browser patch-fill or Replicate), masking (blur / pixelate / solid), crop & reframe
- Video: per-frame processing with MediaRecorder, progress UI (% / elapsed / ETA / fps), cancellable
- Before/after slider for images, zoom controls, region overlay toggle
- Image download in original/JPG/PNG/WEBP; video output in MP4/WEBM/MOV/AVI (MediaRecorder picks best supported codec)
- Settings dialog: Replicate API key, default removal/format, processing quality, clear data
- Keyboard shortcuts: Space, Z, Esc

## What's been implemented (2026-02 initial release)
- All UI panels with full design-guideline styling (dark navy + lime accents, mono font, noise texture, dashed marching-ants boxes, glowing slider handle, shimmer progress bar)
- Full image pipeline: upload → detect/draw → mask/inpaint/crop → before/after slider → download
- Full video pipeline: upload → detect/draw → frame loop with MediaRecorder → progress UI → download
- Replicate AI integration via direct fetch, with automatic fallback to browser inpainting on error
- URL proxy backend route with 2GB cap
- Settings dialog persisted to localStorage
- Keyboard shortcuts
- Box undo stack

## Prioritized backlog
- P1: Optional FFmpeg.wasm path for stricter format compliance (when COOP/COEP available)
- P1: Multi-frame template matching for moving watermarks
- P2: Batch processing
- P2: History / sessions stored in MongoDB
