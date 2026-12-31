# Snapshot format V1 (internal testing, server-tagged)

The game is a live VRChat world, so all clients run the same latest build. Format and balance versions are **not sent by the client**; the Worker stamps them on insert (`format_version`, `balance`). Bump them server-side when changing the format or rules, and clear/separate old pool data then.

All fields are packed MSB-first into a bitstream, then zero-padded to a byte boundary.

## Client header (15 bits)

| Field | Bits | Range / meaning |
| --- | --- | --- |
| pack | 4 | 0 = player custom pack, 1-15 = official/community-voted packs (15 official packs max) |
| round | 5 | 1-31; a draw advances round without a win or a life loss |
| wins | 3 | 0-7 before battle; the 8th win ends the run, so 8 is never uploaded |
| unitCount | 3 | 1-5 |

## Unit record (35 bits each, repeated unitCount times, front to back)

| Field | Bits | Range / meaning |
| --- | --- | --- |
| animalId | 10 | 1-1023, absolute global id shared by all packs |
| attack | 7 | 0-127 (snapshot values; original game caps attack at 99) |
| health | 7 | 1-127 (snapshot values; original game caps health at 99) |
| itemId | 9 | 0-511, 0 = no item; 9 bits cover 16*18 = 288 items plus custom items |
| star | 2 | 1-3 |

Snapshot timing: after the shop phase, before battle. `wins` is the total wins before that battle. Gaps in the shop formation are not stored; units are encoded compacted in front-to-back order. The 7-bit attack/health limit applies to values written in snapshots (shop-phase final stats); battle-internal buffs are runtime integers and may exceed 127.

## Server-side metadata (not in the payload)

| Column | Current value | Notes |
| --- | --- | --- |
| format_version | 1 | wire layout version; stamped by Worker |
| balance | 1 | ruleset version; stamped by Worker |

Client never sends these. Since every player runs the current VRChat world build, the server only needs to store its own current version alongside each upload.

## Pack matching

A run selects one pack before it starts. Matchmaking only pairs teams with the same `pack`; official/community packs use their official number (1, 2, ...). Unit ids are absolute and global, so packs do not renumber units. Pool export is separated by pack and round: `GET /export/<pack>/<round>`, mirrored to `pool/pack-<pack>/round-<round>.txt`.

## Round and draw note

With 5 lives and 8 wins, non-draw rounds are at most 12 (or 13 with a first-stage loss refund). A draw does not win, lose a life or end the run, but it does advance `round`. To guarantee the 5-bit round field can never overflow, the game should impose a run round cap (recommended: 30 rounds) or a draw cap; this cap is a gameplay rule, not encoded in the snapshot.

## Payload and frame sizes

`payloadBits = 15 + 35 * unitCount`; `payloadBytes = ceil(payloadBits / 8)`.

| unitCount | payload bits | payload bytes | frame bytes (2 length + payload + 2 checksum) | frame bits | 10-bit symbols | requests (begin + symbols + end) |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 50 | 7 | 11 | 88 | 9 | 11 |
| 2 | 85 | 11 | 15 | 120 | 12 | 14 |
| 3 | 120 | 15 | 19 | 152 | 16 | 18 |
| 4 | 155 | 20 | 24 | 192 | 20 | 22 |
| 5 | 190 | 24 | 28 | 224 | 23 | 25 |

Outer frame: 2-byte big-endian payload byte length, payload bytes, 2-byte big-endian checksum (sum of payload bytes & 0xffff). The frame bits are zero-padded to a multiple of 10, then split into 10-bit symbols (0-1023). Five units take 25 requests (about 2.5-2.6 minutes at ~6 seconds per request), one fewer than the previous 26-request layout.

## Export

`GET /export/<pack>/<round>` returns one payload per line as lowercase hex, newest first, capped at 6800 characters.

## Validation

- `pack` 0-15 (4-bit field)
- `round` 1-31
- `wins < round` and `wins <= 7` (3-bit field)
- `unitCount` 1-5
- `animalId` 1-1023; `health` 1-127; `star` 1-3; `attack` 0-127; `itemId` 0-511
- payload length must equal `ceil((15 + 35 * unitCount) / 8)`
- all trailing padding bits must be zero
- frame length, symbol count, frame padding and checksum are validated separately
- the server stamps `format_version = 1` and `balance = 1`; there are no version bits in the payload
