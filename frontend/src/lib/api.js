/**
 * Lightweight API helpers (transcode + share).
 */
import axios from "axios";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export async function transcodeOnServer(blob, target, quality = "balanced") {
    const fd = new FormData();
    fd.append("file", blob, "input.webm");
    fd.append("target", target);
    fd.append("quality", quality);
    const resp = await axios.post(`${API}/transcode`, fd, {
        responseType: "blob",
    });
    return resp.data;
}
