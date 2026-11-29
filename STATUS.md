# Status

## Torch bar

Verified. Muted track, cream fill, width set from the remaining fraction of the budget.

## Combat rooms

`combat_d` through `combat_i` are in the slice library, alongside `combat_a`, `combat_b`, and `combat_c`. Each new room is 12×12, with 3 or 4 monks, and a pillar layout of its own: center block, two lanes, ring, scattered singles, diagonal, sparse. A monk in these six is more than 5 tiles from the entry. The validator requires a walkable path from the entry to every monk.

Beats `slice_combat_d` through `slice_combat_i` are rising and repeatable, at 0.35 / 0.5 / 0.8 minutes.

## Simulator

`npm run simulate:slice`, 1000 runs. Thresholds unchanged.

```
5 min roaming  runs 1000  mean active 4.93  within ±0.75 831/1000  boss then exit 1000/1000  illegal repeats 0  flawless 510/1000  mean boss deaths 0.99
5 min combat rooms  mean distinct 3.62  most times one template appeared 1
10 min roaming  runs 1000  mean active 9.78  within ±1.50 984/1000  boss then exit 1000/1000  illegal repeats 0  flawless 502/1000  mean boss deaths 1.00
PASS
```

## Potions and heart drops

Opening a chest gives one potion, up to 2 carried. The HUD slot and the Inventory button show the potion icon and the count. The button restores 2 hearts when the hero is below 5, with a light haptic, and does nothing at full hearts. A monk dies into a heart 15% of the time. Walking over it restores 1 heart. The heart stays if the hero is full, and it disappears after 8 seconds, when the room ends, or on respawn. Potions are kept through death. The run log and end screen record potions found, potions used, and hearts picked up.

The slice has one chest room, and that beat does not repeat, so a run can find at most one potion. The cap of 2 is in the code. The Inventory icon is drawn at 24 points so it fits the existing button. The dropped heart uses the full tile. A press during a fade is ignored, the same way a sword press is.

## Tension

Each room has a tier. The start and the exit are 0. A rising room is 0, 1, or 2 from how much of the active budget is already used (under 35%, under 65%, otherwise). The boss room is always 3, including after Wrap it up. The tier is stored on that room's entry in the run log.

Decor is visual only. Tier 0 has none, tier 1 has 3, tier 2 has 6, tier 3 has 10. Bones, slime, and rubble start at tier 1. Skulls and corner cobwebs start at tier 2. Nothing sits on or beside the entry, the door, a spawn, a chest, a sign, a campfire, or a pillar. The same seed and room index put the same pieces back after a death.

"Next to" is the four tiles that share a side. The ink drawing that came with the tension files is the archivist's projectile.

## Darkness

The stepped light circle was removed on purpose. The tiers, the decor, and the tier stored on each room in the run log stay. The circle is parked as an idea to come back to. The percent of frames longer than 20 ms after the removal was not measured on a device.

## Archivists

The Hollow Archivist is a second enemy. Tier 0 rooms are all monks. Tier 1 replaces the marker farthest from the entry. Tier 2 replaces the two farthest, and every room keeps at least one monk. The boss room is unchanged. He has 2 hearts, walks at 1.2 tiles a second, and tries to stay between 3 and 5 tiles away. Every 3 seconds, while the hero is within 6 tiles, he flashes white for 0.4 seconds and throws one ink shot. Ink moves at 2.5 tiles a second, costs 1 heart, and stops on a wall, a pillar, or the hero. A sword hit is the same as a monk's, including the 15% heart drop. The door opens when every enemy is dead. The run log and the end screen record archivists killed and ink hits. `npm run simulate:slice` was run again with the model and the thresholds unchanged. The output matches the block above, and it still passes.

## Sounds

