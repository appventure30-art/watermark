/**
 * Browser video processor — uses an HTMLVideoElement decoded into a canvas
 * frame by frame, applies the supplied transform, captures the canvas via
 * MediaRecorder and outputs a blob.
 *
 * Why not FFmpeg.wasm: it requires SharedArrayBuffer and COOP/COEP headers
 * that are not available in the preview environment. MediaRecorder works
 * universally in modern browsers and produces sensible quality.
 */

const MIME_MAP = {
    webm: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'],
    mp4: ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'],
    mov: ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'],
    avi: ['video/webm'],
};

export function pickMime(format) {
    const candidates = MIME_MAP[format] || MIME_MAP.webm;
    for (const m of candidates) {
        if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) {
            return { mime: m, ext: m.includes("mp4") ? "mp4" : "webm" };
        }
    }
    return { mime: "video/webm", ext: "webm" };
}

export async function processVideo({
    videoEl,
    applyFrame,
    format = "webm",
    quality = "balanced",
    onProgress,
    signal,
}) {
    if (!videoEl || videoEl.readyState < 2) {
        throw new Error("Video not ready");
    }
    const width = videoEl.videoWidth;
    const height = videoEl.videoHeight;
    const duration = videoEl.duration || 0;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");

    const fps = 30;
    const bitrate =
        quality === "best" ? 8_000_000 : quality === "fast" ? 2_500_000 : 5_000_000;
    const { mime, ext } = pickMime(format);

    const stream = canvas.captureStream(fps);

    // Try to bring audio along — capture from the source video element.
    try {
        if (videoEl.captureStream) {
            const srcStream = videoEl.captureStream();
            srcStream.getAudioTracks().forEach((t) => stream.addTrack(t));
        }
    } catch {
        /* audio unavailable, video-only is fine */
    }

    const recorder = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: bitrate,
    });
    const chunks = [];
    recorder.ondataavailable = (e) => {
        if (e.data && e.data.size) chunks.push(e.data);
    };
    const finished = new Promise((resolve) => {
        recorder.onstop = () => resolve();
    });

    const startTime = performance.now();
    let cancelled = false;
    if (signal) {
        signal.addEventListener("abort", () => {
            cancelled = true;
            try {
                recorder.stop();
                videoEl.pause();
            } catch {}
        });
    }

    recorder.start(250);

    videoEl.currentTime = 0;
    videoEl.muted = true;
    await videoEl.play();

    let lastReport = 0;
    const drawLoop = () => {
        if (cancelled) return;
        ctx.drawImage(videoEl, 0, 0, width, height);
        applyFrame(ctx, canvas);
        const now = performance.now();
        if (onProgress && now - lastReport > 250) {
            lastReport = now;
            const elapsed = (now - startTime) / 1000;
            const t = videoEl.currentTime;
            const ratio = duration ? Math.min(1, t / duration) : 0;
            const fpsActual = ratio > 0 ? (ratio * duration * fps) / elapsed : 0;
            const eta = ratio > 0 ? elapsed / ratio - elapsed : 0;
            onProgress({
                currentTime: t,
                duration,
                ratio,
                elapsed,
                eta,
                fps: fpsActual,
            });
        }
        if (videoEl.ended || videoEl.paused) {
            try {
                recorder.stop();
            } catch {}
            return;
        }
        requestAnimationFrame(drawLoop);
    };
    requestAnimationFrame(drawLoop);

    await finished;
    if (cancelled) throw new Error("Cancelled");
    const blob = new Blob(chunks, { type: mime });
    return { blob, ext, mime };
}
