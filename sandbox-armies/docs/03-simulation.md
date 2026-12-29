# 3. Simulation

Units: metres, seconds, kilograms. The field is 400 × 240 m, or 640 × 384 or 960 × 576 if the setup asks for it.

## Determinism rules

Anything in `core`, `behaviours`, `attacks`, `units` or `sim` must follow these:

1. **Fixed tick.** Every tick is 1/30 s. Playback speed changes how many ticks run, never their length.
2. **Exact maths only.** Allowed: `+ - * /`, `Math.sqrt`, `floor`, `ceil`, `round`, `abs`, `min`, `max`, `imul`. These are exactly specified. Not allowed: `sin`, `cos`, `atan2`, `pow`, `exp`, `hypot`, because browsers may round them differently.
3. **No outside input.** No `Math.random`, `Date` or `performance`.
4. **Stateless random.** `SA.random(seed, tick, unitId, purpose)` hashes its inputs, so adding a roll in one place never shifts the rolls elsewhere.
5. **Fixed order.** Units are processed by index and never by object-key or `Set` order.
6. **Simultaneous damage.** Hits go into a buffer that is applied at the end of the tick. Two soldiers can kill each other.

`sim.hash()` summarises positions, velocities, health, targets, cooldowns, behaviour state, squads, slots, who has heard the latest order, arrows, morale and projectiles in 32 bits. Equal hashes at the same tick mean equal battles.

Drawing code is exempt, as it never writes to the simulation.

## Tick order

| #   | Stage            | Notes                                                                                                  |
| --- | ---------------- | ------------------------------------------------------------------------------------------------------ |
| 1   | Grids            | The collision grid every tick, one of the two team grids per tick, coarse map every 10 ticks           |
| 2   | Targeting        | Each unit re-checks every 8 ticks, every 16 if no enemy was within 16 m, or at once if its target died |
| 2a  | Supply           | Boxes are hauled every tick, idle carriers sent out every 10 ticks                                     |
| 2b  | Squads           | Where friends stand, for cavalry; formation centres, headings, wheeling and closing up                 |
| 2c  | Morale           | Runners every tick, each squad's morale every 15 ticks                                                 |
| 3   | Think            | Each unit's behaviour runs every 3 ticks and sets a desired velocity                                   |
| 4   | Move and collide | Every tick; overlaps between men with no enemy within 16 m every other tick                            |
| 5   | Attack           | Units with a target in range and no cooldown                                                           |
| 6   | Projectiles      | Those due to land resolve                                                                              |
| 7   | Damage           | Buffer applied, deaths recorded                                                                        |
| 8   | Victory check    |                                                                                                        |

Staggering uses `(tick + phase) % n`, where `phase` is a seeded random number per unit. Using the unit number instead gave one army a measurable advantage: in mirrored knight battles, whichever side was listed first lost about 80% of the time.

## Physics

- Units are circles with a radius and mass.
- **Steering:** velocity moves toward the desired velocity, limited by `accel`.
- **Overlap:** both units are pushed apart, the lighter one further. Pushes are summed from start-of-tick positions, then applied together and capped at 0.4 m per tick.
- **Impact:** enemies that collide lose part of their closing speed, split by mass, so horses shove men but get bogged down in a crowd.
- **Knockback:** adds velocity. It is defined as the speed given to an 80 kg target, and heavier targets move less.
- **Speed cap:** 14 m/s for everyone. **Edges:** units are held inside the field.

## Formations

Each block is a **squad**, and each soldier owns a **slot**: a place relative to the squad's centre. Formations never override physics. A soldier only asks for a velocity toward his slot, so he can be shoved off it and has to walk back.

