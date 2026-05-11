import React, { useEffect, useRef, useState } from "react";

/**
 * Preview canvas: renders the current source (image or video frame) onto a
 * canvas, supports zoom, lets the user draw / move bounding boxes overlaid
 * on top of the media. Box coordinates are kept in MEDIA pixel space.
 */
export default function PreviewCanvas({
    mediaType,
    mediaSrc,
    videoRef,
    boxes,
    setBoxes,
    detectionMode,
    zoom,
    showOverlay,
    onMediaLoaded,
    cropBox,
    setCropBox,
    removalMethod,
}) {
    const imgRef = useRef(null);
    const containerRef = useRef(null);
    const overlayRef = useRef(null);
    const [drawing, setDrawing] = useState(null); // {startX, startY, x, y, w, h}
    const [mediaSize, setMediaSize] = useState({ w: 0, h: 0 });
    const [drag, setDrag] = useState(null);

    /* Resolve media size once loaded */
    useEffect(() => {
        if (mediaType === "image" && imgRef.current?.complete) {
            const w = imgRef.current.naturalWidth;
            const h = imgRef.current.naturalHeight;
            setMediaSize({ w, h });
            onMediaLoaded?.({ w, h });
        }
    }, [mediaSrc, mediaType, onMediaLoaded]);

    useEffect(() => {
        if (mediaType !== "video" || !videoRef?.current) return;
        const v = videoRef.current;
        const onMeta = () => {
            setMediaSize({ w: v.videoWidth, h: v.videoHeight });
            onMediaLoaded?.({
                w: v.videoWidth,
                h: v.videoHeight,
                duration: v.duration,
            });
        };
        v.addEventListener("loadedmetadata", onMeta);
        if (v.videoWidth) onMeta();
        return () => v.removeEventListener("loadedmetadata", onMeta);
    }, [mediaType, videoRef, onMediaLoaded, mediaSrc]);

    /* Pixel-to-display ratio for box conversion */
    const displayScale = (() => {
        if (!mediaSize.w || !overlayRef.current) return 1;
        const rect = overlayRef.current.getBoundingClientRect();
        return rect.width / mediaSize.w;
    })();

    /* Draw new box */
    const onMouseDown = (e) => {
        if (removalMethod === "crop") return; // crop has its own handle UX below
        if (!overlayRef.current) return;
        const rect = overlayRef.current.getBoundingClientRect();
        const x = (e.clientX - rect.left) / displayScale;
        const y = (e.clientY - rect.top) / displayScale;
        setDrawing({ startX: x, startY: y, x, y, w: 0, h: 0 });
    };
    const onMouseMove = (e) => {
        if (!overlayRef.current) return;
        const rect = overlayRef.current.getBoundingClientRect();
        const x = (e.clientX - rect.left) / displayScale;
        const y = (e.clientY - rect.top) / displayScale;
        if (drawing) {
            const nx = Math.min(drawing.startX, x);
            const ny = Math.min(drawing.startY, y);
            const w = Math.abs(x - drawing.startX);
            const h = Math.abs(y - drawing.startY);
            setDrawing({ ...drawing, x: nx, y: ny, w, h });
        }
        if (drag) {
            const dx = (e.clientX - drag.clientX) / displayScale;
            const dy = (e.clientY - drag.clientY) / displayScale;
            setBoxes((bs) =>
                bs.map((b, i) =>
                    i === drag.idx ? { ...b, x: drag.x + dx, y: drag.y + dy } : b
                )
            );
        }
    };
    const onMouseUp = () => {
        if (drawing && drawing.w > 8 && drawing.h > 8) {
            setBoxes((bs) => [
                ...bs,
                { x: drawing.x, y: drawing.y, w: drawing.w, h: drawing.h, manual: true },
            ]);
        }
        setDrawing(null);
        setDrag(null);
    };

    const beginDrag = (e, idx) => {
        e.stopPropagation();
        const b = boxes[idx];
        setDrag({ idx, x: b.x, y: b.y, clientX: e.clientX, clientY: e.clientY });
    };
    const removeBox = (e, idx) => {
        e.stopPropagation();
        setBoxes((bs) => bs.filter((_, i) => i !== idx));
    };

    /* Crop handles */
    const renderCropOverlay = () => {
        if (removalMethod !== "crop" || !cropBox) return null;
        const c = cropBox;
        return (
            <div
                className="absolute border-2 border-[#00d4ff] bg-[#00d4ff]/5"
                style={{
                    left: `${(c.x / mediaSize.w) * 100}%`,
                    top: `${(c.y / mediaSize.h) * 100}%`,
                    width: `${(c.w / mediaSize.w) * 100}%`,
                    height: `${(c.h / mediaSize.h) * 100}%`,
                }}
                data-testid="crop-overlay"
            >
                {["nw", "ne", "sw", "se"].map((corner) => (
                    <div
                        key={corner}
                        className="absolute w-3 h-3 bg-[#00d4ff] border border-black"
                        style={{
                            left: corner.includes("w") ? -6 : "auto",
                            right: corner.includes("e") ? -6 : "auto",
                            top: corner.includes("n") ? -6 : "auto",
                            bottom: corner.includes("s") ? -6 : "auto",
                            cursor: `${corner}-resize`,
                        }}
                        onMouseDown={(e) => {
                            e.stopPropagation();
                            const startX = e.clientX;
                            const startY = e.clientY;
                            const orig = { ...c };
                            const move = (ev) => {
                                const dx = (ev.clientX - startX) / displayScale;
                                const dy = (ev.clientY - startY) / displayScale;
                                let nx = orig.x;
                                let ny = orig.y;
                                let nw = orig.w;
                                let nh = orig.h;
                                if (corner.includes("w")) {
                                    nx = orig.x + dx;
                                    nw = orig.w - dx;
                                }
                                if (corner.includes("e")) nw = orig.w + dx;
                                if (corner.includes("n")) {
                                    ny = orig.y + dy;
                                    nh = orig.h - dy;
                                }
                                if (corner.includes("s")) nh = orig.h + dy;
                                setCropBox({
                                    x: Math.max(0, nx),
                                    y: Math.max(0, ny),
                                    w: Math.max(20, nw),
                                    h: Math.max(20, nh),
                                });
                            };
                            const up = () => {
                                window.removeEventListener("mousemove", move);
                                window.removeEventListener("mouseup", up);
                            };
                            window.addEventListener("mousemove", move);
                            window.addEventListener("mouseup", up);
                        }}
                    />
                ))}
            </div>
        );
    };

    if (!mediaSrc) {
        return (
            <div
                ref={containerRef}
                className="h-full w-full flex items-center justify-center text-[#8b949e] text-sm font-mono"
                data-testid="preview-empty"
            >
                NO MEDIA LOADED
            </div>
        );
    }

    const stageStyle = {
        transform: `scale(${zoom})`,
        transformOrigin: "center center",
    };

    return (
        <div
            ref={containerRef}
            className="h-full w-full flex items-center justify-center overflow-auto p-6 relative z-10"
        >
            <div
                className="relative inline-block shadow-[0_0_0_1px_rgba(255,255,255,0.06)]"
                style={stageStyle}
            >
                {mediaType === "image" && (
                    <img
                        ref={imgRef}
                        src={mediaSrc}
                        alt="source"
                        className="block max-h-[calc(100vh-160px)] max-w-[calc(100vw-650px)] select-none"
                        draggable={false}
                        onLoad={(e) => {
                            const w = e.currentTarget.naturalWidth;
                            const h = e.currentTarget.naturalHeight;
                            setMediaSize({ w, h });
                            onMediaLoaded?.({ w, h });
                        }}
                        data-testid="preview-image"
                    />
                )}
                {mediaType === "video" && (
                    <video
                        ref={videoRef}
                        src={mediaSrc}
                        controls
                        className="block max-h-[calc(100vh-160px)] max-w-[calc(100vw-650px)]"
                        data-testid="preview-video"
                    />
                )}

                <div
                    ref={overlayRef}
                    className={`absolute inset-0 ${
                        detectionMode === "manual" || removalMethod === "crop"
                            ? "cursor-crosshair"
                            : ""
                    }`}
                    onMouseDown={onMouseDown}
                    onMouseMove={onMouseMove}
                    onMouseUp={onMouseUp}
                    onMouseLeave={onMouseUp}
                    data-testid="canvas-overlay"
                >
                    {showOverlay &&
                        boxes.map((b, i) => (
                            <div
                                key={i}
                                className="absolute border-2 border-dashed border-[#a8ff3e] bg-[#a8ff3e]/10 group"
                                style={{
                                    left: `${(b.x / mediaSize.w) * 100}%`,
                                    top: `${(b.y / mediaSize.h) * 100}%`,
                                    width: `${(b.w / mediaSize.w) * 100}%`,
                                    height: `${(b.h / mediaSize.h) * 100}%`,
                                    cursor: "move",
                                }}
                                onMouseDown={(e) => beginDrag(e, i)}
                                data-testid={`box-${i}`}
                            >
                                <div className="absolute -top-6 left-0 flex items-center gap-2 text-xs font-mono whitespace-nowrap">
                                    <span className="px-1.5 py-0.5 bg-[#a8ff3e] text-black font-semibold rounded-sm">
                                        #{i + 1}
                                        {b.confidence
                                            ? ` · ${Math.round(b.confidence * 100)}%`
                                            : ""}
                                    </span>
                                    <button
                                        className="px-1.5 py-0.5 bg-red-500/80 text-white rounded-sm hover:bg-red-500"
                                        onClick={(e) => removeBox(e, i)}
                                        data-testid={`remove-box-${i}`}
                                    >
                                        ×
                                    </button>
                                </div>
                            </div>
                        ))}
                    {drawing && drawing.w > 0 && (
                        <div
                            className="absolute border-2 border-dashed border-[#a8ff3e] bg-[#a8ff3e]/10 pointer-events-none"
                            style={{
                                left: `${(drawing.x / mediaSize.w) * 100}%`,
                                top: `${(drawing.y / mediaSize.h) * 100}%`,
                                width: `${(drawing.w / mediaSize.w) * 100}%`,
                                height: `${(drawing.h / mediaSize.h) * 100}%`,
                            }}
                        />
                    )}
                    {renderCropOverlay()}
                </div>
            </div>
        </div>
    );
}
