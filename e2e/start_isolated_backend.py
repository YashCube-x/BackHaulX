"""Start an isolated BackHaulX FastAPI backend using a fresh temporary SQLite DB for E2E tests."""

import asyncio
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
TMP_DIR = Path(__file__).resolve().parent / ".tmp"
DB_FILE = TMP_DIR / "e2e_test.db"
UPLOAD_DIR = TMP_DIR / "uploads"

if TMP_DIR.exists():
    shutil.rmtree(TMP_DIR, ignore_errors=True)
TMP_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

os.environ["ENVIRONMENT"] = "test"
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{DB_FILE.as_posix()}"
os.environ["REDIS_URL"] = "redis://127.0.0.1:6399/0"
os.environ["OSRM_BASE_URL"] = ""
os.environ["JWT_SECRET"] = "e2e-isolated-test-secret-key-at-least-32-chars"
os.environ["UPLOAD_DIR"] = str(UPLOAD_DIR)
os.environ["ENFORCE_GEOFENCE"] = "false"
os.environ["CORS_ORIGINS"] = "http://localhost:3100,http://127.0.0.1:3100,http://localhost:3000,http://127.0.0.1:3000"

sys.path.insert(0, str(BACKEND_DIR))
os.chdir(BACKEND_DIR)

from app.seed import seed_database  # noqa: E402
import uvicorn  # noqa: E402

if __name__ == "__main__":
    # Apply Alembic migrations before seeding so the isolated SQLite DB matches the latest schema.
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)
    asyncio.run(seed_database())
    port = int(os.environ.get("E2E_BACKEND_PORT", "8100"))
    uvicorn.run("app.main:app", host="127.0.0.1", port=port, log_level="warning")
