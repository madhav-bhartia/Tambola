import json

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from exceptions import AllNumbersDrawnError, BaseError, PrizeNotClaimedError
from services.game_service import claim_a_win, draw_a_number, end_game, start_game
from services.room_service import (
    build_ws_snapshot,
    fetch_room,
    resolve_player_name,
    update_settings,
)

router = APIRouter()


class RoomConnectionManager:
    def __init__(self):
        # Structure: { room_id: { player_id: WebSocket } }
        self.active_connections: dict[str, dict[str, WebSocket]] = {}

    def has_connections(self, room_id: str) -> bool:
        return bool(self.active_connections.get(room_id))

    async def connect(self, room_id: str, player_id: str, websocket: WebSocket):
        await websocket.accept()
        if room_id not in self.active_connections:
            self.active_connections[room_id] = {}
        self.active_connections[room_id][player_id] = websocket

    def disconnect(self, room_id: str, player_id: str, websocket: WebSocket | None = None):
        room_conns = self.active_connections.get(room_id)
        if not room_conns:
            return
        current = room_conns.get(player_id)
        if current is None:
            return
        if websocket is not None and current is not websocket:
            return
        del room_conns[player_id]
        if not room_conns:
            del self.active_connections[room_id]

    async def broadcast_to_room(self, room_id: str, payload: dict):
        room_conns = self.active_connections.get(room_id)
        if not room_conns:
            return
        for connection in list(room_conns.values()):
            try:
                await connection.send_json(payload)
            except Exception:
                pass

    async def send_to_player(self, room_id: str, player_id: str, payload: dict):
        room_conns = self.active_connections.get(room_id)
        if room_conns and player_id in room_conns:
            try:
                await room_conns[player_id].send_json(payload)
            except Exception:
                pass


manager = RoomConnectionManager()


