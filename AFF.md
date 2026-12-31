# Aniforge File Format v1

An `.aff` file is a UTF-8 JSON document containing one indexed-color sprite. A sprite has one palette shared by all its frames. AFF preserves the sprite dimensions, frame order, frame delays, palette order, and pixel indices, including duplicate and unused palette slots.

```json
{
  "format": "aff",
  "version": 1,
  "width": 4,
  "height": 3,
  "palette": [null, "#202838", "#f6c453"],
  "frames": [
    {
      "delayMs": 80,
      "rows": [".11.", "1221", ".11."]
    },
    {
      "delayMs": 120,
      "rows": [".11.", "1211", ".11."]
    }
  ]
}
```

## Sprite fields

| Field             | Value                                                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `format`          | The string `"aff"`.                                                                                                                                                |
| `version`         | The JSON number `1`.                                                                                                                                               |
| `width`, `height` | Positive integers in pixels. Each dimension and their product must be at most 2⁵³ − 1.                                                                             |
| `palette`         | An ordered array starting with `null` for transparent slot zero, followed by one or more opaque RGB colors in `#RRGGBB` notation. Hex digits are case-insensitive. |
| `frames`          | A nonempty array in playback order. Its length is the frame count.                                                                                                 |

## Frames

Each frame has a `delayMs` integer from 1 to 3,600,000 (inclusive) and exactly one of `rows` or `indices`. Both encodings list rows from top to bottom and pixels from left to right. Each frame has exactly `height` rows and each row has exactly `width` pixels.

- `rows` is an array of strings with one ASCII character per pixel. A character’s zero-based position in `.123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz` is its palette index. For example, `.` is slot 0, `A` is slot 10, and `z` is slot 61.
- `indices` is an array of arrays, with one JSON integer per pixel. Each integer is a palette index from zero through `palette.length - 1`. It can reference slots beyond 61.

This frame uses `indices` and requires a palette with at least 64 entries. It fits a sprite that is 4 pixels wide and 2 pixels tall.

```json
{
  "delayMs": 80,
  "indices": [
    [0, 1, 62, 0],
    [1, 62, 63, 61]
  ]
}
```

Readers accept either encoding per frame. AniForge uses `rows` for every frame when the palette has up to 61 opaque colors, and `indices` for every frame when it has more.

## Reading and writing

- Readers ignore extra object members and reject unsupported versions, malformed required fields, and pixel indices outside the palette.
- AniForge downloads AFF as `application/x-aniforge` with the `.aff` extension. The importer recognizes the AFF format marker in the JSON, including in downloads named `.aff.json`. The editor assigns a new local sprite ID on every import.
- AniForge imports the file without resizing pixels, merging palette slots, or changing frame timing. The current sprite stays open if the file cannot be decoded or persisted. AniForge’s browser storage quota and local sprite codec limit what it can persist. In particular, its local codec can store pixel indices through 55,101.
