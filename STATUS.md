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

The app opens on the slice start screen when nothing is saved. The title is Jump Ahead. The hero is the still `hero_down` picture, drawn at 12 times the source pixels. A slider sets the budget from 10 to 30 minutes, one minute at a time, starting at 15. The label is the chosen value, such as "17 min". Begin uses that budget. The run log stores that same number.

A run is written at each room entry and when the app leaves the foreground. Launching with a valid unfinished save skips the start screen, reloads that room from scratch with the same seed, and stays paused until Resume. The save keeps the room index, seed, hearts, potions, director state, active clock, run log, boss HP, boss deaths, and the chosen budget, plus the counters the log already stores. Version 1 is required. A missing, broken, or older save is dropped. Finishing a run clears it. The end screen's Play again button returns to the start screen. The pause overlay has Resume and Quit. Quit leaves for the text game. It does not abandon back to the slice start screen, so the save stays.

The direction pad's base is 158 points and its knob is 34, both 20% larger. A touch area 1.5 times that base would be 237 points, about 40 points past the art on every side. On a 375-point-wide phone the gap to the A and B cluster is about 69 points, so the sides stay clear of those buttons. Below the pad, the Inventory row is 6 points away, so the extra touch would cover it. The spare space above the pad on a short phone is also smaller than 40 points once the pad itself is taller. The larger touch area was not added, and the playfield and the other controls were not moved.

## Enemy death ghost

A killed monk, archivist, or Warden leaves the fight on the same step as before. The corpse is a picture only. It flashes solid white for 80 ms, then dissolves in four 55 ms steps. A 4×4 ordered pattern removes 25%, then 50%, then 75%, then every pixel. Whatever is left steps up one source pixel each time. The whole thing is gone at 300 ms. The Warden uses the same steps at double length, 600 ms. The picture is the frame he was on when he died. Pause and background freeze it with the game clock. A new room, or the hero's respawn, drops it. The end screen does not wait for it. No particles or shake were added.

## Overworld

Begin starts on the overworld. Each screen is 12×12 and shown whole. The grid table is 10 minutes at 4×3, 15 at 5×3, 20 at 5×4, 25 at 6×4, and 30 at 6×5. A minute between those uses the largest listed budget that is at most the choice, so 12 stays 4×3 and 17 uses 5×3. The hero starts on the bottom row of screens, in the middle column, or the left of the two middle columns when the width is even. That screen is grassland. The spawn tile is column 5, row 10, the left of the two center columns on the last interior row. Blocking tiles beside and above it are cleared. The three border trees directly south stay, so the bottom edge looks closed. There is no gap there, and the hero cannot walk off the bottom of the map.

Where a neighbor exists, both screens share a two-tile gap whose start is column or row 4, 5, 6, or 7, from the seed. Outside edges have no gap. The gap tiles are that screen's main floor. Grass, sand, mountain ground, path, and the entrance are walkable. Trees, bushes, rocks, cacti, pines, boulders, cliffs, and water stop the hero the way a wall does. The sword does not change them. B opens the Iron Sword chest when the hero faces it, and otherwise does nothing out here.

Walking off a gap cuts to the neighbor on the opposite edge, same row or column, with no fade. The cave is on a mountain screen. Walking onto the entrance loads the dungeon start room at once. There is no way back. Hearts and potions carry.

The overworld beat estimates 25% of the budget. It is not in the dungeon library, so the director never selects it as a room. `recordBeat` updates pace and elapsed from the time actually spent. The completed list is then cleared, so the first dungeon room is still the start room. Time already spent is in `elapsedMinutes`, so the rising ramp and the time left both see it. A long walk raises `paceFactor` (clamped 0.5–2) and the existing fit check shortens the dungeon. `engine/director.js` is unchanged. Wrap it up sets `forceFinale` and does not change the map. The dungeon then opens on the boss, then the exit.

Hearts, potions, the inventory button, the clock, and the budget bar show as they do in the dungeon. Pause is the same. The save is written at each screen entry, when hearts change, and when the app leaves. Relaunch resumes paused on that screen, with the hero at the entry spot. The cave still comes from the seed. The log adds `overworld_seconds`, `overworld_screens_visited`, and `overworld_biomes_visited`. Copy log includes them. A dungeon resume that began before the biomes logs the first two as 0 and the biome list as empty.

`npm run simulate:overworld` passed for seeds 1–1000 at every budget. The walk times after the biomes are in the Biomes section.

## Death dust and the hero's bones

A killed enemy also leaves a dust cloud on the same step, sitting under the ghost. A monk or archivist leaves 6 motes for 5 seconds. The Warden leaves 14 for 8 seconds. The motes appear over the first half second, drift up, and sway. The last 1.5 seconds drop them on a fixed tick pattern, with no transparency. They sit above the floor and under every character. Pause and background freeze them with the game clock. A new room, or the hero's respawn, clears them. If the clouds would pass 60 motes, the oldest motes are dropped. The fight does not read the dust.

Each mote is one of the two most common non-black colors on the frame that died. Those colors were counted on the walk strips, skipping transparent pixels and pure black. Every frame had two. Monks are `#008888` and `#00fcfc`, except the back view, which is `#008888` and `#004058`. Archivists are `#f8d878` and `#f8f8f8` from the front and back, and `#f8f8f8` and `#ac7c00` from the side. The Warden is `#8c8c88` and `#5a5a58`.

When the last heart is lost, the room freezes for 1.5 seconds. The hero is a white silhouette for the first 100 ms, then seven bones burst from the center and bounce once. At 1.5 seconds the old 0.35 second fade starts, and the room resets the same way it did before: 3 hearts, potions kept, the Warden's HP kept. The bones stay through that fade, dimmed by the existing fade, and disappear when the room reloads. The active-play clock is held for the 1.5 seconds and runs again during the fade. The pause menu stays hidden, and the game loop keeps stepping so the bones and the dust move. The 1.5 seconds are on the real clock only. The simulators still use their own death model and do not play this sequence. The last hit still counts as damage and still fires the heavy haptic. It plays `hero_death` and does not also play `hero_hurt`.

## Bear

