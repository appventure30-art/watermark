import React from "react";
import { X, FileVideo, FileImage, Loader2, CheckCircle2, AlertCircle, Clock } from "lucide-react";

const STATUS_ICON = {
    pending: <Clock size={12} className="text-[#8b949e]" />,
    processing: <Loader2 size={12} className="text-[#a8ff3e] animate-spin" />,
    done: <CheckCircle2 size={12} className="text-[#a8ff3e]" />,
    error: <AlertCircle size={12} className="text-red-400" />,
};

export default function BatchQueue({ items, activeIndex, onRemove, onDownload }) {
    if (!items?.length) return null;
    return (
        <div
            className="absolute right-4 top-16 w-72 max-h-[60vh] overflow-y-auto bg-[#161b22] border border-[#30363d] rounded-md shadow-lg z-20"
            data-testid="batch-queue"
        >
            <div className="px-3 py-2 font-mono text-[10px] uppercase tracking-widest text-[#8b949e] border-b border-[#30363d]">
                Batch queue · {items.length}
            </div>
            <ul className="divide-y divide-[#30363d]">
                {items.map((item, i) => (
                    <li
                        key={item.id}
                        className={`px-3 py-2 flex items-center gap-2 text-xs ${
                            i === activeIndex ? "bg-[#21262d]" : ""
                        }`}
                        data-testid={`batch-item-${i}`}
                    >
                        {item.kind === "video" ? (
                            <FileVideo size={14} className="text-[#00d4ff] flex-shrink-0" />
                        ) : (
                            <FileImage size={14} className="text-[#a8ff3e] flex-shrink-0" />
                        )}
                        <div className="flex-1 min-w-0">
                            <div className="truncate font-mono text-[11px]">
                                {item.name}
                            </div>
                            <div className="text-[10px] text-[#8b949e] flex items-center gap-1 mt-0.5">
                                {STATUS_ICON[item.status]}
                                <span>{item.status}</span>
                                {item.status === "processing" && item.progress != null && (
                                    <span className="text-[#a8ff3e]">
                                        {Math.round(item.progress * 100)}%
                                    </span>
                                )}
                            </div>
                        </div>
                        {item.status === "done" && (
                            <button
                                onClick={() => onDownload(i)}
                                className="text-[10px] font-mono uppercase text-[#a8ff3e] hover:underline"
                                data-testid={`batch-download-${i}`}
                            >
                                Save
                            </button>
                        )}
                        <button
                            onClick={() => onRemove(i)}
                            className="text-[#8b949e] hover:text-red-400"
                            data-testid={`batch-remove-${i}`}
                        >
                            <X size={12} />
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );
}
