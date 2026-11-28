# Past queens gallery (About page)

The About page shows a **Past queens** gallery only when `config/past-winners.json` lists at least one complete entry. Today the list is empty, so the section does not appear. No photo is taken from the internet and no placeholder is ever shown.

## What each past winner needs

1. **The photo itself**, from the winner or the photographer: ideally a portrait in a vertical (3:4) frame, at least 900 px tall.
2. **Permission to publish it**, from the winner. Writing is best: a reply by message or email is enough. Keep it with your records.
3. **The photographer's name** for the credit (or "Courtesy of the winner").

The build refuses to publish an entry that is missing the photo, the credit or the permission record, so an incomplete entry can never go live by accident.

## Asking for permission (copy and adapt)

> Hi [name]! We are building a "Past queens" gallery on the official Queen of Quiapo website (queenofquiapo.com) to honor the queens who came before. May we publish your [year] [title] photo there, with your name and the photographer's credit? You can ask us to remove it at any time. Salamat po!

## Adding an entry

Put the photo in `public/assets/winners/` (lower-case name like `2016-alexis.webp`, **600 KB or less**; about 1200 px tall is plenty) and add an entry:

```json
[
  {
    "year": 2016,
    "title": "Miss Gay Quiapo",
    "name": "Alexis Romualdez-Centino",
    "photo": "2016-alexis.webp",
    "alt": "Alexis Romualdez-Centino wearing the Miss Gay Quiapo crown",
    "credit": "Photographer's name",
    "permission": {"by": "Alexis Romualdez-Centino, by message", "date": "2026-12-01"},
    "focus": "top"
  }
]
```

- `year`: the year of the crowning, as a number.
- `title`: the title as it was called that year (for example "Miss Gay Quiapo").
- `alt`: a short description for screen readers.
- `permission`: who agreed and when. It is checked by the build but **never shown** on the website.
- `focus` (optional): `top`, `center` or `bottom` — which part of a tall photo to keep if it is trimmed to fit the card.

Entries appear newest first. To remove a winner's photo at her request, delete her entry and her file, then rebuild and redeploy.

If you send the photos and permissions, they can be resized and added for you.
