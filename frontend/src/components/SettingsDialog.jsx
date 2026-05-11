import React from "react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "../components/ui/dialog";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "../components/ui/select";
import { toast } from "sonner";

export default function SettingsDialog({ open, onOpenChange, settings, setSettings }) {
    const update = (patch) => setSettings({ ...settings, ...patch });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="bg-[#161b22] border-[#30363d] text-white max-w-md">
                <DialogHeader>
                    <DialogTitle className="font-mono uppercase tracking-wider text-sm text-[#a8ff3e]">
                        Settings
                    </DialogTitle>
                    <DialogDescription className="text-[#8b949e] text-xs">
                        These settings are saved locally to your browser only.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-2">
                    <div>
                        <Label
                            htmlFor="replicate-key"
                            className="text-xs font-mono uppercase text-[#c9d1d9]"
                        >
                            Replicate API Key
                        </Label>
                        <Input
                            id="replicate-key"
                            type="password"
                            placeholder="r8_xxx..."
                            value={settings.replicateKey || ""}
                            onChange={(e) => update({ replicateKey: e.target.value })}
                            className="mt-1 bg-[#0d1117] border-[#30363d] font-mono text-xs"
                            data-testid="settings-replicate-key"
                        />
                        <p className="text-xs text-[#8b949e] mt-1">
                            Stored in localStorage. Used for AI inpainting only.
                        </p>
                    </div>

                    <div>
                        <Label className="text-xs font-mono uppercase text-[#c9d1d9]">
                            Default Removal Method
                        </Label>
                        <Select
                            value={settings.defaultRemoval}
                            onValueChange={(v) => update({ defaultRemoval: v })}
                        >
                            <SelectTrigger
                                className="mt-1 bg-[#0d1117] border-[#30363d] text-xs"
                                data-testid="settings-default-removal"
                            >
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-[#161b22] border-[#30363d] text-white">
                                <SelectItem value="inpainting">AI Inpainting</SelectItem>
                                <SelectItem value="masking">Visual Masking</SelectItem>
                                <SelectItem value="crop">Crop & Reframe</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    <div>
                        <Label className="text-xs font-mono uppercase text-[#c9d1d9]">
                            Default Video Output Format
                        </Label>
                        <Select
                            value={settings.defaultFormat}
                            onValueChange={(v) => update({ defaultFormat: v })}
                        >
                            <SelectTrigger
                                className="mt-1 bg-[#0d1117] border-[#30363d] text-xs"
                                data-testid="settings-default-format"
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
                    </div>

                    <div>
                        <Label className="text-xs font-mono uppercase text-[#c9d1d9]">
                            Processing Quality
                        </Label>
                        <Select
                            value={settings.quality}
                            onValueChange={(v) => update({ quality: v })}
                        >
                            <SelectTrigger
                                className="mt-1 bg-[#0d1117] border-[#30363d] text-xs"
                                data-testid="settings-quality"
                            >
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-[#161b22] border-[#30363d] text-white">
                                <SelectItem value="fast">Fast</SelectItem>
                                <SelectItem value="balanced">Balanced</SelectItem>
                                <SelectItem value="best">Best</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    <Button
                        variant="outline"
                        className="w-full bg-transparent border-red-500/50 text-red-400 hover:bg-red-500/10"
                        onClick={() => {
                            localStorage.removeItem("scrubmark.replicateKey");
                            localStorage.removeItem("scrubmark.settings");
                            update({
                                replicateKey: "",
                                defaultRemoval: "masking",
                                defaultFormat: "webm",
                                quality: "balanced",
                            });
                            toast.success("All stored data cleared.");
                        }}
                        data-testid="settings-clear-all"
                    >
                        Clear all stored data
                    </Button>
                </div>

                <DialogFooter>
                    <Button
                        className="bg-[#a8ff3e] text-black hover:brightness-110"
                        onClick={() => onOpenChange(false)}
                        data-testid="settings-close"
                    >
                        Done
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
