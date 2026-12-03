# Past Winners gallery

The homepage’s Past Winners section (`/#past-winners`) shows historical titleholders from `config/past-winners.json`. The old `/winners/` URL redirects there. The archive is independent of 2027 results and remains visible in applications-only mode. It contains the 13 titleholders supplied by FMB&CO for 2011–2020 and 2024–2026. No entries are inferred for other years.

## What each past winner needs

1. **The photo itself**, from the winner or the photographer: ideally a portrait in a vertical (3:4) frame, at least 900 px tall.
2. **Permission to publish it**, from the winner. Writing is best: a reply by message or email is enough. Keep it with your records.
3. **The photographer's name** for the credit, or a courtesy credit naming the source that supplied the portrait when the photographer is not credited.

The build refuses to publish an entry that is missing the photo, the credit or the permission record, so an incomplete entry can never go live by accident.

Portraits share a 4:5 stage with feathered edges. Optional crop tuning adjusts the rendered scale without changing the approved photo. Use `"cutout": "full-length"` for a full-length portrait with true transparency that needs to be sized to the shared stage. The slideshow starts with the latest titleholder, rotates only while visible, and provides a pause button alongside the year selector. It does not rotate while reduced motion is enabled.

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
- `framing` (optional): `closer` for a source shot from slightly farther away, or `wider` for an already tighter source. Keep the crown, face and sash visible when tuning the shared crop.

Entries appear oldest first. For the December 2026 batch, FMB&CO supplied the portraits and confirmed approval for the website. The approval date records that confirmation, not individual consent dates, and the courtesy credit does not assert who photographed the portraits. The 2018 portrait has a digital correction to the sash year.

To remove a winner's photo at her request, delete her entry and her file, then rebuild and redeploy.

If you send the photos and permissions, they can be resized and added for you.