The first overworld enemy. About a quarter of the screens that are not the start get one bear, from the run seed. The same seed places the same bears. A bear never sits on a blocking tile, and it stays at least 4 tiles, measured as a straight line between tile centers, from every gap tile and from the entrance tile. The start screen has none. Tiles are unchanged, so the overworld simulator still reports the same walks.

The bear stands still, facing down, until the hero is within 6 tiles. Distance is the straight line between sprite top-lefts, the same measurement a monk uses. Exactly 6 tiles counts. It then walks toward the hero at 0.8 tiles a second, in any direction, and slides along a wall the way the hero does. Facing snaps to the nearest of the four directions. Past 9 tiles it stops and waits again. Exactly 9 still chases. There is no wandering and no pathfinding.

Within 1.7 tiles of the bear's center it stops, faces the hero, and locks that facing until the attack ends. Exactly 1.7 counts. For 0.5 seconds the sprite is drawn 1 source pixel back, opposite its facing. The hitbox does not move, and there is no white telegraph. It then swipes for 0.3 seconds. The claw strip for the locked facing plays one frame every 0.1 seconds, sitting in front of the bear so the near edge touches the body box and the strip is centered across it. The hit area is that 24×24 box for the whole 0.3 seconds, and it costs 1 heart under the usual rules. It then stands still for 1 second on the still drawing, then chases again. Standing, including the windup and the recovery, uses the still drawing, not frame 0 of the strip. The walk strip plays at 3 frames a second only while it is chasing and actually moving.

The hitbox is the existing 12×12 body box. Touching it costs 1 heart, with the usual knockback and 1 second of invincibility, in any phase. The swipe is a separate box and uses the same rules, so one step still costs one heart. The hero blinks while that second lasts. The sword still does 1 heart of damage, so 2 HP is two hits. A sword hit during the windup, the swipe, or the recovery does not cancel that phase. The short white blink from a sword hit stays. The white death flash stays. The bear is never invulnerable. It cannot leave its screen, including through a gap.

A killed bear stays dead for the rest of the overworld. The list is `bearsKilled` on the overworld save. An older save with no list is treated as no kills. Leaving a screen takes the bear out of play. Coming back puts a living bear on its spawn tile. If that spawn is within 4 tiles of the spot where the hero just arrived, this visit uses another legal tile at least 4 tiles from that spot, still from the seed. A heart drops on death 15% of the time, the same chance as a monk, and lasts 8 seconds. A hero at 5 hearts does not pick it up. The heart is cleared when the screen changes. Dust is 6 motes for 5 seconds. The death picture is the monk's 300 ms flash and dissolve. A bear death plays `bear_death.wav` once.

Every still and every walk frame has the same two most common non-black colors, `#885010` and `#503000`. The down view has four non-black colors and the other views have three. The extra colors are rarer, so both dust slots use that pair. No frame had only one.

The overworld had no written respawn for 0 hearts. Losing the last heart uses the existing death pictures: 100 ms white, then the seven bones, for 1.5 seconds. The active clock pauses for that stretch. There is no 0.35 second fade. The hero then stands at this screen's entry with 3 hearts. Potions stay. Living bears go back to their spawn tiles. Killed bears stay dead. Dust, the ghost, and a heart on the ground are cleared. Those deaths are not written into the dungeon log.

`npm run simulate:overworld` still passes, with the same 10.5 s, 7.3 s, and 10.5 s straight walks on seeds 1, 2, and 3. `npm run simulate:slice` is still the maiden result: 5.23 mean active, 798/1000 inside the 5-minute window (79.8%, short of 80%), and 10.08 / 985 on the 10-minute window. The threshold was not loosened. This was not played on a phone. On a device, check that the rear-back reads in time to step out of the 24×24 swipe, that a sword hit lands during the 1 second afterward, and that the death flash, dissolve, and dust still play.

## Quit and empty bear seeds

Quit used the same handler as Text game. It left the saved run in storage, so the next launch loaded that run and showed Resume and Quit again. A save written on the way out could also land after a clear. Quit now marks the run abandoned, waits until storage is cleared, and shows the start screen. Writes after that do nothing until Begin. Text game still leaves the save in place. The save version is 2, so a run saved before the overworld and the bears is discarded and the start screen is shown.

Bears were spawning, and the drawing path matches the hero. The 4-tile clearance was not rejecting rolls: across seeds 1–50 the rate sat at 0.244, 0.237, 0.218, 0.218, 0.228, and 0.228 for budgets 5 through 30. Some seeds still rolled zero bears on every screen: 13, 7, 6, 6, 3, and 3 of those 50 seeds. Seeds 3 and 4 of a 10-minute grid were two of them. A stuck save could not roll a new seed. When the 25% roll misses every screen, one legal tile is now placed from the seed `bear-one`. The 25% chance and the 4-tile clearance are unchanged. After that, seeds 1–50 have a bear on every grid. The rates are 0.296, 0.255, 0.229, 0.229, 0.232, and 0.232. The nearest bear can be 2, 3, 3, 3, 4, or 4 screens away, in that same budget order. Opening an overworld prints the seed, the grid, and each screen's bear tile in the console.

`npm run simulate:slice` is still 4.93 / 831 and 9.78 / 984, with the same boss, repeat, and flawless counts. `npm run simulate:overworld` still reports 10.5 s, 7.3 s, and 10.5 s. `npm run simulate` passed. This was not played on a phone. After a relaunch, tap Quit and confirm the start screen, kill the app, and confirm the start screen again. Then start a 10-minute run and walk until a bear shows. The console line lists the tile.

## Lizard

Bear HP is 2. Everything else about the bear is the same, including where it spawns.

The lizard is the second overworld enemy. Its roll uses the sub-seed `lizard:col,row`, so bear tiles for seeds 1–50 are unchanged. About a fifth of the screens that are not the start get one. Across seeds 1–200 the share is 0.194, 0.186, 0.187, 0.187, 0.191, and 0.191 for budgets 5 through 30. A roll that has no legal tile left places nothing, which is why the share sits a little under 0.20. The 4-tile clearance is the same one the bear uses. A lizard never uses the bear's tile. A screen holds at most one bear and one lizard. The start screen has neither.

