from models.player import Player
from models.game import Game


class Room:
    def __init__(self, id: str, host_id: str):
        self.id: str = id
        self.host_id: str = host_id
        self.players: dict[str, Player] = {}
        self.player_names: dict[str, str] = {}
        self.game: Game | None = None
        self.status: str = "waiting"  # waiting | active | ended

        # Lobby Configs
        self.max_full_houses: int = 1
        self.early_5_enabled: bool = True
        self.first_row_enabled: bool = True
        self.second_row_enabled: bool = True
        self.third_row_enabled: bool = True
        self.corners_enabled: bool = True
