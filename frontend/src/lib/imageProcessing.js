/**
 * Image processing utilities — runs entirely in browser using Canvas API.
 * Provides: smart watermark detection, template matching, browser inpainting,
 * blur / pixelate / solid color masking.
 */

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export function imageDataFromCanvas(canvas) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

export function loadImageFromSrc(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = (e) => reject(e);
        img.src = src;
    });
}

export function canvasFromImage(img) {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth || img.videoWidth || img.width;
    c.height = img.naturalHeight || img.videoHeight || img.height;
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c;
}

/* ------------------------------------------------------------------ */
/* Smart auto-detection — finds regions with high edge density that    */
/* sit on top of relatively uniform surroundings. Heuristic only.      */
/* ------------------------------------------------------------------ */

export function detectWatermarkRegions(canvas, maxRegions = 3) {
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const img = ctx.getImageData(0, 0, w, h);
    const data = img.data;

    // Step 1: gray + simple sobel-ish edge magnitude grid downsampled
    const gridSize = 32; // grid cell side
    const gx = Math.floor(w / gridSize);
    const gy = Math.floor(h / gridSize);
    const grid = new Float32Array(gx * gy);
    const luma = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
        const r = data[i * 4],
            g = data[i * 4 + 1],
            b = data[i * 4 + 2];
        luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    }
    for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
            const i = y * w + x;
            const dx = luma[i + 1] - luma[i - 1];
            const dy = luma[i + w] - luma[i - w];
            const mag = Math.abs(dx) + Math.abs(dy);
            if (mag > 40) {
                const cx = Math.min(gx - 1, Math.floor(x / gridSize));
                const cy = Math.min(gy - 1, Math.floor(y / gridSize));
                grid[cy * gx + cx] += 1;
            }
        }
    }

    // Step 2: find connected hotspots above threshold using flood fill
    const cellArea = gridSize * gridSize;
    const thresh = cellArea * 0.05; // 5% edge density
    const visited = new Uint8Array(gx * gy);
    const regions = [];

    for (let cy = 0; cy < gy; cy++) {
        for (let cx = 0; cx < gx; cx++) {
            const idx = cy * gx + cx;
            if (visited[idx] || grid[idx] < thresh) continue;
            // BFS
            const stack = [[cx, cy]];
            let minX = cx,
                maxX = cx,
                minY = cy,
                maxY = cy;
            let total = 0;
            while (stack.length) {
                const [x, y] = stack.pop();
                const j = y * gx + x;
                if (x < 0 || y < 0 || x >= gx || y >= gy) continue;
                if (visited[j]) continue;
                if (grid[j] < thresh) continue;
                visited[j] = 1;
                total += grid[j];
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
                stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
            }
            const bw = (maxX - minX + 1) * gridSize;
            const bh = (maxY - minY + 1) * gridSize;
            const area = bw * bh;
            if (area < 0.0005 * w * h || area > 0.4 * w * h) continue;
            // confidence: density normalized
            const density = total / ((maxX - minX + 1) * (maxY - minY + 1) * cellArea);
            const confidence = Math.max(
                0.55,
                Math.min(0.97, 0.55 + density * 4)
            );
            regions.push({
                x: minX * gridSize,
                y: minY * gridSize,
                w: bw,
                h: bh,
                confidence,
            });
        }
    }

    regions.sort((a, b) => b.confidence - a.confidence);
    // padding & clamp
    return regions.slice(0, maxRegions).map((r) => {
        const pad = 6;
        const x = Math.max(0, r.x - pad);
        const y = Math.max(0, r.y - pad);
        const ww = Math.min(w - x, r.w + pad * 2);
        const hh = Math.min(h - y, r.h + pad * 2);
        return { x, y, w: ww, h: hh, confidence: r.confidence };
    });
}

/* ------------------------------------------------------------------ */
/* Template matching — finds the watermark reference inside main image  */
/* using normalized cross-correlation on downsampled luma.             */
/* ------------------------------------------------------------------ */

export function templateMatch(sourceCanvas, templateCanvas, options = {}) {
    const maxRegions = options.maxRegions || 1;
    const downscale = 4;
    const src = downscaledLuma(sourceCanvas, downscale);
    const tpl = downscaledLuma(templateCanvas, downscale);
    if (!tpl.w || !tpl.h) return [];

    let best = { score: -Infinity, x: 0, y: 0 };
    const tplMean = mean(tpl.data);

    for (let y = 0; y <= src.h - tpl.h; y += 2) {
        for (let x = 0; x <= src.w - tpl.w; x += 2) {
            let num = 0,
                d1 = 0,
                d2 = 0;
            let sum = 0;
            for (let ty = 0; ty < tpl.h; ty += 2) {
                for (let tx = 0; tx < tpl.w; tx += 2) {
                    const sIdx = (y + ty) * src.w + (x + tx);
                    sum += src.data[sIdx];
                }
            }
            const srcMean = sum / ((tpl.w * tpl.h) / 4);
            for (let ty = 0; ty < tpl.h; ty += 2) {
                for (let tx = 0; tx < tpl.w; tx += 2) {
                    const sIdx = (y + ty) * src.w + (x + tx);
                    const tIdx = ty * tpl.w + tx;
                    const a = src.data[sIdx] - srcMean;
                    const b = tpl.data[tIdx] - tplMean;
                    num += a * b;
                    d1 += a * a;
                    d2 += b * b;
                }
            }
            const denom = Math.sqrt(d1 * d2) + 1e-6;
            const score = num / denom;
            if (score > best.score) best = { score, x, y };
        }
    }

    const confidence = Math.max(0, Math.min(0.99, (best.score + 1) / 2));
    if (confidence < 0.5) return [];
    return [
        {
            x: best.x * downscale,
            y: best.y * downscale,
            w: templateCanvas.width,
            h: templateCanvas.height,
            confidence,
        },
    ].slice(0, maxRegions);
}