It stands on the still drawing until the hero is within 6 tiles. Exactly 6 counts. It then creeps at 1.2 tiles a second, in any direction, and slides along a wall. Facing snaps to the nearest of the four directions. The walk strip plays at 6 frames a second while it is actually moving. Past 8 tiles it stops and waits. Exactly 8 still creeps. Within 4 tiles it stops, faces the hero, and locks that facing until the attack ends. For 0.4 seconds it flicks a tongue twice. Each flick grows from 0 to 1 tile over 0.1 seconds and shrinks to 0 over 0.1 seconds. The flicks have no hitbox, and there is no white telegraph. The tongue then grows from the middle of the facing edge to 4 tiles over 0.15 seconds, holds for 0.15 seconds, and retracts to 0 over 0.2 seconds. The body tiles along that line and the matching tip sits at the end. A tree, rock, bush, water, wall, or the screen edge cuts it short at that tile. The hit area is 3 source pixels thick and as long as the tongue is right then, and it costs 1 heart under the usual rules. It is drawn above the floor and the lizard, and below the hero. It then stands for 1 second on the still drawing, then creeps or waits by those distances. The hitbox is 12 by 10, centered. Touching the body costs 1 heart, with the usual knockback and 1 second of invincibility, the same way a bear does. One sword hit kills it. A sword hit does not cancel the flicks, the tongue, or the recovery. The short white blink from a sword hit stays. The white death flash stays. It is never invulnerable, and it cannot leave its screen.

A killed lizard stays dead for the rest of the overworld. The list is `lizardsKilled` on the save. An older save with no list is treated as no kills. Dust is 6 motes for 5 seconds. Every still and every walk frame has the same two most common non-black colors, `#187854` and `#004838`. The down view and the side views have more colors. Those are rarer, so both dust slots use that pair. The death picture is the 300 ms flash and dissolve. A lizard death plays `lizard_death.wav` once. The overworld console line also lists each screen's lizard tile.

`npm run simulate:overworld` still reports 10.5 s, 7.3 s, and 10.5 s. `npm run simulate:slice` is still the maiden failure recorded above. This was not played on a phone. On a device, check that the two flicks read in time to step off the tongue's line, that a rock or the screen edge stops the tongue, and that a sword hit lands during the 1 second afterward. The bear takes 2 sword hits. The lizard takes 1.

## Spider

The spider is the third overworld enemy. Its roll uses the sub-seed `spider:col,row`, so bear tiles and lizard tiles for seeds 1–50 are unchanged. The chance is 0.15. Across seeds 1–200 the share is 0.162, 0.145, 0.145, 0.145, 0.142, and 0.142 for budgets 5 through 30. A screen that already has a bear and a lizard gets no spider, and a spider never uses another enemy's tile, which is why most budgets sit a little under 0.15. The 4-tile clearance is the same one the bear and the lizard use. The start screen has none. A screen holds at most two enemies.

It stands on the still drawing until the hero is within 5 tiles. Exactly 5 counts. It does not creep. For 0.4 seconds the sprite is drawn 1 source pixel lower than its position. The hitbox does not move, and there is no white telegraph. It then leaps toward where the hero was when that crouch began. The leap lasts 0.4 seconds. It covers at most 3 tiles, and it stops at the aimed spot when that spot is closer. A blocking tile or the screen edge stops it short. While it is in the air the sprite is drawn on a parabola that is 0 at takeoff, 6 source pixels up at the middle, and 0 at landing. The hitbox stays on the ground. There is no shadow and no landing puff. The walk strip plays at 6 frames a second during the leap. After it lands it stands for 1 second, then crouches again if the hero is still within 5 tiles. The hitbox is 12 by 12, centered. Touching it costs 1 heart, including during the leap. One sword hit kills it. A sword hit does not cancel the crouch, the leap, or the recovery. The short white blink from a sword hit stays. The white death flash stays. It is never invulnerable, and it cannot leave its screen.

A heart drops on 20% of deaths. That is the monk's 15% plus 5 percentage points. The heart still lasts 8 seconds. A killed spider stays dead for the rest of the overworld. The list is `spidersKilled` on the save. An older save with no list is treated as no kills. Dust is 6 motes for 5 seconds. The two most common non-black colors on the down view are `#343448` and `#646484`. On the back and the sides they are `#343448` and `#f8f8f8`. The death picture is the 300 ms flash and dissolve. A spider death plays `spider_death.wav` once. The overworld console line also lists each screen's spider tile.

`npm run simulate` passed. The slice simulator numbers after the maiden room are in the Maiden section, and the attack change did not move them. The overworld walk times after the biomes are in the Biomes section. This was not played on a phone. On a device, check that the crouch reads in time to step out of the leap, that the hop still lifts 6 source pixels, and that a sword hit lands during the 1 second afterward. The bear takes 2 sword hits. The lizard takes 1. The spider takes 1.

## Overworld death sounds

Killing a bear, a lizard, or a spider plays `bear_death.wav`, `lizard_death.wav`, or `spider_death.wav`. The `{type:'enemy_died', kind}` event was already there. The mapping uses the same players as the monk, the archivist, and the warden: preloaded, four players, volume 0.8, silent when the phone is muted, silent while paused, and mixed with other audio. The "no sound mapped" console lines are gone. This was not played on a phone. Kill one of each and confirm the sound plays once.

## Maiden

The exit door now leads to one more room. The run ends there. The Warden room and the exit beat are otherwise the same. Wrap it up still goes to the Warden and then the exit. The maiden beat follows the exit, with estimates 0.2 / 0.3 / 0.5. It is not in the list the director chooses from, so wrap-up cannot skip it.

The room is walls and floor, with the usual entry and no forward door. No enemies, pillars, decor, chest, or campfire. Tension tier 0. The maiden stands on column 5, row 7, which is the center column and four tiles up from the bottom wall. Her idle strip loops at 2 frames a second. She blocks movement with a 12 by 12 hitbox, centered. `maiden_clean.png` is scaled and not drawn. The prompt says to draw the idle strip.

