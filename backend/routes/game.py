from fastapi import APIRouter
from pydantic import BaseModel

from exceptions import AllNumbersDrawnError, PrizeNotClaimedError
from services.game_service import claim_a_win, draw_a_number, end_game, start_game

router = APIRouter()


class HostID(BaseModel):
    host_id: str


class Claim(BaseModel):
    player_id: str
    claim_type: str
    player_marked_numbers: list[int]


class StartResponse(BaseModel):
    message: str


class DrawResponse(BaseModel):
    number: int


class ClaimResponse(BaseModel):
    isGameOver: bool
    message: str
    swept_prizes: list[str] = []


@router.post("/api/rooms/{room_id}/game/start", response_model=StartResponse)
def api_start_game(room_id: str, host: HostID):
    start_game(room_id=room_id, host_id=host.host_id)
    return StartResponse(message="The game has started!")


@router.post("/api/rooms/{room_id}/game/draw", response_model=DrawResponse)
async def api_draw(room_id: str, host: HostID) -> DrawResponse:
    try:
        drawn_number = draw_a_number(room_id=room_id, host_id=host.host_id)
    except (AllNumbersDrawnError, PrizeNotClaimedError):
        await end_game(room_id=room_id)
        raise
    return DrawResponse(number=drawn_number)


@router.post("/api/rooms/{room_id}/game/claim", response_model=ClaimResponse)
async def api_claim(data: Claim, room_id: str) -> ClaimResponse:
    response = await claim_a_win(
        room_id=room_id,
        p_id=data.player_id,
        win_type=data.claim_type,
        marked_nums=data.player_marked_numbers,
    )
    return ClaimResponse(
        isGameOver=bool(response.get("IS_GAME_OVER", False)),
        message=str(response.get("message", "Prize processed successfully!")),
        swept_prizes=list(response.get("swept_prizes", [])),
    )
