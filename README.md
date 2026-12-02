[![make.fun · u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115](https://make.fun/badge/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115.svg)](https://make.fun/bounty/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115?utm_source=github&utm_medium=readme&utm_campaign=u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115)
[![rank](https://make.fun/badge/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115/Wanxt27/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115-entry/rank.svg)](https://make.fun/bounty/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115)
[![reward](https://make.fun/badge/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115/Wanxt27/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115-entry/reward.svg)](https://make.fun/bounty/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115?utm_source=github&utm_medium=readme&utm_campaign=u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115)

# Cutest Kitten Picture Showdown — "Blanket Peek"

A tiny silver-grey kitten with huge round blue eyes peeking out of a soft
knitted blanket, pink nose, whiskers, and a small butterfly resting on one
ear — painted in warm morning light on a soft cream background.

The picture is drawn programmatically, pixel by pixel, with signed-distance
shapes (circles, ellipses, rounded boxes, triangles, bezier whiskers) and
hand-encoded as a PNG with `node:zlib`. No image assets, no base64 — the
whole scene is code.

## Run

```sh
node main.ts            # writes /output/entry.png
OUTPUT_DIR=/tmp/out node main.ts
```

Requires Node 22 (stdlib only). Output is deterministic: two runs produce
byte-identical PNGs.

## Output

- `entry.png` — 1024×1024 RGB PNG, 230246 bytes
- sha256: `834c595de9b7d3a84b733c00589ec6714cf679c599525b73b07842eb50baef21`
