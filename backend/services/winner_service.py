from exceptions import (
    InvalidClaimedNumbersError,
    PrizeAlreadyClaimedError,
    RuleDisabledError,
)

SWEEPABLE_PRIZES = ("early_5", "first_row", "second_row", "third_row", "corners")
VALID_PRIZES = (*SWEEPABLE_PRIZES, "full_house")


def _row_numbers(ticket: list[list[int | str]], row_index: int) -> set[int]:
    return {num for num in ticket[row_index] if num != ""}


def _ticket_numbers(ticket: list[list[int | str]]) -> set[int]:
    return {num for row in ticket for num in row if num != ""}


def first_row_isValid(ticket: list[list[int | str]], marked_nums: set[int], drawn_nums: set[int]) -> bool:
    actual_required = _row_numbers(ticket, 0)
    return actual_required <= marked_nums and actual_required <= drawn_nums


def second_row_isValid(ticket: list[list[int | str]], marked_nums: set[int], drawn_nums: set[int]) -> bool:
    actual_required = _row_numbers(ticket, 1)
    return actual_required <= marked_nums and actual_required <= drawn_nums


def third_row_isValid(ticket: list[list[int | str]], marked_nums: set[int], drawn_nums: set[int]) -> bool:
    actual_required = _row_numbers(ticket, 2)
    return actual_required <= marked_nums and actual_required <= drawn_nums


def full_house_isValid(ticket: list[list[int | str]], marked_nums: set[int], drawn_nums: set[int]) -> bool:
    return (
        first_row_isValid(ticket, marked_nums, drawn_nums)
        and second_row_isValid(ticket, marked_nums, drawn_nums)
        and third_row_isValid(ticket, marked_nums, drawn_nums)
    )


def early_5_isValid(ticket: list[list[int | str]], marked_nums: set[int], drawn_nums: set[int]) -> bool:
    all_actual = _ticket_numbers(ticket)
    return len(all_actual & marked_nums & drawn_nums) >= 5


def corners_isValid(ticket: list[list[int | str]], marked_nums: set[int], drawn_nums: set[int]) -> bool:
    top_row_nums = [n for n in ticket[0] if n != ""]
    bottom_row_nums = [n for n in ticket[-1] if n != ""]
    if not top_row_nums or not bottom_row_nums:
        return False
    actual_corners = {top_row_nums[0], top_row_nums[-1], bottom_row_nums[0], bottom_row_nums[-1]}
    return actual_corners <= marked_nums and actual_corners <= drawn_nums


def claim_win(
    winners: dict[str, str | list[str] | None],
    player_id: str,
    claim_win_type: str,
    ticket: list[list[int | str]],
    marked_nums: set[int],
    drawn_nums: set[int],
    max_full_house: int,
    enabled_rules: dict[str, bool] | None = None,
) -> dict[str, bool | str | list[str]]:
    if claim_win_type not in VALID_PRIZES:
        raise InvalidClaimedNumbersError(f"Unknown prize type: '{claim_win_type}'.")

    rules = enabled_rules if enabled_rules is not None else {prize: True for prize in VALID_PRIZES}
    if not rules.get(claim_win_type, True):
        raise RuleDisabledError(claim_win_type)

    if claim_win_type != "full_house" and winners.get(claim_win_type) is not None:
        raise PrizeAlreadyClaimedError()

    if claim_win_type == "full_house":
        full_houses = winners.setdefault("full_house", [])
        if player_id in full_houses or len(full_houses) >= max_full_house:
            raise PrizeAlreadyClaimedError()

    swept_prizes: list[str] = []

    match claim_win_type:
        case "first_row" if first_row_isValid(ticket, marked_nums, drawn_nums):
            winners[claim_win_type] = player_id

        case "second_row" if second_row_isValid(ticket, marked_nums, drawn_nums):
            winners[claim_win_type] = player_id

        case "third_row" if third_row_isValid(ticket, marked_nums, drawn_nums):
            winners[claim_win_type] = player_id

        case "early_5" if early_5_isValid(ticket, marked_nums, drawn_nums):
            winners[claim_win_type] = player_id

        case "corners" if corners_isValid(ticket, marked_nums, drawn_nums):
            winners[claim_win_type] = player_id

        case "full_house" if full_house_isValid(ticket, marked_nums, drawn_nums):
            winners["full_house"].append(player_id)
            for prize in SWEEPABLE_PRIZES:
                if rules.get(prize, True) and winners.get(prize) is None:
                    winners[prize] = player_id
                    swept_prizes.append(prize)

            is_game_over = len(winners["full_house"]) == max_full_house
            if is_game_over:
                message = "All Full Houses claimed. Game Over!"
            elif swept_prizes:
                message = f"Full House claimed! Also swept: {', '.join(swept_prizes)}."
            else:
                message = "Full House claimed!"

            return {
                "IS_GAME_OVER": is_game_over,
                "swept_prizes": swept_prizes,
                "message": message,
            }

        case _:
            raise InvalidClaimedNumbersError()

    label = claim_win_type.replace("_", " ").title()
    return {
        "IS_GAME_OVER": False,
        "swept_prizes": swept_prizes,
        "message": f"{label} claimed successfully!",
    }
