from enum import Enum


class ErrorReason(str, Enum):
    USERNAME_TAKEN = "USERNAME_TAKEN"
    LUCK_GO_BRRR = "LUCK_GO_BRRR"
    INVALID_CREDENTIALS = "INVALID_CREDENTIALS"
    USER_NOT_FOUND = "USER_NOT_FOUND"
    ROOM_NOT_FOUND = "ROOM_NOT_FOUND"
    ROOM_ALREADY_EXISTS = "ROOM_ALREADY_EXISTS"
    ROOM_LOCKED = "ROOM_LOCKED"
    NOT_HOST = "NOT_ROOM_HOST"
    GAME_NOT_STARTED = "GAME_NOT_STARTED"
    GAME_ALREADY_STARTED = "GAME_ALREADY_STARTED"
    TICKET_NOT_FOUND = "TICKET_NOT_FOUND"
    ALREADY_CLAIMED = "PRIZE_ALREADY_CLAIMED"
    INVALID_NUMBERS = "INVALID_MARKED_NUMBERS"
    PLAYER_NOT_FOUND = "PLAYER_NOT_FOUND"
    ALL_NUMBERS_DRAWN = "ALL_NUMBERS_DRAWN"
    RULE_DISABLED = "RULE_DISABLED"
    INVALID_SETTINGS = "INVALID_SETTINGS"


class BaseError(Exception):
    def __init__(self, message: str, reason: ErrorReason):
        super().__init__(message)
        self.message: str = message
        self.reason: ErrorReason = reason


class UsernameTakenError(BaseError):
    def __init__(self):
        super().__init__(
            message="Stop right there! 🛑 That username is already taken. Pick another one.",
            reason=ErrorReason.USERNAME_TAKEN,
        )


class CosmicRayError(BaseError):
    def __init__(self):
        super().__init__(
            message="Wow, You should get a lottery ticket IMMEDIATELY. You managed to hit a 3.4 in a 10e38 chance. (⓿_⓿)",
            reason=ErrorReason.LUCK_GO_BRRR,
        )


class UserNotFoundError(BaseError):
    def __init__(self):
        super().__init__(
            message="User not found. Please register first.",
            reason=ErrorReason.USER_NOT_FOUND,
        )


class PlayerNotFoundError(BaseError):
    def __init__(self):
        super().__init__(
            message="Player not found in this room.",
            reason=ErrorReason.PLAYER_NOT_FOUND,
        )


class InvalidCredentialsError(BaseError):
    def __init__(self, message: str = "Invalid username or password."):
        super().__init__(
            message=message,
            reason=ErrorReason.INVALID_CREDENTIALS,
        )


class RoomNotFoundError(BaseError):
    def __init__(self):
        super().__init__(
            message="Room not found. Check the Room ID and try again.",
            reason=ErrorReason.ROOM_NOT_FOUND,
        )


class RoomAlreadyExistsError(BaseError):
    def __init__(self, room_id: str | None = None):
        msg = f"Room '{room_id}' already exists. Choose a different Room ID." if room_id else "Room already exists."
        super().__init__(message=msg, reason=ErrorReason.ROOM_ALREADY_EXISTS)


class RoomLockedError(BaseError):
    def __init__(self, message: str = "Room is locked because the game has already started."):
        super().__init__(
            message=message,
            reason=ErrorReason.ROOM_LOCKED,
        )


class NotRoomHostError(BaseError):
    def __init__(self):
        super().__init__(
            message="Permission denied: only the room host can perform this action.",
            reason=ErrorReason.NOT_HOST,
        )


class GameNotStartedError(BaseError):
    def __init__(self):
        super().__init__(
            message="The game has not started yet.",
            reason=ErrorReason.GAME_NOT_STARTED,
        )


class GameAlreadyStartedError(BaseError):
    def __init__(self):
        super().__init__(
            message="The game has already started.",
            reason=ErrorReason.GAME_ALREADY_STARTED,
        )


class TicketNotFoundError(BaseError):
    def __init__(self):
        super().__init__(
            message="No ticket found for this player.",
            reason=ErrorReason.TICKET_NOT_FOUND,
        )


class PrizeAlreadyClaimedError(BaseError):
    def __init__(self):
        super().__init__(
            message="This prize has already been claimed.",
            reason=ErrorReason.ALREADY_CLAIMED,
        )


class AllNumbersDrawnError(BaseError):
    def __init__(self):
        super().__init__(
            message="All 90 numbers have been drawn. Game Over!",
            reason=ErrorReason.ALL_NUMBERS_DRAWN,
        )


class PrizeNotClaimedError(BaseError):
    def __init__(self):
        super().__init__(
            message="All 90 numbers have been drawn. Game Over!",
            reason=ErrorReason.ALL_NUMBERS_DRAWN,
        )


class InvalidClaimedNumbersError(BaseError):
    def __init__(self, message: str = "Marked numbers do not satisfy the claim rules."):
        super().__init__(
            message=message,
            reason=ErrorReason.INVALID_NUMBERS,
        )


class RuleDisabledError(BaseError):
    def __init__(self, rule: str | None = None):
        msg = f"The '{rule}' prize rule is disabled for this room." if rule else "This prize rule is disabled for this room."
        super().__init__(message=msg, reason=ErrorReason.RULE_DISABLED)


class InvalidSettingsError(BaseError):
    def __init__(self, message: str = "Invalid room settings."):
        super().__init__(message=message, reason=ErrorReason.INVALID_SETTINGS)
