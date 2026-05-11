import React, { useCallback, useEffect, useRef, useState } from "react";
import "@/App.css";
import { Toaster, toast } from "sonner";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Share2 } from "lucide-react";
import { Button } from "./components/ui/button";
import Sidebar from "./components/Sidebar";
import PreviewCanvas from "./components/PreviewCanvas";
import RightPanel from "./components/RightPanel";
import SettingsDialog from "./components/SettingsDialog";
import BeforeAfterSlider from "./components/BeforeAfterSlider";
import ShareDialog from "./components/ShareDialog";
import BatchQueue from "./components/BatchQueue";
import SharePage from "./components/SharePage";
import {
    detectWatermarkRegions,
    templateMatch,
    browserInpaint,
    applyMask,
    cropCanvas,
    loadImageFromSrc,
    canvasFromImage,
} from "./lib/imageProcessing";
import { processVideo } from "./lib/videoProcessor";
import { inpaintWithReplicate, buildMaskDataUrl } from "./lib/replicate";
import { buildVideoTracker } from "./lib/tracker";
import { transcodeOnServer } from "./lib/api";

const DEFAULT_SETTINGS = {
    replicateKey: "",
    defaultRemoval: "masking",
    defaultFormat: "webm",
    quality: "balanced",
};

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

function loadSettings() {
    try {
        const raw = localStorage.getItem("scrubmark.settings");
        const stored = raw ? JSON.parse(raw) : {};
        const key = localStorage.getItem("scrubmark.replicateKey") || "";
        return { ...DEFAULT_SETTINGS, ...stored, replicateKey: key };
    } catch {
        return DEFAULT_SETTINGS;
    }
}

export default function App() {
    return (
        <BrowserRouter>
            <Routes>
                <Route path="/share/:id" element={<SharePage />} />
                <Route path="*" element={<Studio />} />
            </Routes>
        </BrowserRouter>
    );
}

