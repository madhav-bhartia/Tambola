from fastapi import APIRouter
from pydantic import BaseModel

from database.db import get_recent_matches
from services.room_service import (
    add_player_to_room,
    build_sync_payload,
    build_ws_snapshot,
    create_room,
    fetch_room,
    list_open_rooms,
    remove_player_from_room,
    update_settings,
)
from websocket.game_socket import manager

router = APIRouter()


class CreateRoom(BaseModel):
    room_id: str
    player_id: str
    player_name: str


class JoinRoom(BaseModel):
    player_id: str
    player_name: str


class LeaveRoom(BaseModel):
    player_id: str


class UpdateSettings(BaseModel):
    player_id: str
    max_full_houses: int
    early_5: bool
    first_row: bool
    second_row: bool
    third_row: bool
    corners: bool


class RoomStateResponse(BaseModel):
    room_id: str
    host_id: str
    status: str
    players: list[str]
    max_full_houses: int
    early_5_enabled: bool
    first_row_enabled: bool
    second_row_enabled: bool
    third_row_enabled: bool
    corners_enabled: bool


class RoomDeletedResponse(BaseModel):
    message: str


def build_room_state_response(room) -> dict:
    return {
        "room_id": room.id,
        "host_id": room.host_id,
        "status": room.status,
        "players": [p.id for p in room.players.values()],
        "max_full_houses": room.max_full_houses,
        "early_5_enabled": room.early_5_enabled,
        "first_row_enabled": room.first_row_enabled,
        "second_row_enabled": room.second_row_enabled,
        "third_row_enabled": room.third_row_enabled,
        "corners_enabled": room.corners_enabled,
    }


async def _broadcast_room_state(room) -> None:
    if manager.has_connections(room.id):
        await manager.broadcast_to_room(
            room.id,
            {"event": "ROOM_STATE", **build_ws_snapshot(room)},
        )


@router.get("/api/rooms")
async def api_list_rooms() -> dict:
    return {"rooms": list_open_rooms()}


@router.get("/api/history")
async def api_history(limit: int = 20) -> dict:
    safe_limit = max(1, min(limit, 100))
    matches = await get_recent_matches(limit=safe_limit)
    return {"matches": matches}


@router.post("/api/rooms/create", response_model=RoomStateResponse)
async def api_create_room(data: CreateRoom):
    room = create_room(id=data.room_id, player_id=data.player_id, player_name=data.player_name)
    await _broadcast_room_state(room)
    return build_room_state_response(room=room)


@router.post("/api/rooms/{room_id}/join", response_model=RoomStateResponse)
async def api_join(room_id: str, data: JoinRoom):
    room = add_player_to_room(room_id=room_id, player_id=data.player_id, player_name=data.player_name)
    await _broadcast_room_state(room)
    return build_room_state_response(room=room)


@router.post("/api/rooms/{room_id}/remove", response_model=RoomStateResponse | RoomDeletedResponse)
async def api_remove(room_id: str, data: LeaveRoom):
    room = remove_player_from_room(room_id=room_id, player_id=data.player_id)
    if room is None:
        return RoomDeletedResponse(message="Room closed because all players left.")
    await _broadcast_room_state(room)
    return build_room_state_response(room=room)


@router.post("/api/rooms/{room_id}/settingsUpdate", response_model=RoomStateResponse)
async def api_update_settings(room_id: str, data: UpdateSettings):
    room = update_settings(
        room_id=room_id,
        player_id=data.player_id,
        max_full_houses=data.max_full_houses,
        early_5=data.early_5,
        first_row=data.first_row,
        second_row=data.second_row,
        third_row=data.third_row,
        corners=data.corners,
    )
    await _broadcast_room_state(room)
    return build_room_state_response(room=room)


@router.get("/api/rooms/{room_id}/sync/{player_id}")
async def api_sync_room(room_id: str, player_id: str) -> dict:
    room = fetch_room(room_id=room_id)
    return build_sync_payload(room=room, player_id=player_id)
