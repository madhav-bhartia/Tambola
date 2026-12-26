import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

import aiosqlite

from exceptions import CosmicRayError, UserNotFoundError, UsernameTakenError

DB_FILE = Path(__file__).resolve().parent.parent / "tambola.db"


async def get_raw_connection():
    cx = await aiosqlite.connect(str(DB_FILE))
    await cx.execute("PRAGMA foreign_keys = ON;")
    await cx.execute("PRAGMA journal_mode = WAL;")
    return cx


async def init_db() -> None:
    async with get_db() as cx:
        cu = await cx.cursor()

        await cu.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id TEXT NOT NULL PRIMARY KEY,
            username TEXT NOT NULL UNIQUE,
            password TEXT NOT NULL
        );
        """)

        await cu.execute("""
        CREATE TABLE IF NOT EXISTS match_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            room_id TEXT NOT NULL,
            host_id TEXT NOT NULL,
            played_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        """)

        await cu.execute("""
        CREATE TABLE IF NOT EXISTS match_winners (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            match_id INTEGER NOT NULL,
            winner_id TEXT NOT NULL,
            prize_type TEXT NOT NULL,
            FOREIGN KEY (match_id) REFERENCES match_history(id) ON DELETE CASCADE
        );
        """)

        await cx.commit()


@asynccontextmanager
async def get_db():
    db = await get_raw_connection()
    try:
        yield db
    except Exception:
        await db.rollback()
        raise
    finally:
        await db.close()


async def insert_user(user_id: str, username: str, password: str) -> None:
    try:
        async with get_db() as db:
            cu = await db.cursor()
            await cu.execute(
                "INSERT INTO users (id, username, password) VALUES (?, ?, ?)",
                (user_id, username, password),
            )
            await db.commit()
    except aiosqlite.IntegrityError as error:
        if "users.username" in str(error):
            raise UsernameTakenError()
        raise CosmicRayError()


async def get_user_for_auth(username: str) -> tuple[str, str, str]:
    async with get_db() as db:
        cu = await db.cursor()
        await cu.execute(
            "SELECT id, username, password FROM users WHERE username = ?",
            (username,),
        )
        user_record = await cu.fetchone()
    if not user_record:
        raise UserNotFoundError()
    return user_record


async def insert_match_history_record(
    room_id: str,
    host_id: str,
    winners: dict[str, str | list[str] | None],
) -> int:
    async with get_db() as db:
        cu = await db.cursor()
        await cu.execute(
            "INSERT INTO match_history (room_id, host_id) VALUES (?, ?);",
            (room_id, host_id),
        )
        match_id = cu.lastrowid

        for prize_type, winner_data in winners.items():
            if not winner_data:
                continue

            if isinstance(winner_data, list):
                for single_winner_id in winner_data:
                    await cu.execute(
                        "INSERT INTO match_winners (match_id, winner_id, prize_type) VALUES (?, ?, ?);",
                        (match_id, single_winner_id, prize_type),
                    )
            else:
                await cu.execute(
                    "INSERT INTO match_winners (match_id, winner_id, prize_type) VALUES (?, ?, ?);",
                    (match_id, winner_data, prize_type),
                )

        await db.commit()
        return int(match_id)


async def get_recent_matches(limit: int = 20) -> list[dict]:
    async with get_db() as db:
        cu = await db.cursor()
        await cu.execute(
            "SELECT id, room_id, host_id, played_at FROM match_history ORDER BY played_at DESC, id DESC LIMIT ?;",
            (limit,),
        )
        match_rows = await cu.fetchall()
        if not match_rows:
            return []

        match_ids = [row[0] for row in match_rows]
        placeholders = ",".join("?" for _ in match_ids)
        await cu.execute(
            f"SELECT match_id, winner_id, prize_type FROM match_winners WHERE match_id IN ({placeholders}) ORDER BY id ASC;",
            match_ids,
        )
        winner_rows = await cu.fetchall()

        user_ids: set[str] = {row[2] for row in match_rows}
        user_ids.update(row[1] for row in winner_rows)

        user_map: dict[str, str] = {}
        if user_ids:
            u_placeholders = ",".join("?" for _ in user_ids)
            await cu.execute(
                f"SELECT id, username FROM users WHERE id IN ({u_placeholders});",
                list(user_ids),
            )
            for uid, uname in await cu.fetchall():
                user_map[uid] = uname

    winners_by_match: dict[int, dict[str, dict[str, str] | list[dict[str, str]] | None]] = {
        mid: {
            "early_5": None,
            "first_row": None,
            "second_row": None,
            "third_row": None,
            "corners": None,
            "full_house": [],
        }
        for mid in match_ids
    }

    for mid, wid, ptype in winner_rows:
        bucket = winners_by_match.get(mid)
        if bucket is None or ptype not in bucket:
            continue
        entry = {"id": wid, "name": user_map.get(wid, wid)}
        if ptype == "full_house":
            bucket["full_house"].append(entry)
        else:
            bucket[ptype] = entry

    return [
        {
            "id": mid,
            "room_id": room_id,
            "host_id": host_id,
            "host_name": user_map.get(host_id, host_id),
            "played_at": played_at,
            "winners": winners_by_match[mid],
        }
        for mid, room_id, host_id, played_at in match_rows
    ]


if __name__ == "__main__":
    asyncio.run(init_db())