function Studio() {
    /* Settings */
    const [settings, setSettingsState] = useState(loadSettings);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const setSettings = (s) => {
        setSettingsState(s);
        const { replicateKey, ...rest } = s;
        localStorage.setItem("scrubmark.settings", JSON.stringify(rest));
        if (replicateKey)
            localStorage.setItem("scrubmark.replicateKey", replicateKey);
        else localStorage.removeItem("scrubmark.replicateKey");
    };

    /* Media */
    const [mediaType, setMediaType] = useState(null); // 'image' | 'video'
    const [mediaSrc, setMediaSrc] = useState(null);
    const [mediaInfo, setMediaInfo] = useState({});
    const [wmRefSrc, setWmRefSrc] = useState(null);
    const videoRef = useRef(null);

    /* Detection / boxes */
    const [detectionMode, setDetectionMode] = useState("auto");
    const [boxes, setBoxes] = useState([]);
    const [detecting, setDetecting] = useState(false);
    const [cropBox, setCropBox] = useState(null);

    /* Removal */
    const [removalMethod, setRemovalMethod] = useState(settings.defaultRemoval);
    const [inpaintMethod, setInpaintMethod] = useState("browser");
    const [maskOpts, setMaskOpts] = useState({
        method: "blur",
        blur: 12,
        block: 10,
        color: "#000000",
        lockAspect: true,
    });

    /* Output */
    const [outputFormat, setOutputFormat] = useState(settings.defaultFormat);
    const [imageFormat, setImageFormat] = useState("original");
    const [zoom, setZoom] = useState(1);
    const [showOverlay, setShowOverlay] = useState(true);
    const [showCompare, setShowCompare] = useState(true);

    /* Processing */
    const [processing, setProcessing] = useState(false);
    const [progress, setProgress] = useState(null);
    const [processedBlob, setProcessedBlob] = useState(null);
    const [processedUrl, setProcessedUrl] = useState(null);
    const cancelRef = useRef(null);

    /* Share + batch + tracker */
    const [shareOpen, setShareOpen] = useState(false);
    const [trackWatermark, setTrackWatermark] = useState(false);
    const trackerRef = useRef(null);
    const [batch, setBatch] = useState([]); // [{id,name,kind,file,status,progress,blob,outName}]
    const [activeBatch, setActiveBatch] = useState(0);
    const undoRef = useRef([]); // box undo stack

    /* Sync settings -> defaults when loaded */
    useEffect(() => {
        setRemovalMethod(settings.defaultRemoval);
        setOutputFormat(settings.defaultFormat);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [settings.defaultRemoval, settings.defaultFormat]);

    /* When the user switches to crop after a previous run, drop back to the
     * raw canvas so the crop handles are reachable without a full reset. */
    useEffect(() => {
        if (removalMethod === "crop") setShowCompare(false);
    }, [removalMethod]);

    /* ---------------- Upload helpers ---------------- */

    const loadOne = useCallback((file) => {
        if (!file) return;
        if (file.size > 2 * 1024 * 1024 * 1024) {
            toast.error("File exceeds 2 GB. Refusing to load.");
            return;
        }
        const type = file.type.startsWith("video")
            ? "video"
            : file.type.startsWith("image")
              ? "image"
              : null;
        if (!type) {
            toast.error("Unsupported file format.");
            return;
        }
        const url = URL.createObjectURL(file);
        setMediaType(type);
        setMediaSrc(url);
        setMediaInfo({ size: file.size, name: file.name });
        setBoxes([]);
        setCropBox(null);
        setProcessedBlob(null);
        setProcessedUrl(null);
        trackerRef.current = null;
    }, []);

    /* Accepts a File or an Array<File>. >1 file → enters batch mode. */
    const loadFile = useCallback(
        (input) => {
            const files = Array.isArray(input) ? input : [input];
            const valid = files.filter(
                (f) =>
                    f &&
                    (f.type.startsWith("image") || f.type.startsWith("video")) &&
                    f.size <= 2 * 1024 * 1024 * 1024,
            );
            if (!valid.length) {
                toast.error("No supported files in selection.");
                return;
            }
            loadOne(valid[0]);
            if (valid.length === 1) {
                setBatch([]);
                setActiveBatch(0);
                toast.success(`${valid[0].type.split("/")[0].toUpperCase()} loaded`);
            } else {
                setBatch(
                    valid.map((f, i) => ({
                        id: `${Date.now()}-${i}`,
                        file: f,
                        name: f.name,
                        kind: f.type.startsWith("video") ? "video" : "image",
                        status: i === 0 ? "active" : "pending",
                        progress: null,
                        blob: null,
                    })),
                );
                setActiveBatch(0);
                toast.success(`${valid.length} files queued for batch`);
            }
        },
        [loadOne],
    );

    const loadUrl = useCallback(
        async (url) => {
            const u = (url || "").trim();
            if (!u) return;
            try {
                toast.info("Fetching URL…");
                const resp = await fetch(`${API}/url-proxy?u=${encodeURIComponent(u)}`);
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                const ct = resp.headers.get("content-type") || "";
                const blob = await resp.blob();
                if (blob.size > 2 * 1024 * 1024 * 1024) {
                    toast.error("Remote file exceeds 2 GB");
                    return;
                }
                const type = ct.startsWith("video")
                    ? "video"
                    : ct.startsWith("image")
                      ? "image"
                      : u.match(/\.(mp4|mov|webm|mkv|avi)(\?|$)/i)
                        ? "video"
                        : "image";
                const objUrl = URL.createObjectURL(blob);
                setMediaType(type);
                setMediaSrc(objUrl);
                setMediaInfo({ size: blob.size, name: u.split("/").pop() });
                setBoxes([]);
                setCropBox(null);
                setProcessedBlob(null);
                setProcessedUrl(null);
                toast.success("Remote media loaded");
            } catch (e) {
                toast.error(`Failed to load URL: ${e.message}`);
            }
        },
        [],
    );

    const loadWmRef = useCallback((file) => {
        if (!file) return;
        const url = URL.createObjectURL(file);
        setWmRefSrc(url);
        toast.success("Watermark reference set");
    }, []);

    /* ---------------- Detection ---------------- */

    const onMediaLoaded = useCallback(
        (info) => {
            setMediaInfo((prev) => ({ ...prev, ...info }));
            if (removalMethod === "crop" && info.w && info.h && !cropBox) {
                // initial crop box = 90% center
                const w = Math.floor(info.w * 0.9);
                const h = Math.floor(info.h * 0.9);
                setCropBox({
                    x: Math.floor((info.w - w) / 2),
                    y: Math.floor((info.h - h) / 2),
                    w,
                    h,
                });
            }
        },
        [removalMethod, cropBox],
    );

    useEffect(() => {
        if (removalMethod === "crop" && mediaInfo.w && !cropBox) {
            const w = Math.floor(mediaInfo.w * 0.9);
            const h = Math.floor(mediaInfo.h * 0.9);
            setCropBox({
                x: Math.floor((mediaInfo.w - w) / 2),
                y: Math.floor((mediaInfo.h - h) / 2),
                w,
                h,
            });
        }
    }, [removalMethod, mediaInfo, cropBox]);

    const autoDetect = useCallback(async () => {
        if (!mediaSrc || !mediaInfo.w) {
            toast.error("Load media first.");
            return;
        }
        setDetecting(true);
        try {
            // get frame canvas
            let frameCanvas;
            if (mediaType === "image") {
                const img = await loadImageFromSrc(mediaSrc);
                frameCanvas = canvasFromImage(img);
            } else {
                const v = videoRef.current;
                if (!v) throw new Error("Video not ready");
                frameCanvas = document.createElement("canvas");
                frameCanvas.width = v.videoWidth;
                frameCanvas.height = v.videoHeight;
                frameCanvas.getContext("2d").drawImage(v, 0, 0);
            }
            let found = [];
            if (wmRefSrc) {
                const ref = await loadImageFromSrc(wmRefSrc);
                const refCanvas = canvasFromImage(ref);
                found = templateMatch(frameCanvas, refCanvas, { maxRegions: 1 });
            }
            if (!found.length) {
                found = detectWatermarkRegions(frameCanvas, 3);
            }
            if (!found.length) {
                toast.warning(
                    "No watermark detected. Switch to Manual selection and draw a box.",
                );
            } else {
                setBoxes(found);
                toast.success(`${found.length} region(s) found`);
            }
        } catch (e) {
            toast.error(`Detection failed: ${e.message}`);
        } finally {
            setDetecting(false);
        }
    }, [mediaSrc, mediaInfo.w, mediaType, wmRefSrc]);

    /* ---------------- Processing ---------------- */

    const applyToCanvas = useCallback(
        (canvas, useBoxes) => {
            if (removalMethod === "inpainting") {
                browserInpaint(canvas, useBoxes, settings.quality);
            } else if (removalMethod === "masking") {
                applyMask(canvas, useBoxes, maskOpts);
            }
            return canvas;
        },
        [removalMethod, settings.quality, maskOpts],
    );

    const processImage = useCallback(async () => {
        const img = await loadImageFromSrc(mediaSrc);
        const canvas = canvasFromImage(img);

        if (removalMethod === "crop") {
            const cropped = cropCanvas(canvas, cropBox);
            return await canvasToBlob(cropped, imageFormat);
        }

        // Optional Replicate inpaint
        if (removalMethod === "inpainting" && inpaintMethod === "replicate") {
            try {
                const maskUrl = buildMaskDataUrl(canvas.width, canvas.height, boxes);
                const outUrl = await inpaintWithReplicate({
                    imageDataUrl: canvas.toDataURL("image/png"),
                    maskDataUrl: maskUrl,
                });
                const resp = await fetch(outUrl);
                return await resp.blob();
            } catch (e) {
                toast.warning(`Replicate failed — using browser inpaint. (${e.message})`);
                browserInpaint(canvas, boxes, settings.quality);
                return await canvasToBlob(canvas, imageFormat);
            }
        }

        applyToCanvas(canvas, boxes);
        return await canvasToBlob(canvas, imageFormat);
    }, [
        mediaSrc,
        removalMethod,
        cropBox,
        imageFormat,
        inpaintMethod,
        boxes,
        settings.quality,
        applyToCanvas,
    ]);

    const processVid = useCallback(async () => {
        const v = videoRef.current;
        if (!v) throw new Error("Video not ready");
        if (v.duration > 30 * 60) {
            toast.info(
                "Large video detected. Processing may take significant time.",
            );
        }
        const controller = new AbortController();
        cancelRef.current = controller;
        const useBoxes = boxes;

        // Optional: build a multi-frame tracker for moving watermarks
        let tracker = trackerRef.current;
        if (trackWatermark && wmRefSrc && !tracker) {
            try {
                toast.message("Sampling frames to track watermark…");
                const refImg = await loadImageFromSrc(wmRefSrc);
                const refCanvas = canvasFromImage(refImg);
                tracker = await buildVideoTracker({
                    videoEl: v,
                    templateCanvas: refCanvas,
                    samples: 8,
                });
                trackerRef.current = tracker;
                if (tracker) {
                    toast.success(
                        `Tracker built (${tracker.samples.length} keyframes)`,
                    );
                }
            } catch (e) {
                toast.warning(`Tracker failed: ${e.message}`);
            }
        }

        const applyFrame = (ctx, canvas) => {
            const activeBoxes = tracker
                ? tracker.getBoxAt(v.currentTime)
                : useBoxes;
            if (removalMethod === "crop") {
                ctx.save();
                ctx.fillStyle = "#000";
                ctx.beginPath();
                ctx.rect(0, 0, canvas.width, canvas.height);
                if (cropBox)
                    ctx.rect(cropBox.x, cropBox.y, cropBox.w, cropBox.h);
                ctx.fill("evenodd");
                ctx.restore();
            } else if (removalMethod === "masking") {
                applyMask(canvas, activeBoxes, maskOpts);
            } else if (removalMethod === "inpainting") {
                browserInpaint(canvas, activeBoxes, "fast");
            }
        };

        const { blob } = await processVideo({
            videoEl: v,
            applyFrame,
            format: outputFormat,
            quality: settings.quality,
            onProgress: setProgress,
            signal: controller.signal,
        });

        // Server-side transcode if user asked for MP4 / MOV / AVI and the
        // browser produced WEBM.
        const wantsContainer = ["mp4", "mov", "avi"].includes(outputFormat);
        const browserIsWebm = blob.type.includes("webm");
        if (wantsContainer && browserIsWebm) {
            try {
                toast.message(`Transcoding to ${outputFormat.toUpperCase()}…`);
                const out = await transcodeOnServer(
                    blob,
                    outputFormat,
                    settings.quality,
                );
                return out;
            } catch (e) {
                toast.warning(
                    `Server transcode failed — keeping WEBM. (${e.message})`,
                );
            }
        }
        return blob;
    }, [
        boxes,
        removalMethod,
        cropBox,
        outputFormat,
        settings.quality,
        maskOpts,
        trackWatermark,
        wmRefSrc,
    ]);

    const onCancel = useCallback(() => {
        cancelRef.current?.abort();
        toast.info("Cancelled");
    }, []);

    /* Reset tracker when watermark reference or active media changes */
    useEffect(() => {
        trackerRef.current = null;
    }, [wmRefSrc, mediaSrc]);

    /* Single-item processing wrapper used by both single + batch flows */
    const processCurrent = useCallback(async () => {
        const blob =
            mediaType === "image" ? await processImage() : await processVid();
        const url = URL.createObjectURL(blob);
        if (processedUrl) URL.revokeObjectURL(processedUrl);
        setProcessedBlob(blob);
        setProcessedUrl(url);
        return blob;
    }, [mediaType, processImage, processVid, processedUrl]);

    /* Batch processing — auto-detects watermark per file then applies the
     * currently selected removal method. Manual boxes are NOT carried across
     * items because they don't make sense for different images. */
    const onProcessBatch = useCallback(async () => {
        if (batch.length < 2) return;
        setProcessing(true);
        try {
            for (let i = 0; i < batch.length; i++) {
                setActiveBatch(i);
                setBatch((cur) =>
                    cur.map((it, j) =>
                        j === i ? { ...it, status: "processing" } : it,
                    ),
                );
                const item = batch[i];
                loadOne(item.file);
                await new Promise((r) => setTimeout(r, 600));
                try {
                    let detected = [];
                    if (item.kind === "image") {
                        const img = await loadImageFromSrc(
                            URL.createObjectURL(item.file),
                        );
                        const c = canvasFromImage(img);
                        if (wmRefSrc) {
                            const ref = await loadImageFromSrc(wmRefSrc);
                            detected = templateMatch(c, canvasFromImage(ref), {
                                maxRegions: 1,
                            });
                        }
                        if (!detected.length)
                            detected = detectWatermarkRegions(c, 3);
                    }
                    setBoxes(detected);
                    setProgress({ ratio: 0, elapsed: 0, eta: 0, fps: 0 });
                    const blob = await processCurrent();
                    setBatch((cur) =>
                        cur.map((it, j) =>
                            j === i
                                ? {
                                      ...it,
                                      status: "done",
                                      blob,
                                  }
                                : it,
                        ),
                    );
                } catch (e) {
                    setBatch((cur) =>
                        cur.map((it, j) =>
                            j === i
                                ? { ...it, status: "error", error: e.message }
                                : it,
                        ),
                    );
                }
            }
            toast.success("Batch complete");
        } finally {
            setProcessing(false);
        }
    }, [batch, loadOne, processCurrent, wmRefSrc]);

    const onProcess = useCallback(async () => {
        if (batch.length > 1) {
            await onProcessBatch();
            return;
        }
        if (!mediaSrc) return;
        if (removalMethod !== "crop" && boxes.length === 0) {
            toast.error("No regions selected.");
            return;
        }
        setProcessing(true);
        setProgress({ ratio: 0, elapsed: 0, eta: 0, fps: 0 });
        try {
            await processCurrent();
            toast.success("Processing complete");
        } catch (e) {
            if (e.message !== "Cancelled") toast.error(`Failed: ${e.message}`);
        } finally {
            setProcessing(false);
            cancelRef.current = null;
        }
    }, [
        batch.length,
        onProcessBatch,
        mediaSrc,
        boxes,
        removalMethod,
        processCurrent,
    ]);

    const onBatchRemove = (i) =>
        setBatch((cur) => cur.filter((_, j) => j !== i));

    const onBatchDownload = (i) => {
        const item = batch[i];
        if (!item?.blob) return;
        const url = URL.createObjectURL(item.blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = item.name.replace(/(\.[^.]+)$/, ".scrubmark$1");
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const onDownload = useCallback(() => {
        if (!processedBlob) return;
        const name = mediaInfo.name?.replace(/\.[^.]+$/, "") || "output";
        let ext = "bin";
        if (mediaType === "image") {
            if (imageFormat === "original")
                ext = (mediaInfo.name?.split(".").pop() || "png").toLowerCase();
            else ext = imageFormat;
        } else {
            ext = processedBlob.type.includes("mp4") ? "mp4" : "webm";
        }
        const a = document.createElement("a");
        a.href = processedUrl;
        a.download = `${name}.scrubmark.${ext}`;
        a.click();
    }, [processedBlob, processedUrl, mediaInfo, mediaType, imageFormat]);

    const onReset = useCallback(() => {
        if (processedUrl) URL.revokeObjectURL(processedUrl);
        if (mediaSrc && mediaSrc.startsWith("blob:")) URL.revokeObjectURL(mediaSrc);
        setMediaType(null);
        setMediaSrc(null);
        setMediaInfo({});
        setBoxes([]);
        setCropBox(null);
        setProcessedBlob(null);
        setProcessedUrl(null);
        setProgress(null);
        setWmRefSrc(null);
        setBatch([]);
        setActiveBatch(0);
        trackerRef.current = null;
    }, [mediaSrc, processedUrl]);

    /* ---------------- Box undo (Z key) ---------------- */
    useEffect(() => {
        undoRef.current = [...undoRef.current, boxes];
        if (undoRef.current.length > 30) undoRef.current.shift();
    }, [boxes]);

    /* ---------------- Keyboard shortcuts ---------------- */
    useEffect(() => {
        const onKey = (e) => {
            const tag = (e.target.tagName || "").toLowerCase();
            if (tag === "input" || tag === "textarea") return;
            if (e.code === "Space") {
                if (videoRef.current && mediaType === "video") {
                    e.preventDefault();
                    videoRef.current.paused
                        ? videoRef.current.play()
                        : videoRef.current.pause();
                }
            } else if (e.key === "z" || e.key === "Z") {
                const stack = undoRef.current;
                if (stack.length > 1) {
                    stack.pop();
                    setBoxes(stack[stack.length - 1]);
                    toast.message("Undo");
                }
            } else if (e.key === "Escape") {
                if (processing) onCancel();
                else if (settingsOpen) setSettingsOpen(false);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [mediaType, processing, settingsOpen, onCancel]);

    const canProcess =
        !!mediaSrc &&
        (batch.length > 1 ||
            (removalMethod === "crop" && cropBox) ||
            boxes.length > 0);

    const showBA =
        showCompare &&
        processedBlob &&
        mediaType === "image" &&
        mediaSrc &&
        processedUrl;

    return (
        <div className="App">
            <Toaster
                theme="dark"
                position="bottom-right"
                toastOptions={{
                    style: {
                        background: "#161b22",
                        border: "1px solid #30363d",
                        color: "#fff",
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: "12px",
                    },
                }}
            />
            <div className="flex h-screen w-full bg-[#0d1117] text-white overflow-hidden">
                <Sidebar
                    onFileUpload={loadFile}
                    onUrlLoad={loadUrl}
                    onWmRefUpload={loadWmRef}
                    wmRefSrc={wmRefSrc}
                    detectionMode={detectionMode}
                    setDetectionMode={setDetectionMode}
                    onAutoDetect={autoDetect}
                    removalMethod={removalMethod}
                    setRemovalMethod={setRemovalMethod}
                    maskOpts={maskOpts}
                    setMaskOpts={setMaskOpts}
                    inpaintMethod={inpaintMethod}
                    setInpaintMethod={setInpaintMethod}
                    detecting={detecting}
                    boxesCount={boxes.length}
                    mediaType={mediaType}
                />

                <main
                    className="flex-1 flex flex-col relative bg-[#0d1117] noise-bg overflow-hidden"
                    data-testid="workspace"
                >
                    <header className="h-12 border-b border-[#30363d] flex items-center justify-between px-4 relative z-10">
                        <div className="flex items-center gap-3">
                            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#8b949e]">
                                Workspace
                            </span>
                            {mediaInfo.name && (
                                <span className="font-mono text-xs text-[#c9d1d9] truncate max-w-[400px]">
                                    {mediaInfo.name}
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-3 font-mono text-[10px] tracking-wider text-[#8b949e]">
                            {processedBlob && (
                                <Button
                                    size="sm"
                                    className="h-7 px-3 bg-[#00d4ff] text-black hover:brightness-110 font-semibold"
                                    onClick={() => setShareOpen(true)}
                                    data-testid="btn-share"
                                >
                                    <Share2 size={12} className="mr-1" /> Share
                                </Button>
                            )}
                            <span>SPACE play/pause</span>
                            <span className="text-[#30363d]">·</span>
                            <span>Z undo</span>
                            <span className="text-[#30363d]">·</span>
                            <span>ESC cancel</span>
                        </div>
                    </header>

                    <BatchQueue
                        items={batch}
                        activeIndex={activeBatch}
                        onRemove={onBatchRemove}
                        onDownload={onBatchDownload}
                    />

                    <div className="flex-1 relative overflow-hidden">
                        {showBA ? (
                            <div className="h-full w-full flex items-center justify-center relative z-10 p-6">
                                <BeforeAfterSlider
                                    beforeSrc={mediaSrc}
                                    afterSrc={processedUrl}
                                />
                            </div>
                        ) : (
                            <PreviewCanvas
                                mediaType={mediaType}
                                mediaSrc={mediaSrc}
                                videoRef={videoRef}
                                boxes={boxes}
                                setBoxes={setBoxes}
                                detectionMode={detectionMode}
                                zoom={zoom}
                                showOverlay={showOverlay}
                                onMediaLoaded={onMediaLoaded}
                                cropBox={cropBox}
                                setCropBox={setCropBox}
                                removalMethod={removalMethod}
                            />
                        )}
                    </div>
                </main>

                <RightPanel
                    mediaType={mediaType}
                    mediaInfo={mediaInfo}
                    processedBlob={processedBlob}
                    processing={processing}
                    progress={progress}
                    canProcess={canProcess}
                    onProcess={onProcess}
                    onCancel={onCancel}
                    onDownload={onDownload}
                    onReset={onReset}
                    outputFormat={outputFormat}
                    setOutputFormat={setOutputFormat}
                    imageFormat={imageFormat}
                    setImageFormat={setImageFormat}
                    zoom={zoom}
                    setZoom={setZoom}
                    showOverlay={showOverlay}
                    setShowOverlay={setShowOverlay}
                    showCompare={showCompare}
                    setShowCompare={setShowCompare}
                    onOpenSettings={() => setSettingsOpen(true)}
                />
            </div>

            <SettingsDialog
                open={settingsOpen}
                onOpenChange={setSettingsOpen}
                settings={settings}
                setSettings={setSettings}
            />

            <ShareDialog
                open={shareOpen}
                onOpenChange={setShareOpen}
                beforeSrc={mediaSrc}
                afterBlob={processedBlob}
                mediaKind={mediaType || "image"}
            />
        </div>
    );
}

async function canvasToBlob(canvas, format) {
    let mime = "image/png";
    if (format === "jpg") mime = "image/jpeg";
    else if (format === "webp") mime = "image/webp";
    else if (format === "png") mime = "image/png";
    return new Promise((resolve) => canvas.toBlob(resolve, mime, 0.95));
}
