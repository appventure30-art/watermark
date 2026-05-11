/**
 * Replicate API helper. The user's token is read from localStorage on each
 * call. The token never leaves the browser — requests go directly from the
 * client to api.replicate.com.
 *
 * NOTE: Replicate currently does NOT enable CORS for prediction endpoints,
 * so direct browser calls are blocked unless the user runs a proxy. We
 * still implement the request flow so that users with the right setup
 * (or who paste predictions output) can use it. If a network error occurs
 * the caller falls back to browser inpainting and notifies the user (per
 * the spec).
 */

const MODEL_VERSION =
    "8abccf52e7cba9f6e82317253f4a3549082e966db5584e92c808ece132037776"; // stability-ai/stable-diffusion-inpainting

export async function inpaintWithReplicate({ imageDataUrl, maskDataUrl, prompt = "" }) {
    const token = localStorage.getItem("scrubmark.replicateKey");
    if (!token) throw new Error("Missing Replicate API key");

    const body = {
        version: MODEL_VERSION,
        input: {
            image: imageDataUrl,
            mask: maskDataUrl,
            prompt: prompt || "background, clean, seamless, photorealistic",
            num_inference_steps: 25,
        },
    };

    const resp = await fetch("https://api.replicate.com/v1/predictions", {
        method: "POST",
        headers: {
            Authorization: `Token ${token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    });
    if (!resp.ok) {
        const txt = await resp.text();
        throw new Error(`Replicate error: ${resp.status} ${txt.slice(0, 200)}`);
    }
    const prediction = await resp.json();

    let status = prediction.status;
    let pred = prediction;
    let attempts = 0;
    while (
        (status === "starting" || status === "processing") &&
        attempts < 120
    ) {
        await new Promise((r) => setTimeout(r, 2000));
        const poll = await fetch(prediction.urls.get, {
            headers: { Authorization: `Token ${token}` },
        });
        pred = await poll.json();
        status = pred.status;
        attempts++;
    }

    if (status !== "succeeded") {
        throw new Error(`Replicate failed: ${status} ${pred.error || ""}`);
    }
    const outputUrl = Array.isArray(pred.output) ? pred.output[0] : pred.output;
    if (!outputUrl) throw new Error("No output from Replicate");
    return outputUrl;
}

export function buildMaskDataUrl(width, height, boxes) {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#ffffff";
    boxes.forEach((b) => ctx.fillRect(b.x, b.y, b.w, b.h));
    return c.toDataURL("image/png");
}
