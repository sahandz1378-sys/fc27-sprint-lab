// EA SPORTS FC 27 Outfield Chemistry Styles (0 / 1 / 2 / 3 Chemistry)
// Values are the 3-chem stat boosts; 2-chem scales by 1/2 (rounded) and 1-chem by 1/4 (rounded),
// matching EA FC's 3-diamond chemistry boost tiers.

export const CHEM_STYLES = {
  NONE:       { label: 'No Chem / Base', boosts: {} },
  BASIC:      { label: 'Basic',      boosts: { sprintSpeed: 4, positioning: 4, shotPower: 4, volleys: 4, penalties: 4, vision: 4, shortPassing: 4, longPassing: 4, curve: 4, agility: 4, ballControl: 4, dribbling: 4, defensiveAwareness: 4, standingTackle: 4, slidingTackle: 4, jumping: 4, strength: 4 } },
  HUNTER:     { label: 'Hunter',     boosts: { acceleration: 8, sprintSpeed: 8, positioning: 4, finishing: 8, shotPower: 8, volleys: 12, penalties: 8 } },
  SHADOW:     { label: 'Shadow',     boosts: { acceleration: 8, sprintSpeed: 8, interceptions: 8, headingAccuracy: 4, defensiveAwareness: 8, standingTackle: 8, slidingTackle: 12 } },
  CATALYST:   { label: 'Catalyst',   boosts: { acceleration: 8, sprintSpeed: 8, crossing: 12, freeKickAccuracy: 8, shortPassing: 4, longPassing: 8, curve: 8 } },
  HAWK:       { label: 'Hawk',       boosts: { acceleration: 4, sprintSpeed: 4, positioning: 4, finishing: 4, shotPower: 8, longShots: 8, volleys: 4, penalties: 4, jumping: 8, strength: 4, aggression: 8 } },
  ANCHOR:     { label: 'Anchor',     boosts: { acceleration: 4, sprintSpeed: 4, interceptions: 4, headingAccuracy: 4, defensiveAwareness: 4, standingTackle: 8, slidingTackle: 8, jumping: 8, strength: 4, aggression: 4 } },
  ENGINE:     { label: 'Engine',     boosts: { acceleration: 4, sprintSpeed: 4, vision: 4, crossing: 8, freeKickAccuracy: 4, shortPassing: 4, longPassing: 4, curve: 8, agility: 4, balance: 8, dribbling: 8 } },
  FINISHER:   { label: 'Finisher',   boosts: { positioning: 4, finishing: 12, shotPower: 8, volleys: 12, penalties: 4, agility: 8, balance: 4, dribbling: 12 } },
  ARCHITECT:  { label: 'Architect',  boosts: { vision: 8, freeKickAccuracy: 4, shortPassing: 12, longPassing: 8, curve: 4, jumping: 4, strength: 12, aggression: 8 } },
  MARKSMAN:   { label: 'Marksman',   boosts: { finishing: 8, shotPower: 4, longShots: 8, penalties: 4, reactions: 4, ballControl: 8, dribbling: 8, jumping: 8, strength: 8 } },
  ARTIST:     { label: 'Artist',     boosts: { vision: 8, crossing: 12, longPassing: 12, curve: 4, agility: 12, reactions: 4, dribbling: 4 } },
  MAESTRO:    { label: 'Maestro',    boosts: { shotPower: 8, longShots: 8, volleys: 4, vision: 4, freeKickAccuracy: 8, shortPassing: 8, longPassing: 4, reactions: 4, dribbling: 8 } },
  POWERHOUSE: { label: 'Powerhouse', boosts: { vision: 8, crossing: 4, shortPassing: 12, longPassing: 8, curve: 4, interceptions: 8, defensiveAwareness: 4, standingTackle: 12 } },
  BACKBONE:   { label: 'Backbone',   boosts: { vision: 4, longPassing: 8, interceptions: 4, headingAccuracy: 4, defensiveAwareness: 8, standingTackle: 8, slidingTackle: 4, jumping: 8, strength: 4, aggression: 8 } },
  SENTINEL:   { label: 'Sentinel',   boosts: { interceptions: 4, headingAccuracy: 12, defensiveAwareness: 8, standingTackle: 8, slidingTackle: 8, jumping: 12, strength: 8, aggression: 4 } },
  GUARDIAN:   { label: 'Guardian',   boosts: { balance: 8, ballControl: 8, dribbling: 12, interceptions: 8, headingAccuracy: 4, defensiveAwareness: 8, standingTackle: 8, slidingTackle: 12 } },
  GLADIATOR:  { label: 'Gladiator',  boosts: { positioning: 8, finishing: 4, shotPower: 8, volleys: 8, interceptions: 4, headingAccuracy: 8, defensiveAwareness: 4, standingTackle: 8, slidingTackle: 12 } },
  SNIPER:     { label: 'Sniper',     boosts: { positioning: 4, shotPower: 12, longShots: 12, volleys: 8, penalties: 4, jumping: 12, strength: 8, aggression: 4 } },
  DEADEYE:    { label: 'Deadeye',    boosts: { positioning: 8, finishing: 8, shotPower: 12, longShots: 4, vision: 8, shortPassing: 12, curve: 4 } },
};

const CHEM_SCALE = [0, 0.25, 0.5, 1];

export const BODY_TYPE_OPTIONS = [
  'Lean', 'Short & Lean', 'High & Lean',
  'Average', 'Short & Normal', 'High & Average',
  'Stocky', 'Short & Stocky', 'High & Stocky',
  'Unique',
];

/**
 * Return a new player object with effective stats after applying Chemistry Style + Chemistry (0..3)
 * and optional bodyType override, plus a `boosts` map for UI display.
 */
export function applyChem(player, chemStyle = 'NONE', chem = 3, bodyTypeOverride = '') {
  const scale = CHEM_SCALE[Math.max(0, Math.min(3, Number(chem) || 0))];
  const def = CHEM_STYLES[chemStyle] || CHEM_STYLES.NONE;
  const baseStats = player.stats || {};
  const stats = { ...baseStats };
  const boosts = {};
  if (scale > 0) {
    for (const [k, maxBoost] of Object.entries(def.boosts)) {
      const add = Math.round(maxBoost * scale);
      if (add > 0 && baseStats[k] != null) {
        const next = Math.min(99, baseStats[k] + add);
        boosts[k] = next - baseStats[k];
        stats[k] = next;
      }
    }
  }
  return {
    ...player,
    bodyType: bodyTypeOverride || player.bodyType || 'Average',
    stats,
    boosts,
    chemStyle,
    chem,
  };
}
