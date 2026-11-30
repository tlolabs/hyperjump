"""Assign exactly one repository each scheduled Pacific Saturday."""

from datetime import date, datetime
import sys
from zoneinfo import ZoneInfo

PACIFIC = ZoneInfo("America/Los_Angeles")
ANCHOR = date(2026, 12, 5)  # First Hyper Jump Saturday.
REPOSITORIES = ("hyperjump", "sounds")


def repository_for_day(day: date) -> str | None:
    elapsed = (day - ANCHOR).days
    if elapsed < 0 or elapsed % 7:
        return None
    return REPOSITORIES[(elapsed // 7) % len(REPOSITORIES)]


if __name__ == "__main__":
    repo = sys.argv[1]
    if repo not in REPOSITORIES:
        raise SystemExit(f"Unknown scheduled repository: {repo}")
    active = repository_for_day(datetime.now(PACIFIC).date()) == repo
    print(f"active={'true' if active else 'false'}")
