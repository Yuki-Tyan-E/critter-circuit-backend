# Snapshot format V1

All fields are packed MSB-first into a bitstream, then padded with zero bits to a byte boundary.

## Header (20 bits)

| Field | Bits | Range / meaning |
| --- | --- | --- |
| version | 4 | 1 |
| balance | 4 | 0-15, bump when the ruleset changes |
| round | 5 | 1-31 |
| wins | 4 | 0 to round-1, wins before the battle of this round |
| unitCount | 3 | 1-5 |

## Unit record (31 bits each, repeated unitCount times, front to back)

| Field | Bits | Range / meaning |
| --- | --- | --- |
| animalId | 7 | 1-127 |
| attack | 8 | 0-255 |
| health | 8 | 1-255 |
| itemId | 6 | 0-63, 0 = no item |
| star | 2 | 1-3 |

Snapshot timing: after the shop phase, before battle. `wins` is the total wins before that battle.

## Size

- 5 units: 20 + 5*31 = 175 bits -> 22 payload bytes
- Outer frame adds 2 length bytes and 2 checksum bytes -> 26 bytes -> 208 bits -> 21 ten-bit symbols
- With /b and /e: 23 string downloads per snapshot
- Export: one payload per line as lowercase hex

Validation: version must be 1; round 1-31; wins < round; unitCount 1-5; animalId 1-127; health 1-255; star 1-3; payload byte length must equal ceil((20 + 31*unitCount)/8); trailing padding bits must be zero.
