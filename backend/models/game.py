class Game:
    def __init__(self,
                 max_full_houses: int,
                 early_5: bool,
                 first_row: bool,
                 second_row: bool,
                 third_row: bool,
                 corners: bool):
        self.remaining_numbers: list[int] = list(range(1, 91))
        self.drawn_numbers:list[int] = []
        self.id: int = int()
        self.status: str = "not_started" # not_started | in_progress | completed
        self.max_full_houses = max_full_houses
        self.early_5_isEnabled = early_5
        self.first_row_isEnabled = first_row
        self.second_row_isEnabled = second_row
        self.third_row_isEnabled = third_row
        self.corners_isEnabled = corners
        self.winners: dict[str, str | list[str] | None] = {
            "early_5": None,
            "first_row": None,
            "second_row": None,
            "third_row": None,
            "full_house": [],
            "corners": None
        }
