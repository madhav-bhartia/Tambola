from exceptions import (
    InvalidSettingsError,
    NotRoomHostError,
    PlayerNotFoundError,
    RoomAlreadyExistsError,
    RoomLockedError,
    RoomNotFoundError,
)
from models.player import Player
from models.room import Room

ACTIVE_ROOMS: dict[str, Room] = {}


def fetch_room(room_id: str) -> Room:
    room = ACTIVE_ROOMS.get(room_id)
    if not room:
        raise RoomNotFoundError()
    return room


def create_room(id: str, player_id: str, player_name: str) -> Room:
    if id in ACTIVE_ROOMS:
        raise RoomAlreadyExistsError(id)

    host = Player(id=player_id, name=player_name)
    room = Room(id=id, host_id=host.id)
    room.game = None
    room.status = "waiting"
    room.players[host.id] = host
    room.player_names[host.id] = host.name
    ACTIVE_ROOMS[room.id] = room
    return room


def add_player_to_room(room_id: str, player_id: str, player_name: str) -> Room:
    room = fetch_room(room_id=room_id)

    existing = room.players.get(player_id)
    if existing is not None:
        existing.is_connected = True
        existing.name = player_name
        room.player_names[player_id] = player_name
        return room

    if room.status != "waiting":
        raise RoomLockedError()

    room.players[player_id] = Player(id=player_id, name=player_name)
    room.player_names[player_id] = player_name
    return room


def remove_player_from_room(room_id: str, player_id: str) -> Room | None:
    room = fetch_room(room_id=room_id)
    removed_player = room.players.pop(player_id, None)

    if not removed_player:
        raise PlayerNotFoundError()

    if player_id == room.host_id and room.players:
        room.host_id = next(iter(room.players.keys()))
        return room

    if not room.players:
        ACTIVE_ROOMS.pop(room.id, None)
        return None

    return room


def update_settings(
    room_id: str,
    player_id: str,
    max_full_houses: int,
    early_5: bool,
    first_row: bool,
    second_row: bool,
    third_row: bool,
    corners: bool,
) -> Room:
    room = fetch_room(room_id=room_id)
    if room.host_id != player_id:
        raise NotRoomHostError()
    if room.status != "waiting":
        raise RoomLockedError("Settings cannot be modified after the game has started.")
    if isinstance(max_full_houses, bool) or not isinstance(max_full_houses, int) or not (1 <= max_full_houses <= 5):
        raise InvalidSettingsError("max_full_houses must be an integer between 1 and 5.")

    room.max_full_houses = max_full_houses
    room.early_5_enabled = bool(early_5)
    room.first_row_enabled = bool(first_row)
    room.second_row_enabled = bool(second_row)
    room.third_row_enabled = bool(third_row)
    room.corners_enabled = bool(corners)
    return room


def list_open_rooms() -> list[dict]:
    open_rooms: list[dict] = []
    for room in ACTIVE_ROOMS.values():
        if room.status != "waiting":
            continue
        host_player = room.players.get(room.host_id)
        host_name = room.player_names.get(room.host_id) or (host_player.name if host_player else room.host_id)
        open_rooms.append({
            "room_id": room.id,
            "host_id": room.host_id,
            "host_name": host_name,
            "player_count": len(room.players),
            "status": room.status,
            "max_full_houses": room.max_full_houses,
        })
    return open_rooms


def resolve_player_name(room: Room, player_id: str) -> str:
    if player_id in room.player_names:
        return room.player_names[player_id]
    player = room.players.get(player_id)
    if player:
        return player.name
    return player_id


def resolve_winners(room: Room) -> dict:
    raw = room.game.winners if room.game else {}
    resolved: dict[str, dict[str, str] | list[dict[str, str]] | None] = {}
    for prize in ("early_5", "first_row", "second_row", "third_row", "corners"):
        pid = raw.get(prize)
        resolved[prize] = {"id": pid, "name": resolve_player_name(room, pid)} if pid else None

    fh_list = raw.get("full_house") or []
    resolved["full_house"] = [{"id": pid, "name": resolve_player_name(room, pid)} for pid in fh_list]
    return resolved


def build_ws_snapshot(room: Room, *, status_override: str | None = None) -> dict:
    drawn = list(room.game.drawn_numbers) if room.game else []
    remaining_count = len(room.game.remaining_numbers) if room.game else 90
    return {
        "room_id": room.id,
        "host_id": room.host_id,
        "status": status_override if status_override is not None else room.status,
        "players": [
            {
                "id": p.id,
                "name": p.name,
                "is_host": p.id == room.host_id,
                "is_connected": p.is_connected,
            }
            for p in room.players.values()
        ],
        "settings": {
            "max_full_houses": room.max_full_houses,
            "early_5_enabled": room.early_5_enabled,
            "first_row_enabled": room.first_row_enabled,
            "second_row_enabled": room.second_row_enabled,
            "third_row_enabled": room.third_row_enabled,
            "corners_enabled": room.corners_enabled,
        },
        "drawn_numbers": drawn,
        "current_number": drawn[-1] if drawn else None,
        "remaining_count": remaining_count,
        "winners": resolve_winners(room),
    }


def build_sync_payload(room: Room, player_id: str) -> dict:
    player = room.players.get(player_id)
    game_payload = None
    if room.game is not None:
        drawn = list(room.game.drawn_numbers)
        game_payload = {
            "status": room.game.status,
            "drawn_numbers": drawn,
            "current_number": drawn[-1] if drawn else None,
            "remaining_count": len(room.game.remaining_numbers),
            "winners": resolve_winners(room),
            "ticket": player.ticket if player else None,
            "marked_numbers": sorted(player.marked_nums) if player else [],
        }

    return {
        "room_id": room.id,
        "host_id": room.host_id,
        "status": room.status,
        "players": [
            {
                "id": p.id,
                "name": p.name,
                "is_host": p.id == room.host_id,
                "is_connected": p.is_connected,
            }
            for p in room.players.values()
        ],
        "settings": {
            "max_full_houses": room.max_full_houses,
            "early_5_enabled": room.early_5_enabled,
            "first_row_enabled": room.first_row_enabled,
            "second_row_enabled": room.second_row_enabled,
            "third_row_enabled": room.third_row_enabled,
            "corners_enabled": room.corners_enabled,
        },
        "game": game_payload,
    }
