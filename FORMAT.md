# Snapshot format V1 (internal testing)

Version stays 1 during internal testing. Bump only when incompatible real data exists or after release.

All fields are packed MSB-first into a bitstream, then padded with zero bits to a byte boundary.

## Header (26 bits)

| Field | Bits | Range / meaning |
| --- | --- | --- |
| version | 4 | 1 |
| balance | 4 | 0-15, bump when the ruleset changes |
| pack | 6 | 0 = player custom pack, 1 = standard pack 1, 2-63 = later official packs |
| round | 5 | 1-31 |
| wins | 4 | 0-7 before battle; 8 wins ends the run, so an 8-win state is not uploaded |
| unitCount | 3 | 1-5 |

## Unit record (36 bits each, repeated unitCount times, front to back)

| Field | Bits | Range / meaning |
| --- | --- | --- |
| animalId | 10 | 1-1023, absolute global id shared by all packs |
| attack | 8 | 0-255 |
| health | 8 | 1-255 |
| itemId | 8 | 0-255, 0 = no item |
| star | 2 | 1-3 |

Snapshot timing: after the shop phase, before battle. `wins` is the total wins before that battle. Unit ids are absolute and global; packs do not renumber units. Gaps in the shop formation are not stored; units are encoded compacted in front-to-back order.

## Pack matching

A run selects one pack before it starts. Matchmaking only pairs teams with the same `pack`; standard packs use their official number (1, 2, ...). Pool export is separated by pack and round: `GET /export/<pack>/<round>`, mirrored to `pool/pack-<pack>/round-<round>.txt`.

## Size

- 5 units: 26 + 5*36 = 206 bits -> 26 payload bytes (2 zero padding bits)
- Outer frame adds 2 length bytes and 2 checksum bytes -> 30 bytes -> 240 bits -> 24 ten-bit symbols
- With /b and /e: 26 string downloads per snapshot (about 2.5-2.7 minutes at ~6 s per download)
- Export: one payload per line as lowercase hex

Validation: version must be 1; round 1-31; wins < round and wins <= 7; unitCount 1-5; animalId 1-1023; health 1-255; star 1-3; payload byte length must equal ceil((26 + 36*unitCount)/8); trailing padding bits must be zero.
