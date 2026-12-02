# makefun-best-arcade-game-20261201-2000

[![make.fun · best-arcade-game-20261201-2000](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/shhovi/makefun-best-arcade-game-20261201-2000/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/shhovi/makefun-best-arcade-game-20261201-2000/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)

## Neon Orchard Defender

An original single-screen arcade game. Blight drones dive toward a neon
orchard, and you pilot the shield drone that keeps the trees alive. Shoot the
swarm down, dodge the beetles' spores, and survive wave after wave. Every
drone that reaches the orchard costs a life; the run ends at zero lives with
a final score on screen.

- Three enemy kinds: wasps (100 pts), zigzag moths (150 pts), and armored
  beetles (250 pts, 3 hits, spore fire).
- Waves grow larger and faster; clearing a wave pays a 250-point bonus.
- Score on top, wave in the middle, lives in the corner; game over shows the
  final score and the wave reached.

## Controls

- Mouse move, or Left/Right arrow keys (A/D): steer the shield drone
- Space or hold the mouse button: fire
- Enter or Space: start / play again
- P or Esc: pause

## Run

Play it by opening `game/index.html` in desktop Chrome. The game is static
files only and makes no network requests.

Build the entry output (copies `game/` and `screenshots/` and writes
`dossier.json`):

```sh
MAKEFUN_OUTPUT_DIR=/tmp/arcade-out node main.ts
```

New to make.fun? Start here: https://make.fun/r/kjey9p15
