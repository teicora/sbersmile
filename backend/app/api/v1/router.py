from fastapi import APIRouter, Depends

from app.api.v1.admin import router as admin_router
from app.api.v1.analytics import router as analytics_router
from app.api.v1.auth import router as auth_router
from app.api.v1.charity import router as charity_router
from app.api.v1.dashboard import router as dashboard_router
from app.api.v1.health import router as health_router
from app.api.v1.push import router as push_router
from app.api.v1.rewards import router as rewards_router
from app.api.v1.terminals import router as terminals_router
from app.api.v1.transactions import router as transactions_router
from app.api.v1.users import router as users_router
from app.core.security import validate_optional_bearer

api_router = APIRouter(dependencies=[Depends(validate_optional_bearer)])
api_router.include_router(health_router)
api_router.include_router(auth_router)
api_router.include_router(dashboard_router)
api_router.include_router(users_router)
api_router.include_router(terminals_router)
api_router.include_router(transactions_router)
api_router.include_router(rewards_router)
api_router.include_router(charity_router)
api_router.include_router(analytics_router)
api_router.include_router(push_router)
api_router.include_router(admin_router)
