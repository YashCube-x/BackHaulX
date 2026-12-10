"""Version 1 API router aggregation."""

from fastapi import APIRouter

from app.api.v1.admin import router as admin_router
from app.api.v1.auth import router as auth_router
from app.api.v1.bot import router as bot_router
from app.api.v1.consignments import router as consignments_router
from app.api.v1.disputes import router as disputes_router
from app.api.v1.drivers import router as drivers_router
from app.api.v1.hub import router as hub_router
from app.api.v1.payments import router as payments_router
from app.api.v1.trips import router as trips_router
from app.api.v1.uploads import router as uploads_router

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(auth_router)
api_v1_router.include_router(drivers_router)
api_v1_router.include_router(admin_router)
api_v1_router.include_router(uploads_router)
api_v1_router.include_router(consignments_router)
api_v1_router.include_router(disputes_router)
api_v1_router.include_router(trips_router)
api_v1_router.include_router(payments_router)
api_v1_router.include_router(hub_router)
api_v1_router.include_router(bot_router)
