/**
 * Multi-frame watermark tracker. Samples the video at evenly spaced times,
 * runs template matching against a reference image at each sample, and
 * exposes a getter that interpolates the box position for any video time.
 */
import { templateMatch } from "./imageProcessing";

export async function buildVideoTracker({
    videoEl,
    templateCanvas,
    samples = 8,
    onProgress,
}) {
    const duration = videoEl.duration || 0;
    if (!duration || !templateCanvas) return null;
    const w = videoEl.videoWidth;
    const h = videoEl.videoHeight;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");

    const pts = [];
    const wasPaused = videoEl.paused;
    videoEl.pause();

    for (let i = 0; i < samples; i++) {
        const t = (i / Math.max(1, samples - 1)) * duration;
        await seekTo(videoEl, t);
        ctx.drawImage(videoEl, 0, 0, w, h);
        const matches = templateMatch(canvas, templateCanvas, { maxRegions: 1 });
        if (matches.length) {
            pts.push({ t, ...matches[0] });
        }
        onProgress?.((i + 1) / samples);
    }
    if (!wasPaused) videoEl.play();

    if (!pts.length) return null;

    return {
        samples: pts,
        getBoxAt(time) {
            if (pts.length === 1) return [{ ...pts[0] }];
            // Find surrounding samples and lerp
            let a = pts[0];
            let b = pts[pts.length - 1];
            for (let i = 0; i < pts.length - 1; i++) {
                if (time >= pts[i].t && time <= pts[i + 1].t) {
                    a = pts[i];
                    b = pts[i + 1];
                    break;
                }
            }
            const span = b.t - a.t;
            const k = span > 0 ? (time - a.t) / span : 0;
            return [
                {
                    x: a.x + (b.x - a.x) * k,
                    y: a.y + (b.y - a.y) * k,
                    w: a.w + (b.w - a.w) * k,
                    h: a.h + (b.h - a.h) * k,
                    confidence: Math.min(a.confidence, b.confidence),
                },
            ];
        },
    };
}

function seekTo(videoEl, t) {
    return new Promise((resolve) => {
        const handler = () => {
            videoEl.removeEventListener("seeked", handler);
            resolve();
        };
        videoEl.addEventListener("seeked", handler);
        try {
            videoEl.currentTime = Math.max(0, Math.min(videoEl.duration - 0.01, t));
        } catch {
            resolve();
        }
    });
}