Nine effects, all played from events at volume 0.8. The swing starts with the swing, hit or miss. A death sound plays once when that enemy's hearts hit 0. A hurt sound plays when the hero loses a heart, including the hit that kills him, and a second hurt sound inside 150 ms is dropped. A heart, a potion from a chest, and a successful drink each play once. The exit door plays once when it opens. The silent switch still mutes them, and other audio keeps playing. Nothing new plays while the game is paused. Backgrounding stops whatever is still playing. There is no music and no mute button. The swing's start delay was not measured on a device.

## Start screen

The app opens on the slice start screen when nothing is saved. The title is Jump Ahead. The hero is the still `hero_down` picture, drawn at 12 times the source pixels. A slider sets the budget from 5 to 30 minutes in steps of 5, starting at 10. Begin uses that budget.

A run is written at each room entry and when the app leaves the foreground. Launching with a valid unfinished save skips the start screen, reloads that room from scratch with the same seed, and stays paused until Resume. The save keeps the room index, seed, hearts, potions, director state, active clock, run log, boss HP, boss deaths, and the chosen budget, plus the counters the log already stores. Version 1 is required. A missing, broken, or older save is dropped. Finishing a run clears it. The end screen's Play again button returns to the start screen. The pause overlay has Resume and Quit. Quit leaves for the text game. It does not abandon back to the slice start screen, so the save stays.

The direction pad's base is 158 points and its knob is 34, both 20% larger. A touch area 1.5 times that base would be 237 points, about 40 points past the art on every side. On a 375-point-wide phone the gap to the A and B cluster is about 69 points, so the sides stay clear of those buttons. Below the pad, the Inventory row is 6 points away, so the extra touch would cover it. The spare space above the pad on a short phone is also smaller than 40 points once the pad itself is taller. The larger touch area was not added, and the playfield and the other controls were not moved.

## Enemy death ghost

A killed monk, archivist, or Warden leaves the fight on the same step as before. The corpse is a picture only. It flashes solid white for 80 ms, then dissolves in four 55 ms steps. A 4×4 ordered pattern removes 25%, then 50%, then 75%, then every pixel. Whatever is left steps up one source pixel each time. The whole thing is gone at 300 ms. The Warden uses the same steps at double length, 600 ms. The picture is the frame he was on when he died. Pause and background freeze it with the game clock. A new room, or the hero's respawn, drops it. The end screen does not wait for it. No particles or shake were added.

## Death dust and the hero's bones

A killed enemy also leaves a dust cloud on the same step, sitting under the ghost. A monk or archivist leaves 6 motes for 5 seconds. The Warden leaves 14 for 8 seconds. The motes appear over the first half second, drift up, and sway. The last 1.5 seconds drop them on a fixed tick pattern, with no transparency. They sit above the floor and under every character. Pause and background freeze them with the game clock. A new room, or the hero's respawn, clears them. If the clouds would pass 60 motes, the oldest motes are dropped. The fight does not read the dust.

Each mote is one of the two most common non-black colors on the frame that died. Those colors were counted on the walk strips, skipping transparent pixels and pure black. Every frame had two. Monks are `#008888` and `#00fcfc`, except the back view, which is `#008888` and `#004058`. Archivists are `#f8d878` and `#f8f8f8` from the front and back, and `#f8f8f8` and `#ac7c00` from the side. The Warden is `#8c8c88` and `#5a5a58`.

When the last heart is lost, the room freezes for 1.5 seconds. The hero is a white silhouette for the first 100 ms, then seven bones burst from the center and bounce once. At 1.5 seconds the old 0.35 second fade starts, and the room resets the same way it did before: 3 hearts, potions kept, the Warden's HP kept. The bones stay through that fade, dimmed by the existing fade, and disappear when the room reloads. The active-play clock is held for the 1.5 seconds and runs again during the fade. The pause menu stays hidden, and the game loop keeps stepping so the bones and the dust move. The 1.5 seconds are on the real clock only. The simulators still use their own death model and do not play this sequence. The last hit still counts as damage and still fires the heavy haptic. It plays `hero_death` and does not also play `hero_hurt`.
