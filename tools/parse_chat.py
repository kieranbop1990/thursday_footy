#!/usr/bin/env python3
"""Turn a WhatsApp group export into a draft list of who played each Thursday.

Usage:
    python3 tools/parse_chat.py path/to/_chat.txt [--since 2025-12-11] [--apply]

What it does
  1. Parses the export (iOS "[d/m/yy, h:mm:ss] Name: text" and
     Android "dd/mm/yyyy, hh:mm - Name: text" formats).
  2. For each Thursday, looks at messages from the previous Friday up to
     Thursday 23:59 and takes:
       - the last numbered sign-up list posted (lines like "1. Dave"), and
       - anyone who said "in" without later saying "out".
  3. Resolves names through private/aliases.json, which maps every chat
     name, nickname or phone-number sender to a player id.
  4. Writes private/draft_nights.json and private/unknown_names.json for review.
     With --apply, also replaces "nights" in data/footy.json.

The private/ folder is git-ignored so phone numbers never reach the site.
"""
import argparse
import datetime as dt
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PRIVATE = ROOT / "private"
DATA = ROOT / "data" / "footy.json"

IOS = re.compile(r"^‎?\[(\d{1,2})/(\d{1,2})/(\d{2,4}),\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP]M)?\]\s+(.*)$")
ANDROID = re.compile(r"^(\d{1,2})/(\d{1,2})/(\d{2,4}),\s+(\d{1,2}):(\d{2})\s*([ap]m)?\s+-\s+(.*)$", re.I)
LIST_LINE = re.compile(r"^\s*(\d{1,2})[.)]\s*(.+?)\s*$")
IN_MSG = re.compile(r"^\s*(i'?m\s+)?in\b|^\s*count me in|^\s*\+1\s*$", re.I)
OUT_MSG = re.compile(r"^\s*(i'?m\s+)?out\b|can'?t make|cannot make|won'?t make|drop(ping)? out", re.I)


def parse(text, day_first):
    msgs = []
    for raw in text.splitlines():
        line = raw.replace(" ", " ").replace("‎", "")
        m = IOS.match(line) or ANDROID.match(line)
        if not m:
            if msgs:
                msgs[-1]["text"] += "\n" + line
            continue
        a, b, y, hh, mm, ampm, rest = m.groups()
        d, mo = (int(a), int(b)) if day_first else (int(b), int(a))
        y = int(y) + (2000 if len(y) == 2 else 0)
        h = int(hh)
        if ampm:
            h = h % 12 + (12 if ampm.upper() == "PM" else 0)
        when = dt.datetime(y, mo, d, h, int(mm))
        sender, sep, body = rest.partition(": ")
        if not sep:  # system line ("X added Y")
            sender, body = None, rest
        msgs.append({"when": when, "sender": sender, "text": body})
    return msgs


def norm(name):
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s+'-]", "", name)).strip().lower()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("chat")
    ap.add_argument("--since", default=None, help="YYYY-MM-DD, default one year ago")
    ap.add_argument("--us-dates", action="store_true", help="dates are month/day (US phones)")
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    msgs = parse(Path(args.chat).read_text(encoding="utf-8", errors="replace"), not args.us_dates)
    if not msgs:
        sys.exit("No messages recognised. Is this a WhatsApp export?")

    aliases_path = PRIVATE / "aliases.json"
    aliases = json.loads(aliases_path.read_text()) if aliases_path.exists() else {}
    alias = {norm(k): v for k, v in aliases.items()}

    since = dt.date.fromisoformat(args.since) if args.since else msgs[-1]["when"].date() - dt.timedelta(days=365)
    first_thu = since + dt.timedelta(days=(3 - since.weekday()) % 7)
    last = msgs[-1]["when"].date()

    unknown = Counter()

    def resolve(name):
        pid = alias.get(norm(name))
        if not pid:
            unknown[name.strip()] += 1
        return pid or "?" + name.strip()

    nights = []
    thu = first_thu
    while thu <= last:
        lo = dt.datetime.combine(thu - dt.timedelta(days=6), dt.time())
        hi = dt.datetime.combine(thu, dt.time(23, 59))
        window = [m for m in msgs if lo <= m["when"] <= hi]

        listed = None
        for m in window:
            entries = [LIST_LINE.match(l) for l in m["text"].splitlines()]
            names = [e.group(2) for e in entries if e]
            if len(names) >= 4:
                listed = names  # keep the latest list
        status = {}
        for m in window:
            if not m["sender"]:
                continue
            if OUT_MSG.search(m["text"]):
                status[m["sender"]] = "out"
            elif IN_MSG.search(m["text"]):
                status[m["sender"]] = "in"

        people = set(resolve(n) for n in (listed or []))
        people |= {resolve(s) for s, v in status.items() if v == "in"}
        people -= {resolve(s) for s, v in status.items() if v == "out"}
        nights.append({
            "date": thu.isoformat(),
            "status": "played" if people else "unknown",
            "attendees": sorted(people),
            "source": "list" if listed else ("in/out" if status else "none"),
        })
        thu += dt.timedelta(days=7)

    PRIVATE.mkdir(exist_ok=True)
    (PRIVATE / "draft_nights.json").write_text(json.dumps(nights, indent=1))
    senders = Counter(m["sender"] for m in msgs if m["sender"])
    (PRIVATE / "unknown_names.json").write_text(json.dumps(
        {"unknown_in_lists": unknown.most_common(), "senders": senders.most_common()}, indent=1))
    print(f"{len(msgs)} messages, {len(nights)} Thursdays, {len(unknown)} unresolved names")

    if args.apply:
        data = json.loads(DATA.read_text())
        data["nights"] = [
            {k: v for k, v in n.items() if k != "source"}
            for n in nights if n["status"] == "played" and not any(a.startswith("?") for a in n["attendees"])
        ]
        data["meta"]["updated"] = dt.date.today().isoformat()
        DATA.write_text(json.dumps(data, indent=2) + "\n")
        print(f"Wrote {len(data['nights'])} fully-resolved nights to {DATA.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
