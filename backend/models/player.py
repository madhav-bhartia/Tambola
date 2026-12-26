class Player:
    def __init__(self, id: str, name: str):
        self.id: str = id
        self.name: str = name
        self.is_connected: bool = True
        self.ticket: list[list[int | str]] = None
        self.marked_nums: set[int] = set()
