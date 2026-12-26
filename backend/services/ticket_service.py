import random

def ticket_generator() -> list[list[int | str]]:
    mask = mask_generator()
    ticket = fill_ticket(mask)
    return ticket

def mask_generator() -> list[list[int]]:
    rows, cols = 3, 9
    row_limit = [5] * rows

    mask = [[0 for _ in range(cols)] for _ in range(rows)]

    # Step 1: ensure each column has at least one '1' AND it is <= 5
    for col in range(cols):
        valid_rows = [r for r in range(rows) if row_limit[r] > 0]
        r = random.choice(valid_rows)

        mask[r][col] = 1
        row_limit[r] -= 1

    # Step 2: complete rows safely
    for r in range(rows):
        available_cols = [c for c in range(cols) if mask[r][c] == 0]
        need = row_limit[r]

        chosen = random.sample(available_cols, need)
        for c in chosen:
            mask[r][c] = 1

    return mask

def fill_ticket(mask: list[list[int]]) -> list[list[int | str]]:
    for col in range(9):
        # positions in this column to fill
        positions = [row for row in range(3) if mask[row][col]]
        if not positions:
            continue
        
        if col == 0:
            low, high = 1, 9
        elif col == 8:
            low, high = 80, 90
        else:
            low = col * 10
            high = col * 10 + 9

        # pick random numbers for this column, sorted
        nums = random.sample(range(low, high + 1), len(positions))
        nums.sort()

        # assign top to bottom
        for row, num in zip(positions, nums):
            mask[row][col] = num

        # fill empty cells with ''
        for row in range(3):
            if row not in positions:
                mask[row][col] = ''

    return mask
