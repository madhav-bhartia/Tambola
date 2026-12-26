import sys
from contextlib import asynccontextmanager
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import uvicorn
from fastapi import FastAPI, Request, responses
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from database.db import init_db
from exceptions import BaseError
from routes import auth, game, room
from websocket import game_socket


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    yield


app = FastAPI(title="Tambola Multiplayer API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router=auth.router, tags=["Authentication"])
app.include_router(router=game.router, tags=["Game Execution"])
app.include_router(router=room.router, tags=["Rooms"])
app.include_router(router=game_socket.router, tags=["Websocket"])


@app.exception_handler(BaseError)
async def exception_handler(request: Request, exc: BaseError):
    return responses.JSONResponse(
        status_code=400,
        content={"status": False, "reason": exc.reason.value, "message": exc.message},
    )


FRONTEND_DIR = BACKEND_DIR.parent / "frontend"
if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")


if __name__ == "__main__":
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