Facing her and pressing B opens the text box. The lines are "You came for me." and "Thank you, brave one." B advances one line at a time. Movement and the sword are disabled while the box is open. After the second line, the end screen title is "You rescued her!" The rest of that screen is unchanged, including Play again. B outside her tile does nothing. There is no new sound.

Entering the room saves it. A relaunch resumes paused there, with her in place. The log adds `maiden_seconds` and `rescued`. Copy log includes them. The clock keeps running in the room.

The Text game button and the Kenney credit are gone from the screens.

`npm run simulate:slice` now fails the 5-minute window because of the added time. Mean active is 5.23, and 798/1000 runs are within ±0.75, which is 79.8% against the 80% line. It was 4.93 and 831/1000. The 10-minute run is mean active 10.08 and 985/1000 within ±1.50. Every run is boss, then exit, then maiden. The threshold was not loosened. The biomes did not move those numbers. `npm run simulate` passed. This was not played on a phone. Beat the Warden, take the exit, walk up to her, read both lines, see the end screen, and press Play again. Also kill the app in her room and resume.

## Biomes

The overworld is grassland, desert, and mountains. Every run uses all three. The grass seed is the start screen. The mountain seed is a screen at the greatest Manhattan distance from the start, with ties broken by the seed. The desert seed is a screen at least 2 from the start and at least 2 from the mountain seed, or the farthest from both when no such screen exists. Every other screen takes the nearest seed. The start screen and the screens above it, left of it, and right of it stay grass.

Grass is unchanged: 74% grass_a, the rest grass_b and grass_c, a tree border, trees, bushes, rocks, paths on about half the screens, a pond on about half, and at most 12% interior blocking tiles. Desert is 74% sand_a with sand_b and sand_c, a des_rock border, cacti and rocks in singles and pairs, a 2×2 oasis on about 20% of screens, and at most 8% interior blocking. Mountains are 74% ground_a with ground_b and ground_c, an mtn_cliff border, pines, boulders, two cliff lines of 2 to 4 tiles, a 2×2 tarn on about 20% of screens, and at most 18% interior blocking. A screen that fails the gap check 20 times drops its interior blockers. Water is still ow_water.

The cave is on a mountain screen at least 70% of the way to the farthest screen, rounded up. If no mountain screen is that far, it uses the farthest mountain screen. Boulders sit on its left, right, and top. The tile below stays walkable. There is no hint.

Grass rolls a bear at 25%, a lizard at 10%, and no spiders. Desert rolls a lizard at 30%, a spider at 10%, and no bears. Mountains roll a spider at 25%, a bear at 15%, and no lizards. Each kind keeps its own sub-seed. The start screen is empty. A screen holds at most two enemies. Clearance from gaps, the entrance, and the arrival spot is unchanged, and a kill still stays dead in the save. One rule changed: if every bear roll misses, the backup bear is placed on grass or mountain only, never in the desert.

The overworld beat is still 25% of the budget. `engine/director.js` is unchanged. `paceFactor` is actual time divided by that estimate. A crossing that finishes under the estimate lowers it, which makes later beat estimates shorter and can fit more dungeon. A walk longer than the estimate raises it, clamped at 2, and the fit check then shortens the dungeon. Resume saves are version 3. Older saves are dropped. The grid size is already in the save. Biomes come from the seed.

`npm run simulate:overworld` passed for seeds 1–1000 at every budget. At four tiles a second, a straight walk and a bottom-up sweep are: 10 minutes, seeds 1–3, straight 13.0 s, 10.5 s, 10.8 s and sweep 64.5 s, 45.5 s, 60.3 s; 20 minutes, seeds 1–3, straight 16.0 s, 16.8 s, 12.8 s and sweep 117.0 s, 115.8 s, 101.3 s. Those sweeps are still under the 2.5 minute and 5 minute estimates. `npm run simulate:slice` is still the maiden failure above. `npm run simulate` passed. This was not played on a phone. On a device, start a 10-minute run and a 20-minute run. Leave the grass, check that desert and mountains use their own floor and border, that the enemies match the biome, and that the cave is in the mountains and takes a search.

## Five-minute grid

The 5-minute grid is 3×3. The other budgets are unchanged. On all 1000 seeds the start screen and the screens above, left, and right of it are grass, the mountain region has at least one screen, and the cave screen is at least 70% of the way to the farthest screen. None of those seeds needed the farthest-mountain fallback. A saved 5-minute run from the old 3×2 grid is dropped on load. Save version 7 drops every earlier save, overworld and dungeon, including a 5-minute run. The maze section lists the key and sword fields.

The 5-minute slice window is unchanged by the grid. `simulate:slice` never walks the overworld, so the 3×2 figures and the 3×3 figures are the same. The gate is `|active - 5| <= 0.75` on at least 800 of 1000 runs. 0.75 is 15% of the 5-minute budget. Active is the sum of sampled dungeon minutes: each beat's typical time times a lognormal, plus a combat extra and boss-death retries. It does not include the overworld.

Nearest-rank percentiles of the 1000 finishing times: 10th 4.56, median 5.19, 90th 5.95. Mean 5.23. 798 runs are inside the window, 161 finish above 5.75, and 41 finish below 4.25.

Estimates in minutes, min / typical / max. The overworld is 0.625 / 1.25 / 2.5, which is 25% of the budget, and it is the same on both grids. The start room is 0.15 / 0.25 / 0.4. Each combat room is 0.35 / 0.5 / 0.8. The chest is 0.2 / 0.3 / 0.5. The campfire is 0.2 / 0.3 / 0.5. The warden is 1.0 / 1.5 / 2.2. The exit is 0.3 / 0.5 / 0.7. The maiden is 0.2 / 0.3 / 0.5.

On the 161 long runs the warden averages 2.29 minutes, against its 1.5 estimate, and it is the largest share of those runs. The exit, maiden, campfire, and start stay on their estimates. The median long run is 0.26 minutes past 5.75. The maiden's 0.30 is in every run and is why the mean moved from 4.93 to 5.23. Dropping her sampled time returns 831 of 1000 inside the window.

