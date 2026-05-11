import React, { useRef, useState } from "react";

/**
 * Before/After comparison slider. Accepts two image sources (or canvases) and
 * renders the AFTER on top of the BEFORE, clipped by a vertical divider that
 * the user drags.
 */
export default function BeforeAfterSlider({ beforeSrc, afterSrc }) {
    const [pos, setPos] = useState(50);
    const ref = useRef(null);

    const move = (clientX) => {
        if (!ref.current) return;
        const rect = ref.current.getBoundingClientRect();
        const p = ((clientX - rect.left) / rect.width) * 100;
        setPos(Math.max(0, Math.min(100, p)));
    };

    return (
        <div
            ref={ref}
            className="relative inline-block select-none"
            data-testid="ba-slider-wrap"
            onMouseDown={(e) => {
                move(e.clientX);
                const onMove = (ev) => move(ev.clientX);
                const onUp = () => {
                    window.removeEventListener("mousemove", onMove);
                    window.removeEventListener("mouseup", onUp);
                };
                window.addEventListener("mousemove", onMove);
                window.addEventListener("mouseup", onUp);
            }}
        >
            <img
                src={beforeSrc}
                alt="before"
                className="block max-h-[calc(100vh-200px)] max-w-[calc(100vw-650px)]"
                draggable={false}
            />
            <div
                className="absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 0 0 ${pos}%)` }}
            >
                <img
                    src={afterSrc}
                    alt="after"
                    className="block max-h-[calc(100vh-200px)] max-w-[calc(100vw-650px)]"
                    draggable={false}
                />
            </div>
            <div
                className="absolute top-0 bottom-0 w-[2px] bg-[#00d4ff]"
                style={{ left: `${pos}%`, transform: "translateX(-1px)" }}
            >
                <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 left-1/2 w-8 h-8 rounded-full bg-[#00d4ff] glow-cyan flex items-center justify-center text-black font-bold cursor-ew-resize"
                    data-testid="ba-slider-handle"
                >
                    ⇆
                </div>
            </div>
            <div className="absolute top-2 left-2 px-2 py-0.5 bg-black/60 text-white text-xs font-mono rounded-sm">
                BEFORE
            </div>
            <div className="absolute top-2 right-2 px-2 py-0.5 bg-[#a8ff3e] text-black text-xs font-mono font-bold rounded-sm">
                AFTER
            </div>
        </div>
    );
}
