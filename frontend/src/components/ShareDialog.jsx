import React, { useState } from "react";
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
import { Copy, Share2, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import axios from "axios";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export default function ShareDialog({
    open,
    onOpenChange,
    beforeSrc,
    afterBlob,
    mediaKind,
}) {
    const [title, setTitle] = useState("");
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState(null);

    const reset = () => {
        setTitle("");
        setResult(null);
    };

    const submit = async () => {
        if (!beforeSrc || !afterBlob) {
            toast.error("Need both before and after to share.");
            return;
        }
        setBusy(true);
        try {
            // Convert beforeSrc (blob: URL) back to a Blob
            const beforeBlob = await (await fetch(beforeSrc)).blob();
            const fd = new FormData();
            fd.append("before", beforeBlob, "before");
            fd.append("after", afterBlob, "after");
            fd.append("media_kind", mediaKind);
            if (title) fd.append("title", title);
            const resp = await axios.post(`${API}/shares`, fd);
            const id = resp.data.id;
            const viewUrl = `${window.location.origin}/share/${id}`;
            const shareUrl =
                resp.data.embed_url
                    ? `${window.location.origin}${resp.data.embed_url}`
                    : viewUrl;
            const ogUrl = resp.data.og_url
                ? `${window.location.origin}${resp.data.og_url}`
                : null;
            setResult({ id, url: shareUrl, viewUrl, ogUrl });
            toast.success("Share link created");
        } catch (e) {
            toast.error(
                `Share failed: ${e?.response?.data?.detail || e.message || "unknown"}`
            );
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(v) => {
                onOpenChange(v);
                if (!v) reset();
            }}
        >
            <DialogContent className="bg-[#161b22] border-[#30363d] text-white max-w-md">
                <DialogHeader>
                    <DialogTitle className="font-mono uppercase tracking-wider text-sm text-[#a8ff3e] flex items-center gap-2">
                        <Share2 size={14} /> Share before / after
                    </DialogTitle>
                    <DialogDescription className="text-[#8b949e] text-xs">
                        Generates a public viewer page hosted on Emergent object
                        storage. Anyone with the link can see it.
                    </DialogDescription>
                </DialogHeader>

                {!result ? (
                    <div className="space-y-4 py-2">
                        <div>
                            <Label className="text-xs font-mono uppercase text-[#c9d1d9]">
                                Title (optional)
                            </Label>
                            <Input
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="Untitled cleanup"
                                maxLength={80}
                                className="mt-1 bg-[#0d1117] border-[#30363d] text-xs"
                                data-testid="share-title-input"
                            />
                        </div>
                        <Button
                            className="w-full bg-[#a8ff3e] text-black font-semibold hover:brightness-110 disabled:opacity-60"
                            disabled={busy}
                            onClick={submit}
                            data-testid="share-submit"
                        >
                            {busy ? (
                                <>
                                    <Loader2 size={14} className="mr-1.5 animate-spin" />
                                    Uploading…
                                </>
                            ) : (
                                <>
                                    <Share2 size={14} className="mr-1.5" /> Create share link
                                </>
                            )}
                        </Button>
                    </div>
                ) : (
                    <div className="space-y-3 py-2" data-testid="share-result">
                        <Label className="text-xs font-mono uppercase text-[#c9d1d9]">
                            Public link
                        </Label>
                        <div className="flex gap-2">
                            <Input
                                readOnly
                                value={result.url}
                                className="bg-[#0d1117] border-[#30363d] font-mono text-xs"
                                data-testid="share-url-input"
                                onFocus={(e) => e.target.select()}
                            />
                            <Button
                                size="icon"
                                className="bg-[#21262d] border border-[#30363d] hover:border-[#a8ff3e]"
                                onClick={async () => {
                                    try {
                                        await navigator.clipboard?.writeText(result.url);
                                        toast.success("Copied");
                                    } catch {
                                        // Fallback for sandboxed / non-secure contexts
                                        try {
                                            const ta = document.createElement("textarea");
                                            ta.value = result.url;
                                            ta.style.position = "fixed";
                                            ta.style.opacity = "0";
                                            document.body.appendChild(ta);
                                            ta.select();
                                            document.execCommand("copy");
                                            document.body.removeChild(ta);
                                            toast.success("Copied");
                                        } catch {
                                            toast.error(
                                                "Clipboard blocked — select the URL and copy manually."
                                            );
                                        }
                                    }
                                }}
                                data-testid="share-copy"
                            >
                                <Copy size={14} />
                            </Button>
                            <Button
                                size="icon"
                                className="bg-[#21262d] border border-[#30363d] hover:border-[#00d4ff]"
                                onClick={() => window.open(result.viewUrl || result.url, "_blank")}
                                data-testid="share-open"
                            >
                                <ExternalLink size={14} />
                            </Button>
                        </div>
                        <div className="text-[10px] font-mono uppercase tracking-widest text-[#8b949e]">
                            Auto-unfurls on Twitter / Slack / WhatsApp with the
                            preview below
                        </div>
                        {result.ogUrl && (
                            <div className="rounded-md overflow-hidden border border-[#30363d] bg-[#0d1117]">
                                <img
                                    src={result.ogUrl}
                                    alt="Open Graph preview"
                                    className="w-full h-auto block"
                                    data-testid="share-og-preview"
                                />
                            </div>
                        )}
                    </div>
                )}

                <DialogFooter>
                    <Button
                        variant="ghost"
                        className="text-[#8b949e] hover:text-white hover:bg-[#21262d]"
                        onClick={() => onOpenChange(false)}
                        data-testid="share-close"
                    >
                        Close
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
