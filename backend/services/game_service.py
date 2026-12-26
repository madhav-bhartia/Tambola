from database.db import insert_match_history_record
from exceptions import (
    GameAlreadyStartedError,
    GameNotStartedError,
    NotRoomHostError,
    PlayerNotFoundError,
    TicketNotFoundError,
)
from models.game import Game
from services.draw_service import draw_number
from services.room_service import ACTIVE_ROOMS, fetch_room
from services.ticket_service import ticket_generator
from services.winner_service import claim_win


def start_game(room_id: str, host_id: str) -> None:
    room = fetch_room(room_id=room_id)
    if room.host_id != host_id:
        raise NotRoomHostError()
    if room.status != "waiting":
        raise GameAlreadyStartedError()

    room.status = "active"
    room.game = Game(
        max_full_houses=room.max_full_houses,
        early_5=room.early_5_enabled,
        first_row=room.first_row_enabled,
        second_row=room.second_row_enabled,
        third_row=room.third_row_enabled,
        corners=room.corners_enabled,
    )
    room.game.status = "in_progress"

    for player in room.players.values():
        player.ticket = ticket_generator()
        player.marked_nums = set()


def draw_a_number(room_id: str, host_id: str) -> int:
    room = fetch_room(room_id=room_id)
    if room.host_id != host_id:
        raise NotRoomHostError()
    if room.status != "active" or room.game is None:
        raise GameNotStartedError()

    return draw_number(
        remaining_numbers=room.game.remaining_numbers,
        drawn_numbers=room.game.drawn_numbers,
    )


async def claim_a_win(
    room_id: str,
    p_id: str,
    win_type: str,
    marked_nums: list[int],
    *,
    auto_end: bool = True,
) -> dict[str, bool | str | list[str]]:
    room = fetch_room(room_id=room_id)
    if room.status != "active" or room.game is None:
        raise GameNotStartedError()

    player = room.players.get(p_id)
    if not player:
        raise PlayerNotFoundError()
    if player.ticket is None:
        raise TicketNotFoundError()

    player.marked_nums = set(marked_nums)
    enabled_rules = {
        "early_5": room.game.early_5_isEnabled,
        "first_row": room.game.first_row_isEnabled,
        "second_row": room.game.second_row_isEnabled,
        "third_row": room.game.third_row_isEnabled,
        "corners": room.game.corners_isEnabled,
        "full_house": True,
    }

    claim_result = claim_win(
        winners=room.game.winners,
        player_id=player.id,
        claim_win_type=win_type,
        ticket=player.ticket,
        marked_nums=player.marked_nums,
        drawn_nums=set(room.game.drawn_numbers),
        max_full_house=room.game.max_full_houses,
        enabled_rules=enabled_rules,
    )

    if claim_result.get("IS_GAME_OVER") and auto_end:
        await end_game(room_id=room_id)
        claim_result["message"] = "All Full Houses claimed. Game Over!"

    return claim_result


async def end_game(room_id: str) -> None:
    room = fetch_room(room_id=room_id)
    room.status = "ended"
    if room.game is not None:
        room.game.status = "completed"
        await insert_match_history_record(
            room_id=room.id,
            host_id=room.host_id,
            winners=room.game.winners,
        )
    ACTIVE_ROOMS.pop(room.id, None)