- **Centre:** wherever the formation best fits the soldiers who are keeping it, so one shoved man hardly moves it.
- **Marching:** the squad moves in the average direction its soldiers want to go, plus a pull toward each man's slot. The further men are off their marks, the slower it goes, down to a quarter of top speed. If soldiers disagree, with enemies on several sides, each makes his own way.
- **Wheeling:** a squad that turns keeps everyone in his slot and swings round as one, no faster than its outermost man can follow. A block that looks the same from behind turns about on the spot first. A wedge brings its point round, unless it is so big that re-forming is quicker.
- **Breaking off:** melee soldiers leave the formation to fight within 8 m of their target, or 1.5 seconds' travel if that is further. A wedge holds together until about 3 m, so that it hits as a wedge.
- **Waiting:** a soldier stuck behind a squadmate who is fighting waits his turn, so ranks don't crush together.
- **Archers** go close enough for their rear rank to shoot. While standing they shuffle back into place at 0.5 m/s, slow enough to keep shooting.
- **Closing up:** every 2 seconds gaps left by the fallen are filled from behind. The next man in the file steps up, then the one behind him, so the gap moves to the rear and nobody shuffles sideways. Only a gap with nobody behind it is filled by a man from the rear rank. The front rank stays put, and the captain keeps his place. A squad down to one rank closes up sideways. A man on his way to a gap (`sim.stepping`) does not count toward the squad's centre until he is within 0.5 m of his mark, or the squad would drift away from the side where men fall.
- **Stuck:** a man standing still over 0.5 m off his mark, in a squad that is not fighting, steps round by his own right. Otherwise two men in each other's way would push for ever.
- **Assigning slots** happens anew when a squad gets an order after losses or changes shape, turns about or rallies: the men already furthest forward get the front rank, and each rank fills from side to side, so few paths cross.

A block starts out facing the other side unless its setup turns it (`fx`, `fy`). Squads that hold keep that facing; others wheel round once they march.

### Orders

`sim.order(squad, { formation, width, x, y, fx, fy, release })` takes any of these. A position sends the squad there to hold until it is released. Without a facing, a squad sent on a real journey faces the way it goes, and one nudged a few metres keeps its facing. Soldiers who are **fighting** ignore orders until they are free: for melee, that means an enemy within 0.5 m beyond reach, for ranged units an enemy within 2 m. So archers stop shooting to obey a move. Soldiers holding a position step out up to 5 m to meet an enemy, then return.

**Orders spread from the captain**, the man nearest the middle when the battle starts. An order travels outward from him in a circle at 12 m/s (`CARRIES` in `squads.js`), and each soldier carries on as he was until it reaches him (`sim.heard`). 400 men in a line 60 wide have all set off after about 3 seconds; five men notice no delay. If the captain is dead or running, the man nearest the middle passes orders on at half that speed. Nobody takes over as captain.

- The squad's place, formation and facing change at once, but its centre starts slowly and speeds up as more men hear. Men who have not heard don't hold the centre back. Afterwards it settles until it fits everyone again.
- A second order spreads the same way. A man still waiting for the first acts when either would have reached him, so orders in quick succession leave nobody behind.
- Placing blocks before the battle is not an order, and is instant.

A squad on its way somewhere counts as marching for the 60-second draw rule. One that has arrived does not.

### Cavalry and friends

Cavalry (units tagged `cavalry`) goes round friendly squads where there is room, instead of shoving through them.

- **Squads** on the march or under orders look at the straight way to where they are bound every 15 ticks. If friends stand on it, they compare it with the ways round by the corners of those squads, and take the shortest, keeping formation. A metre through friends counts as four, so a long way round is not worth it. Once on its way round one side, a squad changes sides only for a way that is clearly shorter. Friends going the same way at a good pace are not in the way.
- **Riders on their own** (charging, pulling back, skirmishing or fetching arrows) bend toward the corner of the squad in front of them, on the shorter side, up to 28 m out of their way.
- **No way round:** from one field edge to the other, in a corner, or already among friends, they ride straight on as anyone else would. An enemy who is fighting friends is still charged head on. Only the heading ever changes, never the speed.
- Squads that are running away, and single men away from their squad, are not avoided. Nor do runners avoid anyone.

## Morale

Each squad has morale from 0 to 100, checked twice a second. `morale: false` in a setup turns all of this off.

```
worn    = 100 × share of the squad lost / (0.34 + 0.7 × steadiness)
morale  = 100 − worn − 30 per earlier rout − grief − strain        strain: 0 to 0.4 × worn
```