Two estimate changes would move the 798. Neither is applied. Lowering the maiden typical from 0.3 to 0.2, with the band moved to 0.15 / 0.2 / 0.35, puts 815 of 1000 inside. Lowering the warden typical from 1.5 to 1.35, leaving its 1.0 and 2.2 ends in place, puts 838 of 1000 inside. A smaller overworld share at 5 minutes would leave the 798 where it is, because that beat is not in the measured total.

That 798 is the straight-line measurement. The maze explorer in the next section replaces it.

## Decor messages

B in a dungeon room reads the nearest decor or pillar within one tile, including the eight around the hero and the tile underfoot. The lines live in `content/interactMessages.js`. B again closes the box, and another press reads the same line again. A chest, sign, campfire, or the maiden on the faced tile wins, and no decor line opens. While the line is up, the hero does not walk, the sword does not swing, and enemies, shots, drops, and timers stay put. The active-play clock is held the same way a pause holds it, without the pause menu. The line is not saved and not written to the log. A relaunch resumes paused with the box closed. A potion still drinks while the line is up. The overworld has no decor lines.

The text box wraps instead of shrinking the font. The longest line is the pillar, at 62 characters. At font 14 it wraps to two lines, and the box grows to fit them.

`npm run simulate:slice` is no longer the 798/1000 miss. The maze section has the new numbers. This was not played on a phone. Walk up to each decor kind and a pillar, read it, close it, and read it again. Stand where two are in range. Stand at a chest and at the campfire and press B.

## Maze

The dungeon is a tree of rooms, grown once when the hero enters the cave. The same seed, budget, elapsed time, and pace grow the same tree. The director still supplies the room count and the beat estimates. It does not pick the next room while you walk.

The special dead end holds the iron key. Opening that chest uses the same animation as any other chest and does not grant a potion. The line is "You found an iron key." B closes it. While the line is up, the clock holds and the room waits, the same way a decor line does, because it is that box. A second chest, when the maze has one, still grants a potion. The key stays in the HUD after a death, and the chest stays open. The HUD draws `item_key.png` beside the potion count, at the potion icon's size, and only while the key is held.

The antechamber's door toward the boss starts locked. It uses the upright locked-door tile, the same orientation as every other door. It blocks movement, and clearing the room does not open it. The boss room's side of that doorway still opens when the warden dies. B within one tile of the locked door, including the door's own tile, wins over decor. A chest, sign, campfire, or the maiden on the faced tile still wins. Without the key the line is "The door is locked." With the key, the key leaves the HUD, the door becomes the open tile for good, the door sound plays once, and the line is "The key turns. The door swings open."

Wrap it up still sends the next door to an empty antechamber, and it now unlocks that boss door without a key and without the key line. If the key was already used, the log stays "key". If Wrap it up unlocks it, the log is "wrap_it_up", and a key the hero is still holding stays in the HUD.

The director's room count is multiplied by 1.8, rounded, and capped at 20 maze rooms. Campfire, second chest, key, and dead-end rules still follow that count. Seeds 1 to 1000 are valid at every budget, fresh clock and after the overworld estimate.

Room counts are the same on all 1000 seeds. Before the scale, a fresh clock was 7, 17, 27, 37, 47, and 57 rooms for budgets 5 through 30. After the scale those are 13, 20, 20, 20, 20, and 20. A real cave, with the overworld's 25% already on the clock, was 5, 12, 19, 27, 34, and 42. After the scale those are 9, 20, 20, 20, 20, and 20. The 5-minute cave is now 9 rooms, so it has a campfire and a second chest. `simulate:slice` does not walk the overworld, so its times use the fresh-clock counts.

The minimap is drawn only in maze rooms. It is hidden in the overworld and in the boss, exit, and maiden rooms. It sits in the gap between the playfield and the controls, centered, and it stays up while paused and while a text box is open. A room is a 4-pixel square with a 1-pixel gap. On an iPhone 14 Pro the widest 20-room map is 38 points across and 108 points tall. Thirty percent of that screen is 118 points, and the gap under the playfield is about 117 points, so the 4-pixel cell fits. The cell drops to 3 only when the map would be wider than 30% of the screen. The current room is gold, visited rooms are light violet, and a known unvisited room is a dark outline. A link is drawn only from a visited room to its neighbor. Once the antechamber is visited, its boss door is a link to a dark cell. The map reads the saved visited set and does not change the run.

Tapping the small map enlarges it and freezes the world the same way Pause does. The touch area is the drawn map plus half a cell on every side. The large map is the same drawing at the largest whole-number scale that fits in 90% of the screen width and 70% of the screen height, centered, with a dark violet panel over the playfield and a 1-sprite-pixel border. A tap anywhere collapses it and the game continues from that moment. The time spent enlarged is not written to the log as a pause. Stick, A, B, Pause, Inventory, and Wrap it up do nothing while it is enlarged, and a stick or button that was held is released. It does not open while the pause menu is up, while a text box is open, or on the end screen. Inventory drinks a potion and does not open its own screen, so there is no inventory pause to block. The enlarged state is not saved. Leaving the app while it is enlarged returns collapsed, with the pause menu up. The change is instant and silent.

Doors sit on the center tile of a linked wall: east (11, 5), south (5, 11), west (0, 5), and north (5, 0). Every door uses the original upright door tile, on every wall. The four corners stay wall bricks. The tiles on either side of a door stay wall bricks. Only that one center tile becomes the door.

The hero arrives one tile inside the opposite door. Those four tiles are open floor in every template, so none of them were moved. Death puts the hero one tile inside the west wall, facing into the room, with 3 hearts. Only that room is reset. Other cleared rooms stay cleared, and an opened chest stays open. Drops disappear on leaving a room. Walking back into a cleared room does not bring the enemies back, and the doors stay open. Time spent backtracking stays on the active clock and is not a new beat.

Wrap it up sends the next door to an empty antechamber. If it was already set in the overworld, the hero starts there with the boss door already open. The boss, the exit, and the maiden stay a straight tail after the antechamber.

