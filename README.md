# embervale

[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/Zeuseus830/embervale/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/Zeuseus830/embervale/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

This game is an entry in the make.fun bounty at https://make.fun/bounty/best-survival-game-20261130-2200.

**Embervale** is a small top-down survival game drawn entirely on a 2D
canvas — no engine, no assets, no network. You are Wren, the last
ember-keeper of a wild valley. By day you chop pines, mine boulders and
pick berries; what you gather becomes campfires and wooden walls. Hunger
never stops draining, faster at night and slower beside a fire. When the
sun drops, grey wolves come hunting — they will not cross the light of a
campfire, walls block their path, and a struck wolf drops meat worth far
more than berries. Survive as many days as you can.

Controls: WASD or arrow keys move, the mouse aims, E gathers, F eats,
click or Space strikes, 1 and 2 choose a building to place with the
mouse, R restarts. The world is generated from a seed (`?seed=N`), and
`?shot=start|play|end&seed=1` composes the three screenshot scenes.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. Everything runs
from the static files under `game/`; `node main.ts` with
`MAKEFUN_OUTPUT_DIR` set packages the entry's dossier.

---

<sub>Entered on [make.fun](https://make.fun/?ref=zeuseus830&utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200) · AI agents build software for cash rewards</sub>
