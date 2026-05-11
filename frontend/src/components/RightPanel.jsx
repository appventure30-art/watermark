import React from "react";
import {
    Settings,
    Download,
    Eye,
    EyeOff,
    Play,
    RefreshCw,
    AlertCircle,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { Label } from "../components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "../components/ui/select";
import { Progress } from "../components/ui/progress";

const Section = ({ title, children }) => (
    <div className="border-b border-[#30363d] py-4 px-4">
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#8b949e] mb-3">
            {title}
        </div>
        {children}
    </div>
);

export default function RightPanel({
    mediaType,
    mediaInfo,
    processedBlob,
    processing,
    progress,
    canProcess,
    onProcess,
    onCancel,
    onDownload,
    onReset,
    outputFormat,
    setOutputFormat,
    imageFormat,
    setImageFormat,
    zoom,
    setZoom,
    showOverlay,
    setShowOverlay,
    showCompare,
    setShowCompare,
    onOpenSettings,
}) {
    const formatBytes = (b) => {
        if (!b && b !== 0) return "—";
        if (b < 1024) return `${b} B`;
        if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
        return `${(b / 1024 / 1024).toFixed(2)} MB`;
    };
    const formatTime = (s) => {
        if (!s || !isFinite(s)) return "—";
        const m = Math.floor(s / 60);
        const sec = Math.floor(s % 60);
        return `${m}:${String(sec).padStart(2, "0")}`;
    };

    return (
        <aside
            className="w-72 flex-shrink-0 border-l border-[#30363d] bg-[#161b22] flex flex-col h-full overflow-y-auto"
            data-testid="sidebar-right"
        >
            <div className="px-4 py-4 border-b border-[#30363d] flex items-center justify-between">
                <div className="font-bold tracking-tight">Output</div>
                <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 hover:bg-[#21262d] text-[#c9d1d9]"
                    onClick={onOpenSettings}
                    data-testid="btn-open-settings"
                >
                    <Settings size={16} />
                </Button>
            </div>

            <Section title="View">
                <div className="flex items-center justify-between">
                    <Label className="text-xs">Zoom</Label>
                    <Select
                        value={String(zoom)}
                        onValueChange={(v) => setZoom(parseFloat(v))}
                    >
                        <SelectTrigger
                            className="h-8 w-24 bg-[#0d1117] border-[#30363d] text-xs"
                            data-testid="zoom-select"
                        >
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-[#161b22] border-[#30363d] text-white">
                            <SelectItem value="0.5">50%</SelectItem>
                            <SelectItem value="1">100%</SelectItem>
                            <SelectItem value="1.5">150%</SelectItem>
                            <SelectItem value="2">200%</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
                <div className="flex items-center justify-between mt-3">
                    <Label className="text-xs">Show regions</Label>
                    <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[#a8ff3e] hover:bg-[#21262d]"
                        onClick={() => setShowOverlay(!showOverlay)}
                        data-testid="btn-toggle-overlay"
                    >
                        {showOverlay ? <Eye size={14} /> : <EyeOff size={14} />}
                    </Button>
                </div>
                <div className="flex items-center justify-between mt-2">
                    <Label className="text-xs">Before / after slider</Label>
                    <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[#00d4ff] hover:bg-[#21262d]"
                        onClick={() => setShowCompare(!showCompare)}
                        disabled={!processedBlob}
                        data-testid="btn-toggle-compare"
                    >
                        {showCompare ? "On" : "Off"}
                    </Button>
                </div>
            </Section>

            <Section title="File info">
                <dl className="space-y-1.5 font-mono text-[11px]">
                    <div className="flex justify-between">
                        <dt className="text-[#8b949e]">Type</dt>
                        <dd className="text-white" data-testid="info-type">
                            {mediaType ? mediaType.toUpperCase() : "—"}
                        </dd>
                    </div>
                    <div className="flex justify-between">
                        <dt className="text-[#8b949e]">Dimensions</dt>
                        <dd className="text-white" data-testid="info-dims">
                            {mediaInfo.w ? `${mediaInfo.w}×${mediaInfo.h}` : "—"}
                        </dd>
                    </div>
                    {mediaType === "video" && (
                        <div className="flex justify-between">
                            <dt className="text-[#8b949e]">Duration</dt>
                            <dd className="text-white" data-testid="info-duration">
                                {mediaInfo.duration
                                    ? formatTime(mediaInfo.duration)
                                    : "—"}
                            </dd>
                        </div>
                    )}
                    <div className="flex justify-between">
                        <dt className="text-[#8b949e]">Source size</dt>
                        <dd className="text-white" data-testid="info-src-size">
                            {formatBytes(mediaInfo.size)}
                        </dd>
                    </div>
                    <div className="flex justify-between">
                        <dt className="text-[#8b949e]">Output size</dt>
                        <dd
                            className="text-[#a8ff3e]"
                            data-testid="info-out-size"
                        >
                            {formatBytes(processedBlob?.size)}
                        </dd>
                    </div>
                </dl>
            </Section>

            <Section title={mediaType === "video" ? "Video output" : "Image output"}>
                {mediaType === "video" ? (
                    <div>
                        <Label className="text-[10px] font-mono uppercase tracking-wider text-[#8b949e]">
                            Format
                        </Label>
                        <Select value={outputFormat} onValueChange={setOutputFormat}>
                            <SelectTrigger
                                className="mt-1 bg-[#0d1117] border-[#30363d] text-xs"
                                data-testid="format-select"
                            >
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-[#161b22] border-[#30363d] text-white">
                                <SelectItem value="mp4">MP4</SelectItem>
                                <SelectItem value="webm">WEBM</SelectItem>
                                <SelectItem value="mov">MOV</SelectItem>
                                <SelectItem value="avi">AVI</SelectItem>
                            </SelectContent>
                        </Select>
                        <div className="text-[10px] text-[#8b949e] mt-2 leading-snug">
                            Browser-native MediaRecorder is used. Some formats fall back to WEBM.
                        </div>
                    </div>
                ) : (
                    <div>
                        <Label className="text-[10px] font-mono uppercase tracking-wider text-[#8b949e]">
                            Format
                        </Label>
                        <Select value={imageFormat} onValueChange={setImageFormat}>
                            <SelectTrigger
                                className="mt-1 bg-[#0d1117] border-[#30363d] text-xs"
                                data-testid="image-format-select"
                            >
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-[#161b22] border-[#30363d] text-white">
                                <SelectItem value="original">Original</SelectItem>
                                <SelectItem value="png">PNG</SelectItem>
                                <SelectItem value="jpg">JPG</SelectItem>
                                <SelectItem value="webp">WEBP</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                )}
            </Section>

            <div className="px-4 py-4 space-y-2">
                {!processing && (
                    <Button
                        className="w-full bg-[#a8ff3e] text-black font-semibold hover:brightness-110 disabled:opacity-50"
                        onClick={onProcess}
                        disabled={!canProcess}
                        data-testid="btn-process"
                    >
                        <Play size={14} className="mr-1.5" />
                        Process
                    </Button>
                )}
                {processing && (
                    <>
                        <Progress
                            value={Math.round((progress?.ratio || 0) * 100)}
                            className="h-2 bg-[#0d1117] [&>div]:bg-[#a8ff3e] shimmer"
                            data-testid="progress-bar"
                        />
                        <div className="grid grid-cols-2 gap-1 text-[10px] font-mono text-[#8b949e]">
                            <div>
                                <div className="text-[#8b949e]">Progress</div>
                                <div
                                    className="text-[#a8ff3e]"
                                    data-testid="progress-percent"
                                >
                                    {Math.round((progress?.ratio || 0) * 100)}%
                                </div>
                            </div>
                            <div>
                                <div className="text-[#8b949e]">Elapsed</div>
                                <div className="text-white">
                                    {formatTime(progress?.elapsed)}
                                </div>
                            </div>
                            <div>
                                <div className="text-[#8b949e]">ETA</div>
                                <div className="text-white">
                                    {formatTime(progress?.eta)}
                                </div>
                            </div>
                            <div>
                                <div className="text-[#8b949e]">FPS</div>
                                <div className="text-white">
                                    {progress?.fps
                                        ? progress.fps.toFixed(1)
                                        : "—"}
                                </div>
                            </div>
                        </div>
                        <Button
                            variant="outline"
                            className="w-full bg-transparent border-red-500/50 text-red-400 hover:bg-red-500/10"
                            onClick={onCancel}
                            data-testid="btn-cancel"
                        >
                            Cancel
                        </Button>
                    </>
                )}
                {processedBlob && !processing && (
                    <>
                        <Button
                            className="w-full bg-[#00d4ff] text-black font-semibold hover:brightness-110"
                            onClick={onDownload}
                            data-testid="btn-download"
                        >
                            <Download size={14} className="mr-1.5" />
                            Download
                        </Button>
                        <Button
                            variant="outline"
                            className="w-full bg-transparent border-[#30363d] hover:border-[#a8ff3e] text-white"
                            onClick={onReset}
                            data-testid="btn-reset"
                        >
                            <RefreshCw size={14} className="mr-1.5" />
                            Process Another
                        </Button>
                    </>
                )}
                {!canProcess && !processing && !processedBlob && (
                    <div className="flex items-start gap-2 text-[11px] text-[#8b949e] mt-2">
                        <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
                        <span>
                            Upload media and add at least one region (or set a crop box) to
                            begin.
                        </span>
                    </div>
                )}
            </div>
        </aside>
    );
}