Save version is 7. A dungeon save keeps the entry elapsed time and pace, the current room, the visited and cleared rooms, the opened chests, the warden's HP, whether the key is held, whether the key chest is open, whether the boss door is unlocked, how that door was unlocked, and the active minutes when the key was found. It also keeps the sword level, whether the overworld sword chest is open, and the active minutes when each sword was found. Those stamps are saved so a resume can still write the log. `key_found_seconds` is 0 when the key was never found. A sword that was never found is blank in the log. Version 6 saves, including a 5-minute run, are discarded. The log adds rooms_total, rooms_visited, dead_ends_visited, key_found, key_found_seconds, door_unlocked, door_unlocked_by, sword_level_final, iron_sword_found_seconds, and steel_sword_found_seconds. rooms_visited counts maze rooms, not the boss, the exit, or the maiden.

A crossing is 9 tiles at 4 tiles a second, 0.0375 minutes. The explorer walks depth-first until it enters the key chest, then walks from there to the antechamber. Turning the key adds no time. Branches that would have come after the key are skipped. First visits also pay the old room-time model.

Before the scale, five minutes finished at mean 5.95, 10th 5.07, median 5.93, 90th 6.84, with 386 of 1000 inside ±0.75. Ten minutes: mean 9.88, 510 inside. Fifteen: mean 13.59, 392 inside. Twenty: mean 17.33, 350 inside. Twenty-five: mean 21.08, 369 inside. Thirty: mean 25.10, 332 inside.

After the scale, five minutes: mean 8.22, 10th 6.37, median 8.34, 90th 10.00. 31 of 1000 finish inside ±0.75, 969 finish above 5.75, and none finish below 4.25. Illegal repeats are 434, because the 13-room maze now has a second chest and both chests use the same beat. Same-template-twice is 350. The steel-sword dead end is another pointer on a room the explorer already walks. Requiring that extra dead end moved the five-minute median from 8.35 to 8.34 and the 90th from 10.01 to 10.00. The pass counts did not change. Ten minutes: mean 11.14, 10th 8.04, median 11.13, 90th 14.13, 406 inside ±1.50, illegal repeats 454, same-template-twice 641. Fifteen: mean 10.95, 265 inside, illegal 421, same-template-twice 615. Twenty, twenty-five, and thirty all finish near 11 minutes, so none of those 1000 runs sit inside their windows. The boss, the exit, and the maiden still end every run. The thresholds are unchanged, so `simulate:slice` fails.

A 10-minute budget's explorer rooms add up to 9.03 minutes of the per-room typical estimates, plus 0.57 minutes of crossings. The simulator then lands at 11.14 minutes. That is the dungeon only. The overworld's own estimate is another 2.5 minutes. A straight walk to the key and then the boss, the exit, and the maiden is 6.50 minutes of typicals. A measured whole run of about 5 minutes is roughly half the dungeon estimate, before the overworld is counted. The estimates were not retuned.

The cap at 20 is why the long budgets now finish near 11 minutes and miss from below. Raising it would lengthen those budgets and would not bring five minutes back inside the window. Putting the scale back to 1 returns the previous 386 of 1000, which is still under 800. Neither change is applied.

This was not played on a phone. Walk the maze and watch the map grow, including back out of a dead end. Tap the map during a fight and confirm the enemies freeze, then tap again and confirm they continue. Hold the stick while tapping the map. Leave the app while the map is enlarged and resume. Check that the map clears the playfield, the stick, and the A and B buttons. Time a 10-minute run.

## Swords and items

The hero starts with the Training Sword, which does 1 damage. The Iron Sword does 2. The Steel Sword does 3. The Warden still has 8 hearts and takes at most 2 from one hit, so those three swords take 8, 4, and 4 hits. A bear, monk, or archivist dies in one hit from the Iron Sword. A lizard or spider still dies in one hit from the Training Sword. The swing lasts 0.15 seconds. While it is running, a 16×16 tile that points up is drawn 12 source pixels ahead of the hero and rotated to the facing: up 0°, right 90°, down 180°, left -90°. Level 1 uses sword_swing_1.png, level 2 sword_swing_2.png, and level 3 sword_swing_3.png. The Steel Sword picture is longer on purpose. The hit rectangle stays 14 by 8 source pixels at every level. The Items panel still uses item_sword_1, item_sword_2, and item_sword_3. The old Kenney swing tiles, assets/slice/5/sword.png and assets/slice/6/sword.png, are gone.

The Iron Sword is one chest on a seeded overworld screen that is not the start, not the cave, and not a mountain. It sits on a walkable tile at least 3 tiles from that screen's gaps, and it blocks movement the way a pillar does. B on the tile in front opens it once. The line is "You found the Iron Sword! It hits harder." The Steel Sword is one chest in a dungeon dead end that is not the key's dead end and not the potion chest. A maze of 8 or more rooms grows again until it has that extra dead end. Opening it does not grant a potion. The line is "You found the Steel Sword! It hits harder still." There is no chest-open sound in the game, so both of these chests are silent. B closes the line. The level never goes down, including after a death, and an opened chest stays open.

Items is a fourth button in the same row as Inventory, Wrap it up, and Pause. On an iPhone 14 Pro that row is about 82 points wide per button, and the labels already shrink to fit. It does not move the playfield, the stick, or A and B. The panel uses the same system font as the other HUD buttons. There is no separate pixel font in the project. Tapping Items pauses the clock the way Pause does and opens a full-screen dark violet panel. It lists the sword icon, its name, and its damage, the heart icon with current and max hearts, the potion icon with the count, and the key icon or "Key: none". A tap anywhere closes it. Stick, A, B, Pause, Inventory, Wrap it up, and the minimap do nothing while it is open. It does not open over a text box, the pause menu, the enlarged map, or the end screen. The potion button still drinks a potion. Whether the panel is open is not saved.

This was not played on a phone. Find the Iron Sword on the overworld, open Items and see level 2, and fight a bear and a lizard. Find the Steel Sword in the dungeon. Fight the Warden at each level if you can. Kill the app and resume with a sword. Swing at each level in all four directions in the dungeon and on the overworld, and check that the picture still sits against the hero and rotates with the facing.

## Run length

