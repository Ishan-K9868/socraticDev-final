from .catalog import case

case(
    0,
    "Peak unique traffic",
    1,
    "Given a sequence of user IDs, return the length of the longest contiguous segment with no repeated IDs. Aim for linear time.",
    "Keep track of each ID’s last position.",
    "Move the left boundary past the latest in-window duplicate. Never move it backwards.",
    "How would you support a stream without storing the full input?",
    "https://docs.python.org/3/library/stdtypes.html#mapping-types-dict",
    """def longest(users):
    last = {}
    start = best = 0
    for i, user in enumerate(users):
        start = max(start, last.get(user, -1) + 1)
        best = max(best, i - start + 1)
        last[user] = i
    return best
---
def run(users):
    return longest(users)""",
    [
        (
            "last = {}\n    start = best = 0\n    for i, user in enumerate(users):\n        start = max(start, last.get(user, -1) + 1)\n        best = max(best, i - start + 1)\n        last[user] = i\n    return best",
            "# TODO implement an efficient window\n    return 0",
        ),
        ("max(start, last.get(user, -1) + 1)", "last.get(user, -1) + 1"),
        ("return best", "return len(set(users))"),
    ],
    [(["a", "b", "a", "c"], 3), ([], 0), (["a", "b", "b", "a"], 2), ([1, 2, 2, 3, 3, 4], 2)],
)
