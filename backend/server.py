from fastapi import (
    FastAPI,
    APIRouter,
    HTTPException,
    Query,
    UploadFile,
    File,
    Form,
    Response,
)
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import requests
import subprocess
import tempfile
import uuid
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
from datetime import datetime, timezone

from storage import init_storage, put_object, get_object, APP_NAME


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# MongoDB
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

app = FastAPI(title="ScrubMark API")
api_router = APIRouter(prefix="/api")


# ---------------- Models ----------------
class StatusCheck(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    client_name: str
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class StatusCheckCreate(BaseModel):
    client_name: str


class ShareRecord(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    before_path: str
    after_path: str
    media_kind: str  # "image" | "video"
    before_content_type: str
    after_content_type: str
    title: Optional[str] = None
    created_at: str


# ---------------- Health / Status ----------------
@api_router.get("/")
async def root():
    return {"app": "ScrubMark", "status": "ok"}


@api_router.get("/health")
async def health():
    return {"ok": True, "storage": bool(init_storage())}


@api_router.post("/status", response_model=StatusCheck)
async def create_status_check(payload: StatusCheckCreate):
    status_obj = StatusCheck(**payload.model_dump())
    doc = status_obj.model_dump()
    doc["timestamp"] = doc["timestamp"].isoformat()
    await db.status_checks.insert_one(doc)
    return status_obj


@api_router.get("/status", response_model=List[StatusCheck])
async def get_status_checks():
    items = await db.status_checks.find({}, {"_id": 0}).to_list(1000)
    for it in items:
        if isinstance(it["timestamp"], str):
            it["timestamp"] = datetime.fromisoformat(it["timestamp"])
    return items


# ---------------- URL proxy ----------------
ALLOWED_SCHEMES = ("http://", "https://")
MAX_BYTES = 2 * 1024 * 1024 * 1024  # 2 GB
BLOCKED_HOSTS = ("127.", "localhost", "169.254.", "0.0.0.0", "::1")


@api_router.get("/url-proxy")
async def url_proxy(u: str = Query(..., min_length=8)):
    if not u.startswith(ALLOWED_SCHEMES):
        raise HTTPException(status_code=400, detail="Only http(s) URLs supported")
    # naive SSRF guard
    for blocked in BLOCKED_HOSTS:
        if blocked in u:
            raise HTTPException(status_code=400, detail="Disallowed host")
    try:
        r = requests.get(
            u,
            stream=True,
            timeout=30,
            headers={"User-Agent": "Mozilla/5.0 (compatible; ScrubMark/1.0)"},
        )
    except requests.RequestException as e:
        raise HTTPException(status_code=502, detail=f"Upstream error: {e}") from e
    if r.status_code != 200:
        raise HTTPException(status_code=r.status_code, detail="Upstream HTTP error")
    content_type = r.headers.get("content-type", "application/octet-stream")
    content_length = r.headers.get("content-length")
    if content_length and int(content_length) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Remote file exceeds 2GB")

    def iter_chunks():
        sent = 0
        for chunk in r.iter_content(chunk_size=64 * 1024):
            if not chunk:
                continue
            sent += len(chunk)
            if sent > MAX_BYTES:
                break
            yield chunk

    return StreamingResponse(
        iter_chunks(),
        media_type=content_type,
        headers={"Cache-Control": "no-store"},
    )


# ---------------- Video transcode (FFmpeg) ----------------
TRANSCODE_FORMATS = {
    "mp4": ("mp4", "libx264", "aac", "video/mp4"),
    "mov": ("mov", "libx264", "aac", "video/quicktime"),
    "webm": ("webm", "libvpx-vp9", "libopus", "video/webm"),
    "avi": ("avi", "mpeg4", "mp3", "video/x-msvideo"),
}
MAX_TRANSCODE_BYTES = 500 * 1024 * 1024  # 500 MB hard cap


@api_router.post("/transcode")
async def transcode(
    file: UploadFile = File(...),
    target: str = Form(...),
    quality: str = Form("balanced"),
):
    target = target.lower()
    if target not in TRANSCODE_FORMATS:
        raise HTTPException(status_code=400, detail="Unsupported target format")
    ext, vcodec, acodec, mime = TRANSCODE_FORMATS[target]
    data = await file.read()
    if len(data) > MAX_TRANSCODE_BYTES:
        raise HTTPException(
            status_code=413, detail="File too large to transcode (>500MB)"
        )
    crf = {"fast": "28", "balanced": "23", "best": "18"}.get(quality, "23")
    preset = {"fast": "veryfast", "balanced": "medium", "best": "slow"}.get(
        quality, "medium"
    )

    with tempfile.TemporaryDirectory() as tmp:
        in_path = os.path.join(tmp, "in.bin")
        out_path = os.path.join(tmp, f"out.{ext}")
        with open(in_path, "wb") as f:
            f.write(data)
        cmd = [
            "ffmpeg",
            "-y",
            "-i",
            in_path,
            "-c:v",
            vcodec,
        ]
        if vcodec == "libx264":
            cmd += ["-preset", preset, "-crf", crf, "-pix_fmt", "yuv420p"]
        elif vcodec == "libvpx-vp9":
            cmd += ["-b:v", "0", "-crf", crf]
        else:
            cmd += ["-q:v", "3"]
        cmd += ["-c:a", acodec, out_path]
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                timeout=300,
            )
        except subprocess.TimeoutExpired as e:
            raise HTTPException(status_code=504, detail="Transcode timeout") from e
        if proc.returncode != 0:
            err = proc.stderr.decode(errors="ignore")[-400:]
            raise HTTPException(status_code=500, detail=f"FFmpeg error: {err}")
        with open(out_path, "rb") as f:
            out_bytes = f.read()
    return Response(content=out_bytes, media_type=mime)


# ---------------- Share before/after ----------------
EXT_BY_MIME = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
    "video/x-msvideo": "avi",
}