The slider runs from 10 to 30 minutes and snaps to every whole minute. It starts at 15. The thumb stays 48 points. On an iPhone 14 Pro the track is about 353 points wide, so the thumb centers are about 15 points apart. That is enough to land on one minute, and the thumb was not made smaller.

The overworld still takes 25% of the budget. The director takes any whole minute in that range. It does not round to a multiple of 5. The maze the player walks is 20 rooms at every minute from 10 to 30, fresh and after that 25%, because the 1.8 scale already passes the cap of 20 at 10 minutes. The plan underneath grows by 2 rooms per extra minute, then the scale and the cap flatten it. The cap and the director were left as they are.

| Minutes | Overworld | Maze rooms |
| --- | --- | --- |
| 10–14 | 4×3 | 20 |
| 15–19 | 5×3 | 20 |
| 20–24 | 5×4 | 20 |
| 25–29 | 6×4 | 20 |
| 30 | 6×5 | 20 |

Every minute from 10 to 30 misses the ±15% window. The dungeon finishes near 11 minutes at all of them. Ten minutes is mean 11.14, with 406 of 1000 inside. Seventeen minutes is mean 11.07, with 68 inside. Thirty minutes is mean 11.23, with none inside. From 20 minutes on, none of the 1000 runs sit inside the window. The boss, the exit, and the maiden still end every run. The thresholds were not changed. Raising the cap of 20 would lengthen the long budgets. Putting the scale back to 1 would shorten them. Neither is applied.

This was not played on a phone. Pick 10, 17, and 30 and check the label, the overworld size, and that the dungeon is 20 rooms. A full 17-minute run and a full 30-minute run were not timed on a device. The dungeon simulator puts both near 11 minutes before the overworld walk.

## Heart containers

A new run starts with 3 hearts. That number is `START_HEARTS` in `game/sliceHero.js`. The hero, the HUD, a new save, and both simulators read it. The absolute cap is `START_HEARTS + 2`, which is 5. Death still restores `START_HEARTS` (3), even after a container. The text game's own heart constant is unchanged.

One container sits on the overworld and one in the dungeon. Walking onto the tile raises the maximum by 1 and fills every heart, plays `heart_container.wav`, and removes the item. It does not play the normal heart sound. The new heart is drawn full on that same update. There is no separate empty frame. The row shows the current maximum, so it is 3, then 4, then 5. Five hearts is the same width the HUD already used when the maximum was always 5, so it still fits beside the potion and the clock.

The overworld container is a seeded tile, not written into the screen. It is not on the start screen or the cave screen. It is off the shortest screen route to the cave when another screen exists. The tile is at least two tiles in from the edge, walkable, and not on an enemy spawn or the iron chest. For a 15-minute seed the spots are: seed 1 screen (4, 2) tile (2, 6); seed 2 screen (3, 0) tile (2, 9); seed 3 screen (4, 0) tile (6, 3).

The dungeon container is a dead end that is not the start, the key room, the boss, or the room before the boss. It sits on a floor tile at least two tiles from the doors and the template props. The floor decoration that would have used that cell is skipped, so nothing covers the container. Across 42,000 mazes (every minute from 10 to 30, seeds 1 to 1000, fresh and after the overworld estimate) the farthest-room fallback happened 0 times. A sample of 4,000 of those also never had to relax the two-tile gap. For a 15-minute seed the rooms are: seed 1 room 0,2 (`combat_e`) tile (9, 5); seed 2 room 1,-1 (`combat_g`) tile (7, 7); seed 3 room -1,1 (`chest`) tile (1, 10). Seed 3's room is a chest room. The container is on the floor, not inside the chest.

Collected flags and the current maximum are saved. Save version 8 drops a version 7 save. Campfires, potions, and enemy heart drops still heal by the same amounts, and they stop at the current maximum instead of always 5.

The overworld simulator still passes seeds 1 to 1000 at every minute from 10 to 30. The 10-minute and 20-minute walk times are unchanged (straight 13.0, 10.5, 10.8 and 16.0, 16.8, 12.8 seconds; sweep 64.5, 45.5, 60.3 and 117.0, 115.8, 101.3). The simulated hero starts at 3. The straight tile path steps on the container in 518 of 21,000 runs. The sweep steps on it in 2,968. The container's screen is off the fewest-screen route, and the tile path can still enter that screen.

The dungeon simulator's times match the run-length section. Ten minutes is still mean 11.14 with 406 of 1000 inside the window. Thirty minutes is still mean 11.23 with none inside. The same-room and illegal-repeat lines are unchanged. The thresholds were not moved. The explorer walks rooms, not tiles inside a room, so it counts a pickup when it enters the container's room. That happened on 10,433 of 21,000 runs. The farthest-room fallback was 0.

This was not played on a phone. Start a run and see 3 hearts. Walk onto the overworld container and see 4 full hearts. Find the dungeon one and see 5. Leave the room, die, and resume, and check that the container stays gone.

## Snow in the north

From 10 minutes up, the northern row of the overworld is snow. A 5-row grid (30 minutes, 6×5) uses the top two rows. The rows under that still get grass, desert, and mountain by the old nearest-seed rule. The start screen and the screens to its left, right, and up stay grass. Across seeds 1 to 1000, the desert fallback (no cell at least 2 screens from both the start and the mountain) did not run at any minute from 10 to 30. The entrance fallback did not run either: the farthest snow screen always sits at least 70% of the way across the snow, so the seed picks among those screens.

Snow screens: 4 on a 4×3 grid (10–14 minutes), 5 on a 5×3 (15–19), 5 on a 5×4 (20–24), 6 on a 6×4 (25–29), and 12 on a 6×5 (30). The cave is on one of those snow screens, framed by snow boulders. Screen distance from the start, for seeds 1, 2, and 3: 10 minutes is 3, 4, 3; 15 minutes is 3, 3, 4; 30 minutes is 6, 5, 6.

One old man stands on the start screen. He is solid, faces down, and does not move. B within one tile opens "Young traveler, the dungeon you seek lies in the snowy mountains to the north." and holds the clock the same way the other message box does. B again closes it. A sword swing does not touch him: the swing only tests bears, lizards, and spiders. Save version 9 drops a version 8 save. His tile and the cave both come from the seed, so the save has no new fields. `overworld_biomes_visited` can include `snow`.

