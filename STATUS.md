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

Tiers 2 and 3 lay a stepped light circle on the room tiles and the decor, centered on the hero. The hero, enemies, shots, pickups, and the telegraph stay at full brightness. The darkest step is 35%.

"Next to" is the four tiles that share a side. Tier 2 uses the three bands that were written for it. Frame time before and after this change was not measured on a device, and the darkness was not reduced. The ink drawing that came with the tension files is the archivist's projectile.

## Archivists

The Hollow Archivist is a second enemy. Tier 0 rooms are all monks. Tier 1 replaces the marker farthest from the entry. Tier 2 replaces the two farthest, and every room keeps at least one monk. The boss room is unchanged. He has 2 hearts, walks at 1.2 tiles a second, and tries to stay between 3 and 5 tiles away. Every 3 seconds, while the hero is within 6 tiles, he flashes white for 0.4 seconds and throws one ink shot. Ink moves at 2.5 tiles a second, costs 1 heart, and stops on a wall, a pillar, or the hero. A sword hit is the same as a monk's, including the 15% heart drop. The door opens when every enemy is dead. The run log and the end screen record archivists killed and ink hits. `npm run simulate:slice` was run again with the model and the thresholds unchanged. The output matches the block above, and it still passes.