@api_router.post("/shares")
async def create_share(
    before: UploadFile = File(...),
    after: UploadFile = File(...),
    media_kind: str = Form(...),
    title: Optional[str] = Form(None),
):
    if media_kind not in ("image", "video"):
        raise HTTPException(status_code=400, detail="Invalid media_kind")
    share_id = uuid.uuid4().hex[:12]

    async def _upload(side: str, f: UploadFile) -> tuple[str, str]:
        ct = f.content_type or "application/octet-stream"
        ext = EXT_BY_MIME.get(ct, (f.filename.split(".")[-1] if f.filename else "bin"))
        data = await f.read()
        if len(data) > 100 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Share file too large (>100MB)")
        path = f"{APP_NAME}/shares/{share_id}/{side}.{ext}"
        try:
            result = put_object(path, data, ct)
        except Exception as e:  # storage offline → 503
            raise HTTPException(status_code=503, detail=f"Storage error: {e}") from e
        return result["path"], ct

    before_path, before_ct = await _upload("before", before)
    after_path, after_ct = await _upload("after", after)

    record = {
        "id": share_id,
        "before_path": before_path,
        "after_path": after_path,
        "media_kind": media_kind,
        "before_content_type": before_ct,
        "after_content_type": after_ct,
        "title": title,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.shares.insert_one(record.copy())
    return {"id": share_id, "view_url": f"/share/{share_id}"}


@api_router.get("/shares/{share_id}")
async def get_share(share_id: str):
    rec = await db.shares.find_one({"id": share_id}, {"_id": 0})
    if not rec:
        raise HTTPException(status_code=404, detail="Share not found")
    rec["before_url"] = f"/api/shares/{share_id}/file/before"
    rec["after_url"] = f"/api/shares/{share_id}/file/after"
    return rec


@api_router.get("/shares/{share_id}/file/{side}")
async def get_share_file(share_id: str, side: str):
    if side not in ("before", "after"):
        raise HTTPException(status_code=400, detail="Invalid side")
    rec = await db.shares.find_one({"id": share_id}, {"_id": 0})
    if not rec:
        raise HTTPException(status_code=404, detail="Share not found")
    path = rec[f"{side}_path"]
    ct = rec[f"{side}_content_type"]
    try:
        data, _ = get_object(path)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Storage read failed: {e}") from e
    return Response(content=data, media_type=ct)


# ---------------- Mount + middleware ----------------
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)


@app.on_event("startup")
async def startup():
    if init_storage():
        logger.info("Object storage initialised")
    else:
        logger.warning("Object storage NOT initialised — share feature degraded")


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
