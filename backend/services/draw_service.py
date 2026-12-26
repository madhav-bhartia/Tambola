import random

from exceptions import AllNumbersDrawnError


def draw_number(remaining_numbers: list[int], drawn_numbers: list[int]) -> int:
    if not remaining_numbers:
        raise AllNumbersDrawnError()

    number = remaining_numbers.pop(random.randrange(len(remaining_numbers)))
    drawn_numbers.append(number)
    return number