The overworld simulator passes seeds 1 to 1000 at every minute from 10 to 30. The straight path steps on the heart container in 500 of 21,000 runs. The sweep steps on it in 3,581. Walk times for the printed seeds are now 10 minutes straight 10.8, 13.3, 11.3 seconds and sweep 63.3, 68.3, 54.8; 20 minutes straight 14.0, 13.3, 17.3 and sweep 110.0, 111.8, 102.8. The cave is in the north, so those walks are a different path. The pass rules were not loosened.

This was not played on a phone. On a 15-minute run, check that the north is snow, the old man speaks, and the cave is in the snow.

## Two dungeons

The snow cave is dungeon 1. Dungeon 2 has its own entrance, a locked gate on a mountain screen. Among mountain screens at least 70% of the way to the farthest mountain (rounded up), the seed picks one. The frame is mountain boulders, the same placement as the cave. While locked, the gate uses the existing locked-door picture (`tile_door_locked`). Once open, it uses the cave-mouth picture. If that locked door looks wrong out on the mountain, it needs a new picture. None was drawn.

B beside the locked gate, without the gate key, shows "The door is locked." With the gate key, the door opens, the key is used up, and `door_open` plays. Walking in starts dungeon 2 in its entrance room. The unlocked gate stays unlocked in the save.

Dungeon 1 is the same kind of room tree, with no boss, no boss door, and no antechamber. Its size is the existing minutes-to-rooms conversion applied to a quarter of the time left, then held between 4 and 10 rooms. The seed and the room count are stored when the layout is first built, so a resume rebuilds that same dungeon. The key room is the dead end farthest from the entrance. Ties use the seed. That room holds the gate-key chest, the level-2 sword on a floor tile beside the chest, and the only exit door. The door starts shut and opens, with `door_open`, when the chest is taken. Walking through it puts the hero on the overworld tile just below the snow cave. Killed enemies, the open chest, and the taken sword stay gone if you go back in. Wrap it up inside dungeon 1 moves the hero to that key room and does nothing else. Wrap it up inside dungeon 2 is unchanged.

The overworld heart container stays. The dungeon heart container is in a dead end of dungeon 1 that is not the key room. Dungeon 2 has none. On a 4-room maze the key room is often the only dead end, so the container uses the farthest other room. That fallback is 170 of 1000 seeds at 4 rooms, 60 of 1000 at 5 rooms, 2 of 1000 at 7 rooms, and 0 at 9 and 10 rooms. Across seeds 1 to 1000 and every minute from 10 to 30, that is 864 of 21000 mazes.

Dungeon 2's generator, size, boss, and maiden are unchanged. It is already sized from the time left when you first enter it. The 20-room cap means it is 20 rooms at every minute from 10 to 30, fresh and after the overworld. The director file was not edited. The overworld beat is still a quarter of the budget. Dungeon 1 spends a quarter of whatever time is left, through the same room conversion, then the 4-to-10 clamp. Nothing else in the timing changed.

The level-2 sword used to be the iron chest on the overworld. The level-3 sword used to be the steel chest, an off-path dead end in dungeon 2 that was not the boss-key room. Level 2 is now only the floor pickup in dungeon 1's key room. Level 3 is the floor pickup beside the boss-key chest. The steel chest is still in the maze, because that generator was not changed, and opening it no longer gives a sword or a potion. Sword damage is still 1, 2, and 3. The Warden still loses at most 2 from one hit.

Both keys use `item_key.png`. The items list labels them "Gate key" and "Boss key". The pictures are the same. A second picture would tell them apart at a glance. The gate key opens only the mountain gate. The boss key opens only the boss door. Each is used up when its door opens. A run cannot reach the maiden without both.

Save version 10 drops a version 9 save. It stores the gate key, whether the gate is unlocked, dungeon 1's seed, room count, opened chest, killed enemies, taken sword, and open exit, plus the dungeon 2 state and the sword level. The run log adds `dungeon1_entered_at`, `dungeon1_cleared_at` (when the exit door opened), `gate_unlocked_at`, `dungeon1_rooms`, and `dungeon2_rooms`.

Room counts if you enter after the overworld's quarter of the budget has been spent: 10 minutes is 4 and 20, 15 minutes is 5 and 20, 20 minutes is 9 and 20, 30 minutes is 10 and 20. If the whole budget is still left, dungeon 1 is 4, 9, 10, and 10 at those four lengths. Dungeon 2 stays 20.

The dungeon simulator still misses its window, and the thresholds were not moved. Adding dungeon 1's rooms lengthened the clock. Ten minutes went from mean 11.14 (406 of 1000 inside ±1.50) to mean 13.13 (260 of 1000). Fifteen minutes went from mean 10.95 (265 of 1000 inside ±2.25) to mean 13.61 (573 of 1000). Thirty minutes went from mean 11.23 (0 of 1000 inside ±4.50) to mean 17.17 (still 0 of 1000). Boss, exit, and maiden are still 1000 of 1000. Illegal repeats at 10, 15, and 30 minutes are still 454, 421, and 440. Same-room-twice at 10 and 30 minutes is still 641 and 677, which was already the line that fails the process. That check was not loosened.

The overworld simulator passes seeds 1 to 1000 at every minute from 10 to 30. The gate is on a mountain screen, on a different screen from the snow cave, and the tile under it can be reached from the spawn. Walk times for seeds 1 to 3 are unchanged from the snow report: 10 minutes straight 10.8, 13.3, 11.3 seconds and sweep 63.3, 68.3, 54.8; 20 minutes straight 14.0, 13.3, 17.3 and sweep 110.0, 111.8, 102.8. The straight path steps on the heart container in 516 of 21000 runs. The sweep steps on it in 3541. Those two counts moved because the iron chest is gone and one mountain screen is now the gate.

This was not played on a phone. A 15-minute run on the iPhone is the check: the old man, the snow, dungeon 1, the key and the sword, the exit, the gate, dungeon 2, the boss, and the maiden.
