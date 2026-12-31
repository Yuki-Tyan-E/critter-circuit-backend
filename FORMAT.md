# Snapshot format V1 (internal testing, server-tagged)

The game is a live VRChat world, so all clients run the same latest build. Format and balance versions are **not sent by the client**; the Worker stamps them on insert (`format_version`, `balance`) using the server constants. Bump them server-side when changing the format or rules, and clear/separate old pool data then.

All fields are packed MSB-first into a bitstream, then zero-padded to a byte boundary.

## Client header (17 bits)

| Field | Bits | Range / meaning |
| --- | --- | --- |
| pack | 5 | 0 = player custom pack, 1-16 = official/community-voted packs (16 official packs max), 17-31 reserved |
| round | 5 | 1-31; a draw advances round without a win or a life loss, so round can exceed the 12-13 non-draw rounds |
| wins | 4 | 0-7 before battle; the 8th win ends the run, so 8 is never uploaded |
| unitCount | 3 | 1-5 |

## Unit record (37 bits each, repeated unitCount times, front to back)

| Field | Bits | Range / meaning |
| --- | --- | --- |
| animalId | 10 | 1-1023, absolute global id shared by all packs |
| attack | 8 | 0-255 |
| health | 8 | 1-255 |
| itemId | 9 | 0-511, 0 = no item; 9 bits cover 16*18 = 288 official items plus custom items |
| star | 2 | 1-3 |

Snapshot timing: after the shop phase, before battle. `wins` is the total wins before that battle. Gaps in the shop formation are not stored; units are encoded compacted in front-to-back order.

## Server-side metadata (not in the payload)

| Column | Current value | Notes |
| --- | --- | --- |
| format_version | 1 | wire layout version; stamped by Worker |
| balance | 1 | ruleset version; stamped by Worker |

Client never sends these. Since every player runs the current VRChat world build, the server only needs to store its own current version alongside each upload.

## Pack matching

A run selects one pack before it starts. Matchmaking only pairs teams with the same `pack`; standard/community packs use their official number (1, 2, ...). Unit ids are absolute and global, so packs do not renumber units. Pool export is separated by pack and round: `GET /export/<pack>/<round>`, mirrored to `pool/pack-<pack>/round-<round>.txt`.

## Round and draw note

With 5 lives and 8 wins, non-draw rounds are at most 12 (or 13 with a first-stage loss refund). A draw does not win, lose a life or end the run, but it does advance `round`. To guarantee the 5-bit round field can never overflow, the game should impose a run round cap (recommended: 30 rounds) or a draw cap; this cap is a gameplay rule, not encoded in the snapshot.

## Payload and frame sizes

`payloadBits = 17 + 37 * unitCount`; `payloadBytes = ceil(payloadBits / 8)`.

| unitCount | payload bits | payload bytes | frame bytes (2 length + payload + 2 checksum) | frame bits | 10-bit symbols | requests (begin + symbols + end) |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 54 | 7 | 11 | 88 | 9 | 11 |
| 2 | 91 | 12 | 16 | 128 | 13 | 15 |
| 3 | 128 | 16 | 20 | 160 | 16 | 18 |
| 4 | 165 | 21 | 25 | 200 | 20 | 22 |
| 5 | 202 | 26 | 30 | 240 | 24 | 26 |

Outer frame: 2-byte big-endian payload byte length, payload bytes, 2-byte big-endian checksum (sum of payload bytes & 0xffff). The frame bits are zero-padded to a multiple of 10, then split into 10-bit symbols (0-1023). Five units take about 2.5-2.7 minutes at ~6 seconds per request.

## Export

`GET /export/<pack>/<round>` returns one payload per line as lowercase hex, newest first, capped at 6800 characters.

## Validation

- `pack` 0-31 (5-bit field; current official range 0-16)
- `round` 1-31
- `wins < round` and `wins <= 7`
- `unitCount` 1-5
- `animalId` 1-1023; `health` 1-255; `star` 1-3; `attack` 0-255; `itemId` 0-511
- payload length must equal `ceil((17 + 37 * unitCount) / 8)`
- all trailing padding bits must be zero
- frame length, symbol count, frame padding and checksum are validated separately
- the server stamps `format_version = 1` and `balance = 1`; there are no version bits in the payload
