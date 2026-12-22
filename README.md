# ⚡ FC27 Sprint Lab

A fun little web tool for **EA SPORTS FC 27**: look up any player's **PlayStyles, height, weight and stats**, see their **AcceleRATE** type, and plot their **sprint curve over distance and time**. You can compare up to 5 players and race them.

## Run it

```powershell
cd C:\Users\sahan\.gemini\antigravity\scratch\fc27-sprint-lab
npm start
```

Then open http://localhost:5173. Needs Node 18+ and internet access. There are no npm dependencies.

Run the model tests with `npm test`.

## Features
- **Player search**, using EA's official FC ratings database (the same data as ea.com/games/ea-sports-fc/ratings)
- **Player card**: photo, club/nation, height, weight, BMI, age, foot, skill moves, weak foot
- **PlayStyles and PlayStyles+**, with icons and descriptions (hover a chip)
- **All stats**, grouped by category with coloured bars
- **AcceleRATE** worked out from height, agility, strength and acceleration, with a manual override
- **Charts**: speed vs distance, speed vs time, distance vs time, and gap to the leader vs distance
- **Split times** at 5/10/20/30/40/50 m, plus top speed and time to reach 95% of top speed
- **Animated sprint race** between the players you're comparing
- **Toggles**: with-ball sprint (Dribbling, Rapid/Rapid+) and the weight/height effect
- **Custom players**, so you can try any stat combination yourself

## The sprint model (an estimate!)
EA doesn't publish its movement engine, so these curves are a fan-made model:

- Top speed comes from **Sprint Speed** (≈27 km/h at 50 up to ≈34 km/h at 99)
- Peak acceleration comes from **Acceleration**, with a boost from Quick Step (+7%) or Quick Step+ (+14%)
- **AcceleRATE** shapes the curve: `dv/dt = A·(1−x)·(1 + b·(0.6 − 1.2x))`, where `x = v/vmax`.
  The value of `b` runs from +1 (Explosive: very fast start) to −1 (Lengthy: slow start, but keeps accelerating for longer).
- **Weight effect**: a BMI-based multiplier on acceleration of between −7% and +6%
- **With ball**: top speed is scaled by Dribbling, and Rapid/Rapid+ add a bonus

The AcceleRATE thresholds are the community-documented rules from FC 25. If FC 27 changes them, edit `RULES` in `public/sim.js`.

## Files
- `server.mjs`: static server plus the `/api/search` proxy to EA's ratings API, with a 10-minute cache
- `public/sim.js`: AcceleRATE rules and the sprint physics
- `public/chart.js`: SVG line charts with hover tooltips
- `public/app.js`: UI logic
- `test/sim.test.mjs`: model tests

Not affiliated with EA.
