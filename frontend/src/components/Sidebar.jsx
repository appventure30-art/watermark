import React, { useRef } from "react";
import { UploadCloud, Link2, Image as ImageIcon, Wand2, Square, Crop, Sparkles } from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Slider } from "../components/ui/slider";
import {
    Tabs,
    TabsList,
    TabsTrigger,
    TabsContent,
} from "../components/ui/tabs";
import { Switch } from "../components/ui/switch";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "../components/ui/tooltip";

const Section = ({ title, children }) => (
    <div className="border-b border-[#30363d] py-4 px-4">
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#8b949e] mb-3">
            {title}
        </div>
        {children}
    </div>
);

export default function Sidebar({
    onFileUpload,
    onUrlLoad,
    onWmRefUpload,
    wmRefSrc,
    detectionMode,
    setDetectionMode,
    onAutoDetect,
    removalMethod,
    setRemovalMethod,
    maskOpts,
    setMaskOpts,
    inpaintMethod,
    setInpaintMethod,
    detecting,
    boxesCount,
    mediaType,
    trackWatermark,
    setTrackWatermark,
}) {
    const fileRef = useRef(null);
    const wmRef = useRef(null);
    const urlRef = useRef(null);
    const [dragActive, setDragActive] = React.useState(false);

    const handleDrop = (e) => {
        e.preventDefault();
        setDragActive(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFileUpload(f);
    };

    return (
        <TooltipProvider delayDuration={200}>
            <aside
                className="w-72 flex-shrink-0 border-r border-[#30363d] bg-[#161b22] flex flex-col h-full overflow-y-auto"
                data-testid="sidebar-left"
            >
                <div className="px-4 py-4 border-b border-[#30363d] flex items-center gap-2">
                    <div className="w-8 h-8 bg-[#a8ff3e] rounded-sm grid place-items-center text-black">
                        <Wand2 size={16} strokeWidth={2.5} />
                    </div>
                    <div>
                        <div className="font-bold tracking-tight text-base leading-none">
                            ScrubMark
                        </div>
                        <div className="font-mono text-[10px] text-[#8b949e] mt-0.5 tracking-wider uppercase">
                            Watermark Remover
                        </div>
                    </div>
                </div>

                <Section title="Input">
                    <div
                        className={`border-2 border-dashed rounded-md p-4 text-center cursor-pointer transition-colors ${
                            dragActive
                                ? "border-[#a8ff3e] bg-[#a8ff3e]/5 pulse-lime"
                                : "border-[#30363d] hover:border-[#8b949e]"
                        }`}
                        onClick={() => fileRef.current?.click()}
                        onDragOver={(e) => {
                            e.preventDefault();
                            setDragActive(true);
                        }}
                        onDragLeave={() => setDragActive(false)}
                        onDrop={handleDrop}
                        data-testid="upload-zone"
                    >
                        <UploadCloud
                            className="mx-auto mb-2 text-[#a8ff3e]"
                            size={28}
                        />
                        <div className="text-xs font-medium">Drop file or click</div>
                        <div className="text-[10px] text-[#8b949e] mt-1 font-mono">
                            JPG · PNG · MP4 · MOV · WEBM
                        </div>
                        <div className="text-[10px] text-[#8b949e] mt-0.5 font-mono">
                            Pick multiple files for batch
                        </div>
                        <input
                            ref={fileRef}
                            type="file"
                            accept="image/*,video/*"
                            multiple
                            className="hidden"
                            onChange={(e) => {
                                const files = Array.from(e.target.files || []);
                                if (files.length) onFileUpload(files);
                                e.target.value = "";
                            }}
                            data-testid="file-input"
                        />
                    </div>

                    <div className="mt-3">
                        <Label className="text-[10px] font-mono uppercase tracking-wider text-[#8b949e]">
                            Or paste URL
                        </Label>
                        <div className="flex gap-1 mt-1">
                            <Input
                                ref={urlRef}
                                placeholder="https://..."
                                className="bg-[#0d1117] border-[#30363d] text-xs font-mono h-8"
                                onKeyDown={(e) => {
                                    if (e.key === "Enter")
                                        onUrlLoad(urlRef.current.value);
                                }}
                                data-testid="url-input"
                            />
                            <Button
                                size="sm"
                                className="bg-[#21262d] border border-[#30363d] hover:border-[#a8ff3e] text-white h-8 px-2"
                                onClick={() => onUrlLoad(urlRef.current.value)}
                                data-testid="url-load-btn"
                            >
                                <Link2 size={14} />
                            </Button>
                        </div>
                    </div>
                </Section>

                <Section title="Watermark reference">
                    <div
                        className="border border-dashed border-[#30363d] rounded-md p-3 text-center cursor-pointer hover:border-[#8b949e] transition-colors"
                        onClick={() => wmRef.current?.click()}
                        data-testid="wmref-upload-zone"
                    >
                        {wmRefSrc ? (
                            <img
                                src={wmRefSrc}
                                alt="watermark reference"
                                className="max-h-16 mx-auto"
                            />
                        ) : (
                            <>
                                <ImageIcon
                                    size={20}
                                    className="mx-auto text-[#8b949e]"
                                />
                                <div className="text-[11px] text-[#8b949e] mt-1">
                                    Upload watermark reference (optional)
                                </div>
                            </>
                        )}
                        <input
                            ref={wmRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) onWmRefUpload(f);
                                e.target.value = "";
                            }}
                            data-testid="wmref-input"
                        />
                    </div>
                    {wmRefSrc && mediaType === "video" && (
                        <div className="mt-3 flex items-center justify-between">
                            <div>
                                <div className="text-xs">Track across frames</div>
                                <div className="text-[10px] text-[#8b949e]">
                                    Re-match at 8 keyframes
                                </div>
                            </div>
                            <Switch
                                checked={!!trackWatermark}
                                onCheckedChange={setTrackWatermark}
                                data-testid="switch-track-watermark"
                            />
                        </div>
                    )}
                </Section>

                <Section title="Detection mode">
                    <Tabs
                        value={detectionMode}
                        onValueChange={setDetectionMode}
                        className="w-full"
                    >
                        <TabsList className="bg-[#0d1117] border border-[#30363d] w-full grid grid-cols-2 h-8 p-0.5">
                            <TabsTrigger
                                value="auto"
                                className="text-xs data-[state=active]:bg-[#21262d] data-[state=active]:text-[#a8ff3e]"
                                data-testid="tab-detect-auto"
                            >
                                Smart Auto
                            </TabsTrigger>
                            <TabsTrigger
                                value="manual"
                                className="text-xs data-[state=active]:bg-[#21262d] data-[state=active]:text-[#a8ff3e]"
                                data-testid="tab-detect-manual"
                            >
                                Manual
                            </TabsTrigger>
                        </TabsList>
                    </Tabs>

                    {detectionMode === "auto" ? (
                        <Button
                            className="mt-3 w-full bg-[#a8ff3e] text-black hover:brightness-110 font-semibold"
                            onClick={onAutoDetect}
                            disabled={detecting}
                            data-testid="btn-auto-detect"
                        >
                            <Sparkles size={14} className="mr-1.5" />
                            {detecting ? "Detecting…" : "Detect watermark"}
                        </Button>
                    ) : (
                        <div className="text-[11px] text-[#8b949e] mt-3 leading-snug">
                            Click & drag on the preview to draw a box around each watermark.
                        </div>
                    )}
                    <div className="text-[10px] font-mono text-[#8b949e] mt-2 tracking-wide">
                        {boxesCount} region{boxesCount === 1 ? "" : "s"} selected
                    </div>
                </Section>

                <Section title="Removal method">
                    <Tabs
                        value={removalMethod}
                        onValueChange={setRemovalMethod}
                        className="w-full"
                    >
                        <TabsList className="bg-[#0d1117] border border-[#30363d] w-full grid grid-cols-3 h-8 p-0.5">
                            <TabsTrigger
                                value="inpainting"
                                className="text-[11px] data-[state=active]:bg-[#21262d] data-[state=active]:text-[#a8ff3e]"
                                data-testid="tab-method-inpainting"
                            >
                                <Wand2 size={12} className="mr-1" /> Inpaint
                            </TabsTrigger>
                            <TabsTrigger
                                value="masking"
                                className="text-[11px] data-[state=active]:bg-[#21262d] data-[state=active]:text-[#a8ff3e]"
                                data-testid="tab-method-masking"
                            >
                                <Square size={12} className="mr-1" /> Mask
                            </TabsTrigger>
                            <TabsTrigger
                                value="crop"
                                className="text-[11px] data-[state=active]:bg-[#21262d] data-[state=active]:text-[#a8ff3e]"
                                data-testid="tab-method-crop"
                            >
                                <Crop size={12} className="mr-1" /> Crop
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="inpainting" className="mt-3 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <div>
                                    <div className="text-xs font-medium">
                                        Use Replicate AI
                                    </div>
                                    <div className="text-[10px] text-[#8b949e]">
                                        Better quality · slower
                                    </div>
                                </div>
                                <Switch
                                    checked={inpaintMethod === "replicate"}
                                    onCheckedChange={(v) =>
                                        setInpaintMethod(v ? "replicate" : "browser")
                                    }
                                    data-testid="switch-replicate"
                                />
                            </div>
                            <div className="text-[11px] text-[#8b949e] leading-snug">
                                Browser inpainting samples surrounding pixels and rebuilds the
                                masked area locally. Toggle Replicate for deep AI fill (requires
                                API key in Settings).
                            </div>
                        </TabsContent>

                        <TabsContent value="masking" className="mt-3 space-y-3">
                            <div>
                                <Label className="text-[10px] font-mono uppercase tracking-wider text-[#8b949e]">
                                    Style
                                </Label>
                                <Tabs
                                    value={maskOpts.method}
                                    onValueChange={(v) =>
                                        setMaskOpts({ ...maskOpts, method: v })
                                    }
                                    className="w-full mt-1"
                                >
                                    <TabsList className="bg-[#0d1117] border border-[#30363d] w-full grid grid-cols-3 h-7 p-0.5">
                                        <TabsTrigger
                                            value="blur"
                                            className="text-[10px] data-[state=active]:bg-[#21262d]"
                                            data-testid="mask-blur"
                                        >
                                            Blur
                                        </TabsTrigger>
                                        <TabsTrigger
                                            value="pixelate"
                                            className="text-[10px] data-[state=active]:bg-[#21262d]"
                                            data-testid="mask-pixelate"
                                        >
                                            Pixelate
                                        </TabsTrigger>
                                        <TabsTrigger
                                            value="solid"
                                            className="text-[10px] data-[state=active]:bg-[#21262d]"
                                            data-testid="mask-solid"
                                        >
                                            Solid
                                        </TabsTrigger>
                                    </TabsList>
                                </Tabs>
                            </div>

                            {maskOpts.method === "blur" && (
                                <div>
                                    <div className="flex justify-between text-[11px] mb-1">
                                        <span>Blur radius</span>
                                        <span className="font-mono text-[#a8ff3e]">
                                            {maskOpts.blur}px
                                        </span>
                                    </div>
                                    <Slider
                                        min={1}
                                        max={50}
                                        step={1}
                                        value={[maskOpts.blur]}
                                        onValueChange={(v) =>
                                            setMaskOpts({ ...maskOpts, blur: v[0] })
                                        }
                                        data-testid="slider-blur"
                                    />
                                </div>
                            )}
                            {maskOpts.method === "pixelate" && (
                                <div>
                                    <div className="flex justify-between text-[11px] mb-1">
                                        <span>Block size</span>
                                        <span className="font-mono text-[#a8ff3e]">
                                            {maskOpts.block}px
                                        </span>
                                    </div>
                                    <Slider
                                        min={4}
                                        max={40}
                                        step={1}
                                        value={[maskOpts.block]}
                                        onValueChange={(v) =>
                                            setMaskOpts({ ...maskOpts, block: v[0] })
                                        }
                                        data-testid="slider-pixelate"
                                    />
                                </div>
                            )}
                            {maskOpts.method === "solid" && (
                                <div>
                                    <Label className="text-[11px]">Fill color</Label>
                                    <input
                                        type="color"
                                        value={maskOpts.color}
                                        onChange={(e) =>
                                            setMaskOpts({
                                                ...maskOpts,
                                                color: e.target.value,
                                            })
                                        }
                                        className="block mt-1 w-full h-9 bg-[#0d1117] border border-[#30363d] rounded-md cursor-pointer"
                                        data-testid="mask-color"
                                    />
                                </div>
                            )}
                        </TabsContent>

                        <TabsContent value="crop" className="mt-3 space-y-3">
                            <div className="text-[11px] text-[#8b949e] leading-snug">
                                Drag the cyan corners on the preview to set the crop region.
                                Anything outside the rectangle is removed.
                            </div>
                            <div className="flex items-center justify-between">
                                <Label className="text-[11px]">Lock aspect ratio</Label>
                                <Switch
                                    checked={maskOpts.lockAspect}
                                    onCheckedChange={(v) =>
                                        setMaskOpts({ ...maskOpts, lockAspect: v })
                                    }
                                    data-testid="crop-lock-aspect"
                                />
                            </div>
                        </TabsContent>
                    </Tabs>
                </Section>
            </aside>
        </TooltipProvider>
    );
}
