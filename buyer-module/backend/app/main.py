from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database import Base, engine
from app import models
from app.auth_routes import router as auth_router

# Create independent Buyer database tables
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="QUORUM Buyer API",
    description="Independent backend for the QUORUM Buyer Portal",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5174",
        "http://127.0.0.1:5174",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)


@app.get("/")
def home():
    return {
        "message": "QUORUM Buyer API is running!",
        "module": "Buyer",
        "status": "healthy",
    }


@app.get("/api/health")
def health():
    return {"status": "healthy"}