- **Losses decide.** The share is of the men the squad formed up with, so big and small squads hold equally long. (Deep ones still last a little longer in practice, as their captain is better sheltered.) Steadiness is the unit's `morale` stat out of 100. Points worn away never come back.
- **Strain** speeds a break up. It grows with quick losses, wounds from the side or behind, charges and blasts, being outnumbered by more than 3 to 2 nearby, and friends running past. It fades with time, faster away from the enemy or when the enemy runs. Because its limit grows with the losses, nothing nearby can break a squad that is still whole.
- **Grief:** a squad whose captain is killed loses 25 points at once. 15 of them come back over 30 seconds, the other 10 never. That alone cannot break a squad, but one already worn down may go. A captain who flees is not mourned, and with morale off his death is only reported.
- **In practice** a squad of steadiness 60 whose captain lives breaks at 61 to 72% lost if nothing else troubles it, and never before 43%. Just after losing him it can break from 30%. In a plain fight, where he often falls, it is about 47%. Archers (35) break sooner and knights (85) later.
- **Moods:** steady, wavering (under 50), broken, rallying. Each squad breaks at its own seeded limit between 5 and 20.
- **Broken:** over 2.5 seconds the men turn one by one and run, each on his own line and at his own pace, away from the enemy and roughly toward their own side. They do not fight or take orders. One who reaches any edge has fled.
- **Rallying:** after 7 seconds, once most of the squad is clear of the enemy, one roll decides. It is likelier for steady units, for squads with more men left, and on the first rout. If the whole enemy army is running too, it always succeeds. The willing gather, re-form and fight again, starting from 70 points and counting losses afresh from the men now there. The rest keep running.
- **Shattered:** a squad that fails the roll, stays among the enemy for 40 seconds (15 if nobody on its side fights on), breaks a third time or has under 10% of its men left never returns.

"Nearby" means a man's own 16 m cell and the 8 around it. All squads are checked on the same tick, so neither side gains by going first.

A side loses when nobody is fighting and no squad can still rally.

## Targeting

The target is the nearest enemy within `sight`, ignoring any inside the attack's `minRange`. A running enemy counts as four times as far away, so those still fighting come first and nobody chases for long. The search starts from the previous target, works outward row by row, and stops as soon as nothing closer is possible. Grids may be a tick old: each knows how far units may have strayed since, and searches look that much wider, so the answer is exact.

Units with no enemy in sight use the **coarse map**: 16 m cells, each knowing the bounds of the closest group of enemies, not counting men who are running away. They walk to the nearest point of those bounds, so a wide line advances as a line rather than bunching up. `sight` is at least 25 m, more than a coarse cell's diagonal, so a unit arriving there always sees someone.

A marching unit sticks with its chosen group until another is clearly closer (under 60% of the squared distance). Without this, a unit between two groups can turn back and forth forever.

## Combat

Range is measured edge to edge.

```
raw    = damage × random(0.85 to 1.15) × charge multiplier × bonusVs multiplier
dealt  = the larger of (raw − armour) and (raw × 0.2)
```

If a target has several matching tags, the largest `bonusVs` applies.

`armour` is the man's own: see below.

- **Charge:** a melee attacker closing at `charge.minSpeed` or faster multiplies its damage and adds knockback.
- **Spread:** men standing together share a nearest enemy, so archers do not aim at him but over an area. Each shot picks a random point within `aimSpread` (9 m) of him, or half his distance if that is less, and goes for the enemy closest to it who is in range. If the point is empty ground, the one opposite is tried too, so that men at the edge of a block do not draw everything meant for the ground beside them. Catapults do not spread.
- **Aim:** a shooter whose chosen target has friends within `clearance` (3.5 m, about two rows) shoots at the closest enemy behind it who does not, or the one with the most room. With `friendlyFire` it keeps at least the splash radius plus scatter clear. Someone that close to the shooter himself is shot directly. Movement still follows the nearest enemy.
- **Projectiles:** aimed at where the target is heading, with scatter that grows with distance. They have a flight time and resolve only on landing. An arrow hits whoever is nearest to its landing point, friend or enemy, if anyone is close enough. Without `friendlyFire` it can only hit enemies. Arrows in flight pass over everyone. Splash hits everyone in its radius, falling to 40% at the edge.

### Lucky hits

