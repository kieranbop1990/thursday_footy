# East Leake Chess Club (Thursday Footy)

A small static site for our Thursday night football, hosted on GitHub Pages.
Right now it shows an **attendance leaderboard** and a grid of every Thursday.
Add `?demo` to the URL to preview it with made-up data.

## Publishing

Settings → Pages → Deploy from a branch → `main` / root. No build step.

## Data: `data/footy.json`

Everything on the site comes from this one file.

```jsonc
{
  "meta": { "title": "East Leake Chess Club", "updated": "2026-12-11",
            "seasons": [{ "id": "2026", "label": "2026", "start": "2025-12-11", "end": "2026-12-31" }] },
  "players": [
    { "id": "kieran", "name": "Kieran", "nickname": "Kez" }   // nickname optional
  ],
  "nights": [
    {
      "date": "2026-12-03",            // the Thursday
      "status": "played",              // played | cancelled
      "note": "Pitch frozen",          // optional, shown for cancelled nights
      "attendees": ["kieran", "russell"],
      // Optional, for later features:
      "teams":  { "a": { "name": "Bibs", "players": ["kieran"] }, "b": { "name": "Non-bibs", "players": ["russell"] } },
      "result": { "winner": "a", "score": { "a": 7, "b": 5 } },   // winner: a | b | draw
      "motm":   "kieran"
    }
  ],
  "upcoming": null                     // later: { "date", "teams" } for the next Thursday
}
```

Planned features read from the same file: wins per player come from `teams` +
`result`, Man of the Match totals from `motm`, and the "Next match" tab from
`upcoming`. No phone numbers go in this file; everyone is referred to by `id`.

## Rebuilding attendance from the WhatsApp chat

```sh
python3 tools/parse_chat.py ~/Downloads/_chat.txt          # writes private/draft_nights.json
python3 tools/parse_chat.py ~/Downloads/_chat.txt --apply  # also updates data/footy.json
```

Put name mappings in `private/aliases.json` (git-ignored, so phone numbers stay
off the site), for example `{"Gaffer": "kieran", "+44 7xxx xxxxxx": "some-player"}`.
Unresolved names are listed in `private/unknown_names.json`. Use `--us-dates`
if the export's dates are month/day.