function downscaledLuma(canvas, factor) {
    const w = Math.max(1, Math.floor(canvas.width / factor));
    const h = Math.max(1, Math.floor(canvas.height / factor));
    const off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    off.getContext("2d").drawImage(canvas, 0, 0, w, h);
    const id = off.getContext("2d").getImageData(0, 0, w, h);
    const out = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
        const r = id.data[i * 4],
            g = id.data[i * 4 + 1],
            b = id.data[i * 4 + 2];
        out[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    }
    return { data: out, w, h };
}

function mean(arr) {
    let s = 0;
    for (let i = 0; i < arr.length; i++) s += arr[i];
    return s / arr.length;
}

/* ------------------------------------------------------------------ */
/* Removal methods                                                     */
/* ------------------------------------------------------------------ */

/**
 * Browser inpainting using border-sample patch fill + Gaussian blur.
 * Not deep-learning but produces a believable smudge that hides the watermark.
 */
export function browserInpaint(canvas, boxes, quality = "balanced") {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const iterations = quality === "best" ? 6 : quality === "fast" ? 2 : 4;

    boxes.forEach((box) => {
        const { x, y, w, h } = clamp(box, canvas);
        if (w < 2 || h < 2) return;

        // Step 1: paint the box with a smooth gradient sampled from the four
        // edges so the seed isn't a flat solid colour.
        const border = sampleBorder(ctx, x, y, w, h);
        ctx.save();
        const grad = ctx.createLinearGradient(x, y, x + w, y + h);
        grad.addColorStop(0, border.topLeft);
        grad.addColorStop(0.5, border.center);
        grad.addColorStop(1, border.bottomRight);
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, w, h);
        ctx.restore();

        // Step 2: iteratively pull in surrounding pixels via blurred copies
        // of the surrounding region drawn back over the box. Acts as a poor
        // man's diffusion inpaint.
        for (let i = 0; i < iterations; i++) {
            const pad = Math.max(8, Math.floor(Math.min(w, h) * 0.3));
            const sx = Math.max(0, x - pad);
            const sy = Math.max(0, y - pad);
            const sw = Math.min(canvas.width - sx, w + pad * 2);
            const sh = Math.min(canvas.height - sy, h + pad * 2);
            const off = document.createElement("canvas");
            off.width = sw;
            off.height = sh;
            const octx = off.getContext("2d");
            octx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
            octx.filter = `blur(${4 + i * 3}px)`;
            octx.drawImage(off, 0, 0);
            ctx.save();
            ctx.beginPath();
            ctx.rect(x, y, w, h);
            ctx.clip();
            ctx.drawImage(off, sx, sy);
            ctx.restore();
        }
    });
}

function sampleBorder(ctx, x, y, w, h) {
    const get = (ix, iy) => {
        try {
            const d = ctx.getImageData(ix, iy, 1, 1).data;
            return [d[0], d[1], d[2]];
        } catch {
            return [128, 128, 128];
        }
    };
    const tl = get(x - 1, y - 1);
    const tr = get(x + w, y - 1);
    const bl = get(x - 1, y + h);
    const br = get(x + w, y + h);
    const c = [
        (tl[0] + tr[0] + bl[0] + br[0]) / 4,
        (tl[1] + tr[1] + bl[1] + br[1]) / 4,
        (tl[2] + tr[2] + bl[2] + br[2]) / 4,
    ];
    return {
        topLeft: `rgb(${tl.join(",")})`,
        center: `rgb(${c.map((v) => v | 0).join(",")})`,
        bottomRight: `rgb(${br.join(",")})`,
    };
}

export function applyMask(canvas, boxes, opts) {
    const ctx = canvas.getContext("2d");
    boxes.forEach((box) => {
        const { x, y, w, h } = clamp(box, canvas);
        if (w < 1 || h < 1) return;
        if (opts.method === "solid") {
            ctx.save();
            ctx.fillStyle = opts.color || "#000000";
            ctx.fillRect(x, y, w, h);
            ctx.restore();
        } else if (opts.method === "blur") {
            const off = document.createElement("canvas");
            off.width = w;
            off.height = h;
            const octx = off.getContext("2d");
            octx.filter = `blur(${opts.blur || 12}px)`;
            octx.drawImage(canvas, x, y, w, h, 0, 0, w, h);
            ctx.drawImage(off, x, y);
        } else if (opts.method === "pixelate") {
            const block = Math.max(2, opts.block || 10);
            const tw = Math.max(1, Math.floor(w / block));
            const th = Math.max(1, Math.floor(h / block));
            const off = document.createElement("canvas");
            off.width = tw;
            off.height = th;
            const octx = off.getContext("2d");
            octx.imageSmoothingEnabled = false;
            octx.drawImage(canvas, x, y, w, h, 0, 0, tw, th);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(off, 0, 0, tw, th, x, y, w, h);
            ctx.imageSmoothingEnabled = true;
        }
    });
}

export function cropCanvas(canvas, cropBox) {
    const { x, y, w, h } = cropBox;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    c.getContext("2d").drawImage(canvas, x, y, w, h, 0, 0, w, h);
    return c;
}

function clamp(box, canvas) {
    const x = Math.max(0, Math.floor(box.x));
    const y = Math.max(0, Math.floor(box.y));
    const w = Math.floor(Math.min(canvas.width - x, box.w));
    const h = Math.floor(Math.min(canvas.height - y, box.h));
    return { x, y, w, h };
}