@router.websocket("/ws/rooms/{room_id}/{player_id}")
async def websocket_endpoint(websocket: WebSocket, room_id: str, player_id: str):
    try:
        room = fetch_room(room_id)
    except BaseError as exc:
        await websocket.accept()
        await websocket.send_json({
            "event": "ERROR",
            "reason": exc.reason.value,
            "message": exc.message,
        })
        await websocket.close()
        return

    if player_id not in room.players:
        await websocket.accept()
        await websocket.send_json({
            "event": "ERROR",
            "reason": "PLAYER_NOT_FOUND",
            "message": "Join room via HTTP route first.",
        })
        await websocket.close()
        return

    await manager.connect(room_id, player_id, websocket)
    player = room.players[player_id]
    player.is_connected = True

    try:
        snapshot = build_ws_snapshot(room)
        await manager.broadcast_to_room(room_id, {
            "event": "ROOM_STATE",
            **snapshot,
        })

        if room.game is not None and player.ticket is not None:
            await manager.send_to_player(room_id, player_id, {
                "event": "GAME_STARTED",
                "ticket": player.ticket,
                **snapshot,
            })

        while True:
            data = await websocket.receive_text()
            try:
                payload = json.loads(data)
                if not isinstance(payload, dict):
                    raise ValueError("Payload must be a JSON object.")
            except (json.JSONDecodeError, ValueError):
                await manager.send_to_player(room_id, player_id, {
                    "event": "ERROR",
                    "reason": "INVALID_PAYLOAD",
                    "message": "Invalid JSON message payload.",
                })
                continue

            action = payload.get("action")

            try:
                if action == "UPDATE_SETTINGS":
                    updated_room = update_settings(
                        room_id=room_id,
                        player_id=player_id,
                        max_full_houses=payload.get("max_full_houses"),
                        early_5=payload.get("early_5", True),
                        first_row=payload.get("first_row", True),
                        second_row=payload.get("second_row", True),
                        third_row=payload.get("third_row", True),
                        corners=payload.get("corners", True),
                    )
                    await manager.broadcast_to_room(room_id, {
                        "event": "ROOM_STATE",
                        **build_ws_snapshot(updated_room),
                    })

                elif action == "START_GAME":
                    start_game(room_id=room_id, host_id=player_id)
                    room = fetch_room(room_id)
                    snapshot = build_ws_snapshot(room)

                    for p_id in list(manager.active_connections.get(room_id, {}).keys()):
                        p_obj = room.players.get(p_id)
                        if p_obj:
                            await manager.send_to_player(room_id, p_id, {
                                "event": "GAME_STARTED",
                                "ticket": p_obj.ticket,
                                **snapshot,
                            })

                elif action == "DRAW_NUMBER":
                    try:
                        drawn_number = draw_a_number(room_id=room_id, host_id=player_id)
                    except (AllNumbersDrawnError, PrizeNotClaimedError):
                        room = fetch_room(room_id)
                        final_snapshot = build_ws_snapshot(room, status_override="ended")
                        await end_game(room_id=room_id)
                        await manager.broadcast_to_room(room_id, {
                            "event": "GAME_OVER",
                            "reason": "ALL_NUMBERS_DRAWN",
                            "message": "All 90 numbers have been drawn. Game Over!",
                            **final_snapshot,
                        })
                    else:
                        room = fetch_room(room_id)
                        await manager.broadcast_to_room(room_id, {
                            "event": "NUMBER_DRAWN",
                            "number": drawn_number,
                            **build_ws_snapshot(room),
                        })

                elif action == "CLAIM_PRIZE":
                    claim_type = payload.get("claim_type")
                    marked_numbers = payload.get("marked_numbers", [])

                    pre_claim_room = fetch_room(room_id)
                    player_name = resolve_player_name(pre_claim_room, player_id)

                    response = await claim_a_win(
                        room_id=room_id,
                        p_id=player_id,
                        win_type=claim_type,
                        marked_nums=marked_numbers,
                        auto_end=False,
                    )

                    is_game_over = bool(response.get("IS_GAME_OVER", False))
                    swept_prizes = list(response.get("swept_prizes", []))
                    message = str(response.get("message", "Prize processed successfully!"))

                    room = fetch_room(room_id)
                    snapshot = build_ws_snapshot(
                        room,
                        status_override="ended" if is_game_over else None,
                    )

                    if is_game_over:
                        await end_game(room_id=room_id)

                    await manager.broadcast_to_room(room_id, {
                        "event": "PRIZE_CLAIM_RESULT",
                        "player_id": player_id,
                        "player_name": player_name,
                        "claim_type": claim_type,
                        "swept_prizes": swept_prizes,
                        "is_game_over": is_game_over,
                        "message": message,
                        **snapshot,
                    })

                    if is_game_over:
                        await manager.broadcast_to_room(room_id, {
                            "event": "GAME_OVER",
                            "reason": "ALL_FULL_HOUSES_CLAIMED",
                            "message": "All Full Houses claimed. Game Over!",
                            **snapshot,
                        })

                else:
                    await manager.send_to_player(room_id, player_id, {
                        "event": "ERROR",
                        "reason": "UNKNOWN_ACTION",
                        "message": f"Unknown action: {action}",
                    })

            except BaseError as exc:
                await manager.send_to_player(room_id, player_id, {
                    "event": "ERROR",
                    "reason": exc.reason.value,
                    "message": exc.message,
                })

    except WebSocketDisconnect:
        manager.disconnect(room_id, player_id, websocket=websocket)
        try:
            current_room = fetch_room(room_id)
            disconnected_player = current_room.players.get(player_id)
            if disconnected_player is not None:
                disconnected_player.is_connected = False
            await manager.broadcast_to_room(room_id, {
                "event": "ROOM_STATE",
                **build_ws_snapshot(current_room),
            })
        except BaseError:
            pass
    except Exception:
        manager.disconnect(room_id, player_id, websocket=websocket)
