from fastapi import FastAPI, APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import requests
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List
import uuid
from datetime import datetime, timezone


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI(title="ScrubMark API")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


# ---------------- Models ----------------
class StatusCheck(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    client_name: str
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class StatusCheckCreate(BaseModel):
    client_name: str


# ---------------- Routes ----------------
@api_router.get("/")
async def root():
    return {"app": "ScrubMark", "status": "ok"}


@api_router.get("/health")
async def health():
    return {"ok": True}


@api_router.post("/status", response_model=StatusCheck)
async def create_status_check(input: StatusCheckCreate):
    status_obj = StatusCheck(**input.model_dump())
    doc = status_obj.model_dump()
    doc['timestamp'] = doc['timestamp'].isoformat()
    await db.status_checks.insert_one(doc)
    return status_obj


@api_router.get("/status", response_model=List[StatusCheck])
async def get_status_checks():
    status_checks = await db.status_checks.find({}, {"_id": 0}).to_list(1000)
    for check in status_checks:
        if isinstance(check['timestamp'], str):
            check['timestamp'] = datetime.fromisoformat(check['timestamp'])
    return status_checks


# Simple CORS-friendly URL proxy so the frontend can pull remote media. Streams
# the response so large videos are not loaded entirely into memory.
ALLOWED_SCHEMES = ("http://", "https://")
MAX_BYTES = 2 * 1024 * 1024 * 1024  # 2 GB hard cap


@api_router.get("/url-proxy")
async def url_proxy(u: str = Query(..., min_length=8)):
    if not u.startswith(ALLOWED_SCHEMES):
        raise HTTPException(status_code=400, detail="Only http(s) URLs supported")
    try:
        r = requests.get(u, stream=True, timeout=30, headers={
            "User-Agent": "Mozilla/5.0 (compatible; ScrubMark/1.0)"
        })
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


# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
