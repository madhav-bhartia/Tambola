from fastapi import APIRouter
from pydantic import BaseModel

from services.auth_service import login, register

router = APIRouter()


class UserAuthData(BaseModel):
    username: str
    password: str


class RegisterResponse(BaseModel):
    message: str
    player_id: str


class LoginResponse(BaseModel):
    player_id: str
    username: str


@router.post("/api/auth/register", response_model=RegisterResponse)
async def register_user(data: UserAuthData) -> RegisterResponse:
    player_id = await register(username=data.username, password=data.password)
    return RegisterResponse(message="Account created successfully.", player_id=player_id)


@router.post("/api/auth/login", response_model=LoginResponse)
async def login_user(data: UserAuthData) -> LoginResponse:
    player_id, username = await login(username=data.username, password=data.password)
    return LoginResponse(player_id=player_id, username=username)