An arrow may find a **vital spot** and do 10 times the damage (`vital`). The chance is `vital.chance × (1 − armour / 10)²`, so armour of 10 or more rules it out. Hits an archer's arrows need to kill:

| Target    | On average | Killed by one hit |
| --------- | ---------- | ----------------- |
| Archer    | 1.7        | 32%               |
| Spearman  | 2.5        | 19%               |
| Swordsman | 3.5        | 6%                |
| Knight    | 6.7        | 1.5%              |

Arrows that armour or a shield stops come on top of these.

### Armour and shields

A block may choose its body armour and whether it has shields (`js/sim/armour.js`). Without a choice it gets what the unit usually has. A unit's `armour` figure belongs to its usual level; another level moves it by the difference in points, never below 0. Siege engines have no choice.

| Level      | Points | Stops a blow | Stops an arrow |
| ---------- | ------ | ------------ | -------------- |
| None       | 0      | 0%           | 0%             |
| Leather    | 2      | 3%           | 5%             |
| Steel      | 5      | 6%           | 10%            |
| Full plate | 8      | 10%          | 20%            |
| Shield     | 0      | + 8%         | + 15%, or 50% overhead |

- A **captain** wears one level more than his men, up to plate. Arrow carriers have no shields.
- Something **stopped** does no damage and frightens nobody, but a charging horse still knocks the man back. Chances combine as separate tries. Nothing stops a catapult stone.
- A **shield** covers the front: about 75° either side of the enemy he is watching, or of the way his squad faces.
- **Overhead:** a man who is not fighting (as defined under Orders), shooting or running holds his shield up. It then stops arrows from any side. So the rear ranks cover themselves while the front rank fights.
- A man running away has thrown his shield down.

### Arrows and carriers

Archers carry 40 arrows each. Every 20 of them come with one **carrier**, a man on top of the number placed. The game calls them "runners"; in the code that word means men running away.

- **Box:** each squad with carriers keeps a box of arrows 6 m behind its rear rank. It never runs out and cannot be destroyed. When the squad moves on, the box is hauled after it, as long as a carrier is at work. A broken squad leaves it behind.
- **Carriers** have no slot and never shoot. They wait behind the box with arrows for 4 men, run to those who have **run out**, fill them up to 40 and go back for more. No two go to the same man. They back away from enemies who come close, and can be hit, killed or put to flight like anyone else.
- **Out of arrows:** an archer keeps his place while a carrier is at work, and uses a knife (damage 8, reach 0.8 m) on anyone in contact. Once no carrier is left, those who are empty leave the ranks and attack with knives, even if their behaviour is to hold position. If the player sent the squad somewhere, they stay with it until an enemy is close.
- Carriers with no archers left alive drop their load and fight with knives too.

**Horse archers** carry 30 arrows and have no carriers (`selfServe`). Their box stands at the middle of the block they started in and never moves.

- A rider who runs out leaves the ranks by himself, whatever his behaviour or orders, and rides for the box at 1.25 times his usual top speed. Within 2.5 m of it, or more for a big squad (about 12 m for 1,000), he has 30 arrows again and rides back to his place. He is in the ranks once within 3 m of it.
- On the way out he uses his knife on enemies in contact but does not stop for them, even if they hold the box. On the way back he shoots, and turns away from an enemy within 8 m.
- Men who are away keep their slot but have no say in where the squad's centre is or which way it marches, and do not count as fighting. If all are away, the centre is the middle of wherever they are.
- Nobody sets out while the squad is broken or rallying, and those who run forget the errand.
- Men on this errand count as marching, so the battle is not called off as a draw.

## Performance

Budget: with 80,000 units (the most allowed) about 16 ms per tick averaged over a whole battle and 20 ms in the thick of it; 10,000 take about 2 ms. A 30 Hz tick leaves 33 ms for simulation and drawing at 1× speed.

- Typed arrays are allocated up front, with next to no per-tick objects.
- Collision cells are 2 m. Each pair of neighbouring cells is checked once. Units with a radius over 1 m do their own wider search.
- At this size memory is the limit, not arithmetic: read arrays in order, take them out of `sim` before a loop, and avoid looking up a far-off target when `sim.close` is 0.
- If the computer falls behind, the battle runs slower than real time. Ticks are never skipped.
