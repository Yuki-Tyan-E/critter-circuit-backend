# Snapshot format V1 (internal testing, server-tagged)

The game is a live VRChat world, so all clients run the same latest build. Format and balance versions are **not sent by the client**; the Worker stamps them on insert (`format_version`, `balance`). Bump them server-side when changing the format or rules, and clear/separate old pool data then.

All fields are packed MSB-first into a bitstream, then zero-padded to a byte boundary.

## Client header (16 bits)

| Field | Bits | Range / meaning |
| --- | --- | --- |
| pack | 5 | 0 = custom balanced pack, 1 = custom unbalanced pack, 2-17 = official packs 1-16, 18-31 reserved |
| round | 5 | 1-31; a draw advances round without a win or a life loss |
| wins | 3 | 0-7 before battle; the 8th win ends the run, so 8 is never uploaded |
| unitCount | 3 | 1-5 |

## Unit record (35 bits each, repeated unitCount times, front to back)

| Field | Bits | Range / meaning |
| --- | --- | --- |
| animalId | 10 | 1-1023, absolute global id shared by all packs |
| attack | 7 | 0-127 (snapshot values; original game caps attack at 99) |
| health | 7 | 1-127 (snapshot values; original game caps health at 99) |
| itemId | 9 | 0-511, 0 = no item |
| star | 2 | 1-3 |

Snapshot timing: after the shop phase, before battle. `wins` is the total wins before that battle. Gaps in the shop formation are not stored; units are encoded compacted in front-to-back order. The 7-bit attack/health limit applies to values written in snapshots (shop-phase final stats); battle-internal buffs are runtime integers and may exceed 127.

## Pack ids and custom-pack balance classes

| pack | Meaning | Matchmaking |
| --- | --- | --- |
| 0 | custom balanced pack | only with pack 0 |
| 1 | custom unbalanced pack | only with pack 1 |
| 2-17 | official packs 1-16 (official pack N uses pack N+1) | only with the same official pack id |
| 18-31 | reserved | - |

Every unit and item has a strength score. A custom pack's total score decides its class: at or below the balance threshold = pack 0, above the threshold = pack 1. Balanced custom teams only meet balanced custom teams; unbalanced custom teams only meet unbalanced custom teams. Official packs always use their own pack id and only meet the same official pack. Unit and item ids are absolute/global, so all custom packs share the same catalog and id space. For now the world writes the custom pack class; if custom packs become competitive, the server should verify the class from a submitted pack manifest or total score.

## Server-side metadata (not in the payload)

| Column | Current value | Notes |
| --- | --- | --- |
| format_version | 1 | wire layout version; stamped by Worker |
| balance | 1 | ruleset version; stamped by Worker |

Client never sends these. Since every player runs the current VRChat world build, the server only needs to store its own current version alongside each upload.

## Pool export

`GET /export/<pack>/<round>` returns one payload per line as lowercase hex, newest first, capped at 6800 characters. The Pages mirror uses `pool/pack-<pack>/round-<round>.txt`, e.g. official pack 1 is `pack-02`, balanced custom is `pack-00`, unbalanced custom is `pack-01`.

## Round and draw note

With 5 lives and 8 wins, non-draw rounds are at most 12 (or 13 with a first-stage loss refund). A draw does not win, lose a life or end the run, but it does advance `round`. To guarantee the 5-bit round field can never overflow, the game should impose a run round cap (recommended: 30 rounds) or a draw cap; this cap is a gameplay rule, not encoded in the snapshot.

## Payload and frame sizes

`payloadBits = 16 + 35 * unitCount`; `payloadBytes = ceil(payloadBits / 8)`.

| unitCount | payload bits | payload bytes | frame bytes (2 length + payload + 2 checksum) | frame bits | 10-bit symbols | requests (begin + symbols + end) |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 51 | 7 | 11 | 88 | 9 | 11 |
| 2 | 86 | 11 | 15 | 120 | 12 | 14 |
| 3 | 121 | 16 | 20 | 160 | 16 | 18 |
| 4 | 156 | 20 | 24 | 192 | 20 | 22 |
| 5 | 191 | 24 | 28 | 224 | 23 | 25 |

Outer frame: 2-byte big-endian payload byte length, payload bytes, 2-byte big-endian checksum (sum of payload bytes & 0xffff). The frame bits are zero-padded to a multiple of 10, then split into 10-bit symbols (0-1023). Five units take 25 requests (about 2.5 minutes at ~6 seconds per request).

## Validation

- `pack` 0-31 (5-bit field)
- `round` 1-31
- `wins < round` and `wins <= 7` (3-bit field)
- `unitCount` 1-5
- `animalId` 1-1023; `health` 1-127; `star` 1-3; `attack` 0-127; `itemId` 0-511
- payload length must equal `ceil((16 + 35 * unitCount) / 8)`
- all trailing padding bits must be zero
- frame length, symbol count, frame padding and checksum are validated separately
- the server stamps `format_version = 1` and `balance = 1`; there are no version bits in the payload
