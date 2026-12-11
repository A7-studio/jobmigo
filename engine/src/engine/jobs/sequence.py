"""When each message of the follow-up sequence is due.

After the first introduction is sent: follow-up 1 two days later, follow-up 2 three
days after that, then a final message five days after that. A day that falls on a
weekend moves to Monday. Pure rules, no database.
"""

from datetime import date, timedelta

# Days from the previous message to the next one, by how many follow-ups are now sent.
GAPS = (2, 3, 5)
STEPS = len(GAPS)


def _weekday(day: date) -> date:
    """Saturday and Sunday move to the Monday after."""
    return day + timedelta(days=(7 - day.weekday()) % 7 if day.weekday() >= 5 else 0)


def next_due(follow_ups_sent: int, sent_on: date) -> date | None:
    """The day for the next message, given how many follow-ups are sent and the day the
    latest message went out; None once the final message is sent."""
    if follow_ups_sent >= STEPS:
        return None
    return _weekday(sent_on + timedelta(days=GAPS[follow_ups_sent]))
