from fastapi import FastAPI
from starlette.middleware.cors import CORSMiddleware

from core import client, run_seed
from routers import ai
from routers import analytics
from routers import auth
from routers import batteries
from routers import billing
from routers import complaints
from routers import public
from routers import crm
from routers import drivers
from routers import employees
from routers import entries
from routers import finance
from routers import fleet
from routers import fuel
from routers import reference
from routers import reminders
from routers import safety
from routers import scorecard
from routers import security
from routers import settings
from routers import staff
from routers import storage
from routers import timeclock
from routers import training

app = FastAPI()

app.include_router(ai.router, prefix="/api")
app.include_router(analytics.router, prefix="/api")
app.include_router(auth.router, prefix="/api")
app.include_router(batteries.router, prefix="/api")
app.include_router(billing.router, prefix="/api")
app.include_router(complaints.router, prefix="/api")
app.include_router(public.router, prefix="/api")
app.include_router(crm.router, prefix="/api")
app.include_router(drivers.router, prefix="/api")
app.include_router(employees.router, prefix="/api")
app.include_router(entries.router, prefix="/api")
app.include_router(finance.router, prefix="/api")
app.include_router(fleet.router, prefix="/api")
app.include_router(fuel.router, prefix="/api")
app.include_router(reference.router, prefix="/api")
app.include_router(reminders.router, prefix="/api")
app.include_router(safety.router, prefix="/api")
app.include_router(scorecard.router, prefix="/api")
app.include_router(security.router, prefix="/api")
app.include_router(settings.router, prefix="/api")
app.include_router(staff.router, prefix="/api")
app.include_router(storage.router, prefix="/api")
app.include_router(timeclock.router, prefix="/api")
app.include_router(training.router, prefix="/api")

app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=["*"],
                   allow_methods=["*"], allow_headers=["*"])


@app.on_event("startup")
async def startup():
    await run_seed()


@app.on_event("shutdown")
async def shutdown():
    client.close()
