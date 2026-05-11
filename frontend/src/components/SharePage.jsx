import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import axios from "axios";
import { Wand2 } from "lucide-react";
import BeforeAfterSlider from "./BeforeAfterSlider";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export default function SharePage() {
    const { id } = useParams();
    const [record, setRecord] = useState(null);
    const [err, setErr] = useState(null);

    useEffect(() => {
        axios
            .get(`${API}/shares/${id}`)
            .then((r) => setRecord(r.data))
            .catch((e) =>
                setErr(e?.response?.data?.detail || e.message || "Failed to load")
            );
    }, [id]);

    return (
        <div className="min-h-screen w-full bg-[#0d1117] text-white flex flex-col">
            <header className="h-14 border-b border-[#30363d] flex items-center justify-between px-6">
                <Link
                    to="/"
                    className="flex items-center gap-2 hover:opacity-90"
                    data-testid="share-home-link"
                >
                    <div className="w-8 h-8 bg-[#a8ff3e] rounded-sm grid place-items-center text-black">
                        <Wand2 size={16} strokeWidth={2.5} />
                    </div>
                    <div>
                        <div className="font-bold tracking-tight leading-none">
                            ScrubMark
                        </div>
                        <div className="font-mono text-[10px] text-[#8b949e] tracking-widest uppercase mt-0.5">
                            Shared Result
                        </div>
                    </div>
                </Link>
                <Link
                    to="/"
                    className="font-mono text-[11px] uppercase tracking-wider text-[#a8ff3e] hover:underline"
                    data-testid="share-try-it"
                >
                    Clean your own &rarr;
                </Link>
            </header>

            <main className="flex-1 grid place-items-center p-6">
                {err && (
                    <div
                        className="text-sm text-red-400 font-mono"
                        data-testid="share-error"
                    >
                        {err}
                    </div>
                )}
                {!record && !err && (
                    <div className="text-[#8b949e] font-mono text-sm">Loading…</div>
                )}
                {record && (
                    <div className="flex flex-col items-center gap-6 max-w-full">
                        {record.title && (
                            <div className="text-lg font-medium">{record.title}</div>
                        )}
                        {record.media_kind === "image" ? (
                            <div data-testid="share-slider">
                                <BeforeAfterSlider
                                    beforeSrc={`${API}/shares/${id}/file/before`}
                                    afterSrc={`${API}/shares/${id}/file/after`}
                                />
                            </div>
                        ) : (
                            <div className="grid md:grid-cols-2 gap-4 max-w-5xl">
                                <figure>
                                    <figcaption className="font-mono text-[11px] tracking-widest uppercase text-[#8b949e] mb-2">
                                        Before
                                    </figcaption>
                                    <video
                                        src={`${API}/shares/${id}/file/before`}
                                        controls
                                        className="max-h-[70vh] max-w-full"
                                        data-testid="share-video-before"
                                    />
                                </figure>
                                <figure>
                                    <figcaption className="font-mono text-[11px] tracking-widest uppercase text-[#a8ff3e] mb-2">
                                        After
                                    </figcaption>
                                    <video
                                        src={`${API}/shares/${id}/file/after`}
                                        controls
                                        className="max-h-[70vh] max-w-full"
                                        data-testid="share-video-after"
                                    />
                                </figure>
                            </div>
                        )}
                    <div className="font-mono text-[10px] text-[#8b949e] tracking-widest uppercase flex items-center gap-3">
                        <span>Made with ScrubMark · {record.created_at?.slice(0, 10)}</span>
                        {typeof record.views === "number" && (
                            <span
                                className="px-2 py-0.5 bg-[#161b22] border border-[#30363d] rounded-sm text-[#a8ff3e] flex items-center gap-1.5"
                                data-testid="share-views-badge"
                            >
                                <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#a8ff3e] animate-pulse" />
                                <span>{record.views.toLocaleString()} view{record.views === 1 ? "" : "s"}</span>
                            </span>
                        )}
                    </div>
                    </div>
                )}
            </main>
        </div>
    );
}
