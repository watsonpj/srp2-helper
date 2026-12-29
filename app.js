window.SRP2_BUILDS = window.SRP2_BUILDS || {}; window.SRP2_BUILDS['app.js'] = '2026-12-29a'; // srp2-build-stamp
/* ============================================================
   SRP2 Session Ledger — app logic
   All state lives in memory (no localStorage), everything runs
   client-side. Re-upload your CSV each session; export when done.
   ============================================================ */

// If data.js failed to load (wrong path, missing from the deployment, etc.)
// every DEFAULT_* const below is undefined, and without this check the whole
// script would silently die on the next line — no event listeners would ever
// attach, so every button on the page would look broken with zero indication
// why. Fail loudly instead.
if (typeof DEFAULT_ACTIONS === 'undefined') {
  document.body.innerHTML = `
    <div style="max-width:640px;margin:60px auto;padding:24px 28px;font-family:monospace;
                color:#e7e5df;background:#1c1f28;border:1px solid #c1554a;border-radius:8px;">
      <h2 style="color:#c1554a;margin-top:0;">data.js didn't load</h2>
      <p>This page needs <code>data.js</code> in the same folder as <code>index.html</code> —
      it's where Actions, Items, Bestiary, and Statuses live. Without it, nothing on this
      page will work (uploads, buttons — none of it), which is why you're seeing this
      instead of the tool.</p>
      <p>Check that <code>data.js</code> was actually uploaded alongside the other files,
      then refresh.</p>
    </div>`;
  throw new Error('data.js not loaded — halting app.js.');
}

// ---------- State ----------
// Base headers for a brand-new sheet (before any upload). The Status columns
// are appended dynamically by ensureStatusColumns() instead of being listed
// here directly, so this stays in sync with whatever Statuses.csv defines.
const DEFAULT_HEADERS = ['Name','Current location','Previous location','Current HP','Max HP',
  'Attack Bonus','Defence Bonus','Speed Bonus','Equipped weapon','Equipped armour','Equipped trinket',
  'Inventory slot 1','Inventory slot 2','Inventory slot 3','Inventory slot 4','Inventory slot 5','Inventory slot 6',
  'Likes','Bookmark','Cycle','Entity Type','Base Name'];

// Entity Type: 'Player' (default for anything with no value, i.e. every sheet from
// before this existed) or 'Enemy'/'NPC'. Base Name is the plain bestiary species
// name ("Wolf") kept alongside the unique display Name ("Wolf (2)") specifically so
// a spawned instance survives an export → re-import round trip as the same monster
// with its own ability list, instead of silently becoming an ordinary player row.
const ENEMY_ENTITY_TYPES = ['enemy', 'npc'];

const UNDEAD_BESTIARY_NAMES = ['zombie', 'vampire', 'lich'];
// Maps an action's raw Effect suffix (Status<X>) to the actual status name used everywhere else.
const EFFECT_STATUS_MAP = { Burn: 'Burned' };

const state = {
  headers: [],        // original column order from uploaded character sheet, for export
  characters: [],      // array of row objects (mutable)
  actions: DEFAULT_ACTIONS,
  items: DEFAULT_ITEMS,
  bestiary: DEFAULT_BESTIARY,
  statuses: DEFAULT_STATUSES,
  attackerIdx: null,
  targetIdx: null,
  selectedActionId: null,
  activeType: 'All',
  rosterFilter: '',
  bestiaryFilter: '',
  turn: 0,
  log: [],             // {id, html, cls}
  logIdCounter: 0,
  mobCounter: 0,
};

// ---------- CSV parsing (handles quoted fields, commas, CRLF) ----------
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  // normalize line endings
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else { inQuotes = false; }
      } else {
        field += c;
      }
    } else {
      if (c === '"') { inQuotes = true; }
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (c === '\r') { /* skip, \n follows */ }
      else { field += c; }
    }
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  // drop trailing empty rows
  while (rows.length && rows[rows.length - 1].every(f => f === '')) rows.pop();
  return rows;
}

function rowsToObjects(rows) {
  const headers = rows[0];
  const objs = rows.slice(1).map(r => {
    const o = {};
    headers.forEach((h, i) => { o[h] = r[i] !== undefined ? r[i] : ''; });
    return o;
  });
  return { headers, objs };
}

function toCSV(headers, objs) {
  const esc = (v) => {
    v = (v === undefined || v === null) ? '' : String(v);
    if (/[",\n]/.test(v)) return '"' + v.replace(/"/g, '""') + '"';
    return v;
  };
  const lines = [headers.map(esc).join(',')];
  objs.forEach(o => lines.push(headers.map(h => esc(o[h])).join(',')));
  return lines.join('\r\n');
}

// ---------- Number helpers ----------
function num(v, fallback = 0) {
  const n = parseInt(v, 10);
  return isNaN(n) ? fallback : n;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

// ---------- Items: lookup + effect parsing ----------
// Every mechanical item effect we automate is read straight out of the item's
// free-text "Effect" column with a handful of fixed patterns. Anything an item
// does that doesn't match one of these patterns (regen-per-cycle trinkets, proc
// chances, stat-bonus items) is intentionally left alone — this tool has no
// concept of a "cycle" tick, and stat bonuses are assumed to already be baked
// into the Attack/Defence/Speed Bonus fields on the character sheet.
// Names compare without caring about case, runs of spaces, non-breaking or zero-width characters, or curly against straight quotes
function normaliseItemName(name) {
  return String(name == null ? '' : name).replace(/[\u200b\u200c\u200d\ufeff]/g, '').replace(/[\u00a0\s]+/g, ' ').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').trim().toLowerCase();
}
function findItem(name) {
  if (!name) return null;
  const n = normaliseItemName(name);
  if (!n || n === 'none' || n === '-') return null;
  return state.items.find(it => normaliseItemName(it.name) === n) || null;
}

function parseItemEffects(effectText) {
  const out = { immunities: new Set(), immuneAll: false, forcedStatus: null, retaliateStatus: null, retaliateDamage: 0, undeadBonus: 0 };
  const text = effectText || '';
  if (/grants immunity to all status effects/i.test(text)) out.immuneAll = true;
  // "Grants immunity to the Frozen status." or "...to the Vampire and Zombie statuses."
  const immMatch = text.match(/grants immunity to the ([\w ,]+?) status/i);
  if (immMatch) immMatch[1].split(/\s*,\s*|\s+and\s+/i).map(n => n.trim()).filter(Boolean).forEach(n => out.immunities.add(n));
  const forceMatch = text.match(/forces (\w+) on the wearer/i);
  if (forceMatch) out.forcedStatus = forceMatch[1];
  const retStatusMatch = text.match(/attackers receive (\w+)/i);
  if (retStatusMatch) out.retaliateStatus = retStatusMatch[1];
  const retDmgMatch = text.match(/attackers take (\d+) damage/i);
  if (retDmgMatch) out.retaliateDamage = num(retDmgMatch[1], 0);
  const undeadMatch = text.match(/adds (\d+) damage to attacks against the undead/i);   // Ferryman's Lantern: flat damage, not a multiplier
  if (undeadMatch) out.undeadBonus = num(undeadMatch[1], 0);
  return out;
}

// Stat-bonus deltas an item confers while equipped. Prefers dedicated numeric
// columns (Attack Bonus Delta / Defence Bonus Delta / Speed Bonus Delta / HP Delta)
// if an uploaded Items CSV provides them; otherwise parses the two phrasings
// actually used in the default sheet: armour-style ("+2 Defence Bonus", can be
// negative and/or comma-separated) and trinket-style ("Increases Attack Bonus
// by 1", "Increases all stat bonuses and HP by 1").
function parseStatDeltasFromText(text) {
  const out = { attack: 0, defence: 0, speed: 0, hp: 0 };
  const t = text || '';
  const armourStyle = /([+-]\d+)\s*(Attack|Defence|Speed)\s*Bonus/gi;
  let m;
  while ((m = armourStyle.exec(t))) {
    out[m[2].toLowerCase()] += parseInt(m[1], 10);
  }
  const incDec = /(Increases|Decreases)\s+(Attack Bonus|Defence Bonus|Speed Bonus|HP)\s+by\s+(\d+)/gi;
  while ((m = incDec.exec(t))) {
    const sign = /increases/i.test(m[1]) ? 1 : -1;
    const val = sign * parseInt(m[3], 10);
    const raw = m[2].toLowerCase();
    const key = raw.startsWith('attack') ? 'attack' : raw.startsWith('defence') ? 'defence' : raw.startsWith('speed') ? 'speed' : 'hp';
    out[key] += val;
  }
  const allStat = /increases all stat bonuses and hp by (\d+)/i.exec(t);
  if (allStat) {
    const val = parseInt(allStat[1], 10);
    out.attack += val; out.defence += val; out.speed += val; out.hp += val;
  }
  return out;
}

function getItemStatDeltas(item) {
  if (!item) return { attack: 0, defence: 0, speed: 0, hp: 0 };
  const explicitKeys = ['attackBonusDelta', 'defenceBonusDelta', 'speedBonusDelta', 'hpDelta'];
  const hasExplicit = explicitKeys.some(k => item[k] !== undefined && item[k] !== '' && item[k] !== null);
  if (hasExplicit) {
    return {
      attack: num(item.attackBonusDelta, 0),
      defence: num(item.defenceBonusDelta, 0),
      speed: num(item.speedBonusDelta, 0),
      hp: num(item.hpDelta, 0),
    };
  }
  return parseStatDeltasFromText(item.effect);
}

// Sums stat deltas across a character's equipped weapon/armour/trinket (not
// unequipped inventory — only gear actually worn/wielded confers bonuses).
// This is what the gear SHOULD contribute right now. syncAppliedModifiers()
// (below) is what actually writes it into the character's bonus columns.
function getEquipmentStatBonus(character) {
  const total = { attack: 0, defence: 0, speed: 0, hp: 0 };
  if (!character) return total;
  [character['Equipped weapon'], character['Equipped armour'], character['Equipped trinket']].forEach(name => {
    const item = findItem(name);
    if (!item) return;
    const d = getItemStatDeltas(item);
    total.attack += d.attack; total.defence += d.defence; total.speed += d.speed; total.hp += d.hp;
  });
  return total;
}

const STAT_FIELD_TO_KEY = { 'Attack Bonus': 'attack', 'Defence Bonus': 'defence', 'Speed Bonus': 'speed' };

// Status-driven stat modifiers (as opposed to gear-driven ones, above). Only
// Blind's Attack Bonus penalty (-2) and Frozen's Speed Bonus penalty (-1), per the Statuses
// sheet. Like gear, they are written into the bonus columns so the cycle pictures show them.
function getStatusStatBonus(character) {
  const out = { attack: 0, defence: 0, speed: 0 };
  if (hasStatus(character, 'Blind')) out.attack -= 2;
  if (hasStatus(character, 'Frozen')) out.speed -= 1;
  return out;
}

// ---------- Applied modifiers: gear and Blind are written INTO the bonus columns ----------
// The Attack / Defence / Speed Bonus and Max HP columns hold each character's REAL, current
// numbers — worn gear and Blind included — so anything that reads the sheet (the cycle
// images, the sheet itself) sees the truth. Four "Applied …" ledger columns record how much
// of each number is currently gear/status, so it can be taken back out exactly when the gear
// comes off, and so a sheet edited by hand (or an Items sheet that has been rebalanced) can be
// reconciled the next time it's loaded:
//     real number  =  what the character has on their own  +  applied modifiers
// Permanent changes (Howl, Bright Fruit, typing a number into the sheet) just change the real
// number and leave the ledger alone, which is why they survive equipping and unequipping.
const APPLIED_COLUMNS = {
  attack:  { stat: 'Attack Bonus',  applied: 'Applied Attack Bonus' },
  defence: { stat: 'Defence Bonus', applied: 'Applied Defence Bonus' },
  speed:   { stat: 'Speed Bonus',   applied: 'Applied Speed Bonus' },
  hp:      { stat: 'Max HP',        applied: 'Applied Max HP' },
};

// Adds any missing ledger column to the loaded sheet (blank = nothing applied yet), same
// pattern as ensureStatusColumns, so the next export carries them.
function ensureAppliedColumns() {
  Object.values(APPLIED_COLUMNS).forEach(({ applied }) => {
    if (!state.headers.includes(applied)) state.headers.push(applied);
  });
  state.characters.forEach(c => {
    Object.values(APPLIED_COLUMNS).forEach(({ applied }) => {
      if (c[applied] === undefined || String(c[applied]).trim() === '') c[applied] = '0';
    });
  });
}

// What worn gear and active statuses should be contributing right now.
function getModifiersThatShouldBeApplied(character) {
  const gear = getEquipmentStatBonus(character);
  const status = getStatusStatBonus(character);
  return {
    attack: gear.attack + status.attack,
    defence: gear.defence + status.defence,
    speed: gear.speed + status.speed,
    hp: gear.hp,
  };
}

// What the ledger says is already included in the stored numbers.
function getAppliedModifiers(character) {
  const out = {};
  Object.keys(APPLIED_COLUMNS).forEach(key => { out[key] = num(character[APPLIED_COLUMNS[key].applied], 0); });
  return out;
}

// The one place gear and status bonuses are written into the sheet. Compares what SHOULD be
// applied with what the ledger says IS applied and applies only the difference, so it is safe to
// call as often as you like: calling it twice changes nothing the second time. Returns the
// difference it applied, or null if there was none.
//   opts.live — true when a person has just equipped something in the tool: gained Max HP also
//   raises Current HP by the same amount (never reviving anyone at 0). Loading or reconciling a
//   sheet passes false, so converting a sheet never heals anybody.
// Losing Max HP always caps Current HP at the new maximum.
function syncAppliedModifiers(character, opts = {}) {
  if (!character) return null;
  const should = getModifiersThatShouldBeApplied(character);
  const applied = getAppliedModifiers(character);
  const delta = {};
  let changed = false;
  Object.keys(APPLIED_COLUMNS).forEach(key => {
    delta[key] = should[key] - applied[key];
    if (delta[key] !== 0) changed = true;
  });
  if (!changed) return null;

  Object.keys(APPLIED_COLUMNS).forEach(key => {
    if (delta[key] === 0) return;
    const { stat, applied: col } = APPLIED_COLUMNS[key];
    character[stat] = String(num(character[stat], 0) + delta[key]);
    character[col] = String(should[key]);
  });

  if (delta.hp !== 0) {
    const before = num(character['Current HP'], 0);
    let after = before;
    if (opts.live && delta.hp > 0 && before > 0) after = before + delta.hp;
    if (delta.hp < 0 && after > num(character['Max HP'], 0)) after = num(character['Max HP'], 0);
    if (after !== before) character['Current HP'] = String(after);
  }
  return delta;
}

// Call after anything changes what a character has equipped (the sheet editor, an item that
// breaks, a weapon that transforms). Armour can also force a status, which can itself move a
// bonus (Sealed Armour forces Blind) — setStatus syncs that part.
function onEquipmentChanged(character, slotKey, previousName) {
  syncAppliedModifiers(character, { live: true });
  if (slotKey === 'Equipped armour') syncForcedStatus(character, previousName);
}

// Tooltip for a stat box when part of the number comes from gear/Blind.
function appliedTitleAttr(character, key) {
  const n = getAppliedModifiers(character)[key];
  if (!n) return '';
  return ` title="Includes ${n > 0 ? '+' : '−'}${Math.abs(n)} from ${key === 'hp' ? 'gear' : 'gear / Blind'}"`;
}

// The number combat and the displays use. Normally this is simply the stored column, because the
// modifiers are already in it. If anything is somehow not applied yet (every path that changes
// equipment or status syncs straight away, so it shouldn't happen) the difference is added here,
// so a roll is never wrong and never counted twice.
function effectiveStat(character, fieldName) {
  if (!character) return 0;
  const key = STAT_FIELD_TO_KEY[fieldName];
  const pending = key ? getModifiersThatShouldBeApplied(character)[key] - getAppliedModifiers(character)[key] : 0;
  return num(character[fieldName], 0) + pending;
}

function effectiveMaxHP(character) {
  if (!character) return 0;
  return num(character['Max HP'], 0) + (getModifiersThatShouldBeApplied(character).hp - getAppliedModifiers(character).hp);
}

// A snapshot of every character's stored numbers, used to tell the GM what a load or an Items
// upload changed, so converting a sheet is never silent.
function snapshotBonuses() {
  return state.characters.map(c => ({
    c, Attack: num(c['Attack Bonus'], 0), Defence: num(c['Defence Bonus'], 0), Speed: num(c['Speed Bonus'], 0), 'Max HP': num(c['Max HP'], 0),
  }));
}
function reportBonusChanges(before, headline) {
  const lines = [];
  before.forEach(s => {
    const parts = [];
    [['Attack', 'Attack Bonus'], ['Defence', 'Defence Bonus'], ['Speed', 'Speed Bonus'], ['Max HP', 'Max HP']].forEach(([label, field]) => {
      const d = num(s.c[field], 0) - s[label];
      if (d) parts.push(`${label} ${d > 0 ? '+' : '−'}${Math.abs(d)}`);
    });
    if (parts.length) lines.push(`${s.c['Name']}: ${parts.join(', ')}`);
  });
  if (!lines.length) return;
  addLogEntry({ cls: 'info', customTitle: headline, rollLine: '', resultLine: `${lines.length} character${lines.length === 1 ? '' : 's'} updated`, note: lines.join(' · ') });
}

// Builds the report shown by Inspect: status, attributes (effective totals —
// the same numbers combat math actually uses, gear/status modifiers and all,
// not just whatever's typed into the base fields), and equipped gear. Doesn't
// touch inventory contents — Inspect reveals what's worn/wielded, not carried.
function buildInspectLines(target) {
  if (!target) return [];
  const atk = effectiveStat(target, 'Attack Bonus');
  const def = effectiveStat(target, 'Defence Bonus');
  const spd = effectiveStat(target, 'Speed Bonus');
  const active = getActiveStatuses(target);
  return [
    `Status: ${active.length ? active.join(', ') : 'OK'}`,
    `HP: ${target['Current HP'] ?? '?'} / ${effectiveMaxHP(target)}`,
    `Attack ${atk} · Defence ${def} · Speed ${spd}`,
    `Weapon: ${target['Equipped weapon'] || 'None'} · Armour: ${target['Equipped armour'] || 'None'} · Trinket: ${target['Equipped trinket'] || 'None'}`,
  ];
}

// Combines the effects of a character's equipped armour + trinket (weapon isn't
// consulted here — weapon damage/transform already comes straight from the
// selected action's own columns).
function getEquippedEffects(character) {
  const combined = { immunities: new Set(), immuneAll: false, forcedStatus: null, retaliateStatus: null, retaliateDamage: 0, undeadBonus: 0 };
  if (!character) return combined;
  [character['Equipped armour'], character['Equipped trinket']].forEach(name => {
    const item = findItem(name);
    if (!item) return;
    const eff = parseItemEffects(item.effect);
    if (eff.immuneAll) combined.immuneAll = true;
    eff.immunities.forEach(s => combined.immunities.add(s));
    if (eff.forcedStatus) combined.forcedStatus = eff.forcedStatus;
    if (eff.retaliateStatus) combined.retaliateStatus = eff.retaliateStatus;
    if (eff.retaliateDamage) combined.retaliateDamage += eff.retaliateDamage;
    combined.undeadBonus += eff.undeadBonus;
  });
  return combined;
}

function isImmuneTo(character, statusName) {
  const eff = getEquippedEffects(character);
  return eff.immuneAll || eff.immunities.has(statusName);
}

// ---------- Multi-status support ----------
// Every status name Statuses.csv defines, excluding OK (which isn't a real
// flag — it's just "nothing else is true"). Driven by state.statuses so any
// future status added to that sheet gets a column + checkbox automatically,
// no code change needed here.
function getTrackedStatusNames() {
  return state.statuses.filter(s => (s.name || '').trim().toLowerCase() !== 'ok').map(s => s.name.trim());
}

function statusColumnKey(statusName) {
  return 'Status ' + statusName;
}

function hasStatus(character, statusName) {
  if (!character) return false;
  return (character[statusColumnKey(statusName)] || '').trim().toUpperCase() === 'TRUE';
}

function setStatus(character, statusName, value) {
  if (!character) return;
  character[statusColumnKey(statusName)] = value ? 'TRUE' : 'FALSE';
  syncAppliedModifiers(character); // Blind changes the Attack Bonus, so the number moves with the flag
}

function getActiveStatuses(character) {
  if (!character) return [];
  return getTrackedStatusNames().filter(name => hasStatus(character, name));
}

// Makes sure every tracked status has a column on whatever sheet is loaded,
// appending + backfilling FALSE for anyone missing it — same pattern as
// ensureEntityColumns. This means an uploaded sheet that's missing a column
// entirely (say, an early version without "Status Poison") doesn't silently
// lose that status forever — it just starts everyone at FALSE for it, and
// the column is included from the next export onward.
function ensureStatusColumns() {
  let added = false;
  getTrackedStatusNames().forEach(name => {
    const col = statusColumnKey(name);
    if (!state.headers.includes(col)) { state.headers.push(col); added = true; }
  });
  if (added) {
    state.characters.forEach(c => {
      getTrackedStatusNames().forEach(name => {
        const col = statusColumnKey(name);
        if (c[col] === undefined || c[col] === '') c[col] = 'FALSE';
      });
    });
  }
}

// Statuses that armour has permanently forced onto the wearer resist being
// cleared by Cure specifically (per SRP2 rules) — everything else can still
// be overwritten normally by a fresh status roll.
const CURE_RESISTANT_FORCED_STATUSES = ['blind', 'zombie'];

function getForcedStatus(character) {
  return getEquippedEffects(character).forcedStatus || null;
}

// Applies (or re-applies) any status an equipped item forces on its wearer —
// additive: this only ever turns a specific flag ON, never touches any other
// status the character has, since multiple statuses can now coexist. Also
// clears whichever status the PREVIOUS armour was forcing, if the new armour
// isn't forcing that same one, so swapping out Cursed Armour doesn't leave
// someone permanently Zombie after they take it off.
function syncForcedStatus(character, previousArmourName) {
  if (!character) return;
  if (previousArmourName !== undefined) {
    const prevItem = findItem(previousArmourName);
    const prevForced = prevItem ? parseItemEffects(prevItem.effect).forcedStatus : null;
    const newForced = getForcedStatus(character);
    if (prevForced && (!newForced || prevForced.toLowerCase() !== newForced.toLowerCase())) {
      setStatus(character, prevForced, false);
    }
  }
  const forced = getForcedStatus(character);
  if (forced) setStatus(character, forced, true);
}

// Most status-clearing actions come from an item that says "Cures all
// statuses" (Gleaming Elixir, the Cure trinket ability) — but several are
// item-specific ("Cures user of Burned status") and should only clear that
// one flag, leaving any other active status alone. Read straight off the
// source item's own Effect text, since that's more specific than the
// action's generic StatusOK marker.
function resolveCureTargets(action) {
  const item = findSourceItemForAction(action.name);
  if (item) {
    // "Cures the Burned status.", "Cures Poison status.", "Cures the Parasite and Zombie statuses." (or "Cures all statuses." which names none)
    const some = /cures (?:user of |the )?([\w ,]+?) status/i.exec(item.effect || '');
    if (some && !/^all$/i.test(some[1].trim())) {
      const named = some[1].split(/\s*,\s*|\s+and\s+/i).map(n => n.trim()).filter(Boolean);
      const tracked = getTrackedStatusNames();
      const found = named.map(n => tracked.find(t => t.toLowerCase() === n.toLowerCase())).filter(Boolean);
      if (found.length) return found;
    }
  }
  return getTrackedStatusNames();
}

// Single place that decides "is/was defeated" wherever HP changes — covers the
// main attack roll, retaliation damage, Charged's self-damage, and the manual
// Poison tick alike. There's no stored "KO" flag in the multi-status model —
// defeat is purely "Current HP crossed zero" — so callers pass the HP value
// from just before the change, and this only fires a note on an actual
// crossing, not every time HP is checked.
function checkDefeatOrRevive(character, prevHP) {
  if (!character) return '';
  const hp = num(character['Current HP']);
  if (prevHP > 0 && hp <= 0) return `${character['Name']} is defeated!`;
  if (prevHP <= 0 && hp > 0) return `${character['Name']} is back on their feet.`;
  return '';
}

function isUndead(character) {
  if (!character) return false;
  if (character.__undead) return true;
  return hasStatus(character, 'Zombie') || hasStatus(character, 'Vampire');
}

// ---------- Bestiary ----------
function findBestiaryEntry(id) {
  return state.bestiary.find(b => b.id === id) || null;
}

// Makes sure the two entity-tracking columns exist on whatever sheet is
// currently loaded, appending them if an older-format CSV didn't have them —
// and backfilling every already-loaded character with a sensible default the
// moment the columns are added, so nobody ends up with a blank Entity Type.
function ensureEntityColumns() {
  let added = false;
  ['Entity Type', 'Base Name'].forEach(col => {
    if (!state.headers.includes(col)) { state.headers.push(col); added = true; }
  });
  if (added) {
    state.characters.forEach(c => {
      if (!(c['Entity Type'] || '').trim()) c['Entity Type'] = c.__mob ? 'Enemy' : 'Player';
      if (c['Base Name'] === undefined) c['Base Name'] = '';
    });
  }
}

// Rebuilds a character's mob metadata (ability restriction, undead flag, bestiary
// link) from Entity Type + Base Name alone — this is what makes a previously
// exported sheet correctly recognise its spawned enemies as enemies again on
// re-upload, instead of treating them as ordinary players with no ability list.
function reconstructMobMetadata(character) {
  const entityType = (character['Entity Type'] || '').trim().toLowerCase();
  if (!ENEMY_ENTITY_TYPES.includes(entityType)) return;
  const baseName = (character['Base Name'] || '').trim();
  if (!baseName) return;
  const entry = state.bestiary.find(b => b.name.trim().toLowerCase() === baseName.toLowerCase());
  if (!entry) return; // Base Name doesn't match any known bestiary entry — leave it tagged Enemy, but nothing to restrict against
  character.__mob = true;
  character.__bestiaryId = entry.id;
  character.__abilities = [entry.ability1, entry.ability2].filter(ab => ab && ab.trim() && ab.trim() !== '-');
  character.__undead = UNDEAD_BESTIARY_NAMES.includes(entry.name.trim().toLowerCase());
}

function spawnMob(entry) {
  state.mobCounter += 1;
  const displayName = state.characters.some(c => c['Name'] === entry.name)
    ? `${entry.name} (${state.mobCounter})`
    : entry.name;
  if (!state.headers.length) state.headers = DEFAULT_HEADERS.slice();
  ensureEntityColumns();
  ensureStatusColumns();
  ensureAppliedColumns();
  const c = {};
  state.headers.forEach(h => { c[h] = ''; });
  getTrackedStatusNames().forEach(name => { c[statusColumnKey(name)] = 'FALSE'; });
  const hp = String(num(entry.hp, 1));
  Object.assign(c, {
    'Name': displayName,
    'Current location': '',
    'Current HP': hp,
    'Max HP': hp,
    'Attack Bonus': String(num(entry.attackBonus, 0)),
    'Defence Bonus': String(num(entry.defenceBonus, 0)),
    'Speed Bonus': String(num(entry.speedBonus, 0)),
    'Equipped weapon': 'None',
    'Equipped armour': 'None',
    'Equipped trinket': 'None',
    'Entity Type': 'Enemy',
    'Base Name': entry.name,
    'Applied Attack Bonus': '0', 'Applied Defence Bonus': '0', 'Applied Speed Bonus': '0', 'Applied Max HP': '0',
  });
  c.__mob = true;
  c.__bestiaryId = entry.id;
  c.__abilities = [entry.ability1, entry.ability2].filter(a => a && a.trim() && a.trim() !== '-');
  c.__undead = UNDEAD_BESTIARY_NAMES.includes((entry.name || '').trim().toLowerCase());
  state.characters.push(c);
  document.getElementById('export-btn').disabled = false;
  renderRoster();
}

function renderBestiaryList() {
  const list = document.getElementById('bestiary-list');
  const filter = state.bestiaryFilter.toLowerCase();
  const filtered = state.bestiary.filter(b => !filter || b.name.toLowerCase().includes(filter));
  list.innerHTML = '';
  if (!filtered.length) {
    list.innerHTML = '<div class="empty-state">No matches.</div>';
    return;
  }
  filtered.forEach(b => {
    const row = document.createElement('div');
    row.className = 'bestiary-row';
    const abilities = [b.ability1, b.ability2].filter(a => a && a.trim() && a.trim() !== '-').join(', ') || 'None';
    row.innerHTML = `
      <div>
        <div class="bname">${escapeHtml(b.name)}</div>
        <div class="bmeta">HP ${escapeHtml(b.hp)} · ATK ${escapeHtml(b.attackBonus)} · DEF ${escapeHtml(b.defenceBonus)} · SPD ${escapeHtml(b.speedBonus)}</div>
        <div class="babilities">${escapeHtml(abilities)}</div>
      </div>
      <button class="spawn-btn" type="button" title="Add to roster">+</button>
    `;
    row.querySelector('.spawn-btn').addEventListener('click', () => spawnMob(b));
    list.appendChild(row);
  });
}

document.getElementById('toggle-bestiary-btn').addEventListener('click', () => {
  const picker = document.getElementById('bestiary-picker');
  picker.classList.toggle('open');
  if (picker.classList.contains('open')) renderBestiaryList();
});

// Picks one of the current mob attacker's abilities at random (uniformly —
// the bestiary only ever has up to two, so this is a straight coinflip
// whenever there are two). This is purely informational: it doesn't select
// the action for you, just tells you which one to use.
document.getElementById('randomize-ability-btn').addEventListener('click', () => {
  const attacker = state.characters[state.attackerIdx];
  if (!attacker || !attacker.__mob || getMobAbilityNames(attacker).length < 2) return;
  const abilities = getMobAbilityNames(attacker);
  const pick = abilities[Math.floor(Math.random() * abilities.length)];
  document.getElementById('ability-randomizer-result').textContent = `-> ${pick}`;
});

document.getElementById('bestiary-search').addEventListener('input', (e) => {
  state.bestiaryFilter = e.target.value;
  renderBestiaryList();
});

// ---------- Item-gated actions ----------
const INVENTORY_SLOT_KEYS = ['Inventory slot 1', 'Inventory slot 2', 'Inventory slot 3', 'Inventory slot 4', 'Inventory slot 5', 'Inventory slot 6'];
const EQUIP_SLOT_KEYS = ['Equipped weapon', 'Equipped armour', 'Equipped trinket'];

// Recomputed whenever the items list (default or uploaded) changes: the set of
// every action name that SOME item grants, anywhere in the whole items table.
// Any action not in this set is either a universal narrative action (Talk,
// Rest, Shop...) or a bestiary-only attack (Bite, Howl...) — see isActionAvailableToPlayer.
function rebuildItemGrantedActionNames() {
  const s = new Set();
  state.items.forEach(it => {
    const act = (it.action || '').trim().toLowerCase();
    if (act && act !== '-') s.add(act);
  });
  state._itemGrantedActionNames = s;
}

// The action names a specific character currently has access to via whatever
// they've got equipped or carrying in their inventory.
function getGrantedActionNames(character) {
  const names = new Set();
  if (!character) return names;
  [...EQUIP_SLOT_KEYS, ...INVENTORY_SLOT_KEYS].forEach(slot => {
    const item = findItem(character[slot]);
    if (item && item.action && item.action.trim() && item.action.trim() !== '-') {
      names.add(item.action.trim().toLowerCase());
    }
  });
  return names;
}

// Innate (Miscellaneous, no item source) => everyone can do it.
// Item-linked => only if the character currently has that item equipped/carried.
// Neither (a Damage/Heal/StatusClear action with no item source) => bestiary-only, never shown to players.
// A handful of actions have a bespoke, named mechanic per their Notes column
// that goes beyond generic item-gating (Mark Location / Return work as a pair
// via the character sheet's own Bookmark field). These are the only two
// action names with special-cased availability rules.
// The sample sheet uses "-1" as the sentinel for "no bookmark set" rather than
// an empty string, so both the gating check and the Return mechanic need to
// treat that value as unset too, not just blank.
function hasBookmark(character) {
  const val = (character && character['Bookmark'] || '').trim();
  return !!val && val !== '-1';
}

// Zombie status overrides everything else: "can only move or attack. Replaces
// attacks with Zombie Bite." — so a Zombie has exactly one action here, Zombie
// Bite; every other action is blocked outright regardless of equipment,
// including Return, Cure, Rest and their own weapon. Vampire, in turn, adds
// Vampire Bite to what a character can do. (Moving is not a helper action.)
// A couple of action names are always available regardless of their Type
// column, because the "no item link + not Miscellaneous = bestiary-only"
// heuristic below assumes only Miscellaneous actions are ever innate — which
// broke the moment Rest became a proper HealRange roll instead of a no-roll
// Miscellaneous action. Anything added here bypasses both the item-link and
// type checks (but still respects the Zombie restriction above it).
const ALWAYS_INNATE_ACTION_NAMES = ['rest'];

function isActionAvailableToPlayer(action, character) {
  const nameLower = action.name.trim().toLowerCase();
  // Zombie replaces every attack with Zombie Bite and allows nothing else; Vampire adds Vampire Bite to what the character can already do.
  // Neither bite is available to anyone else (they are the bestiary's, or the status's own).
  if (hasStatus(character, 'Zombie')) return nameLower === 'zombie bite';
  if (nameLower === 'vampire bite') return hasStatus(character, 'Vampire');
  if (nameLower === 'return') {
    return hasBookmark(character);
  }
  if (ALWAYS_INNATE_ACTION_NAMES.includes(nameLower)) {
    return true;
  }
  if (state._itemGrantedActionNames.has(nameLower)) {
    return getGrantedActionNames(character).has(nameLower);
  }
  return action.type === 'Miscellaneous';
}

function findSourceItemForAction(actionName) {
  const nameLower = (actionName || '').trim().toLowerCase();
  return state.items.find(it => (it.action || '').trim().toLowerCase() === nameLower) || null;
}

// An item worded "Confers the X status" (Spicy Curry, Writhing Symbiote) applies it for
// certain — unlike a weapon ability's chance to inflict, which stays a coinflip. Read off
// the source item's own text, same approach as "Cures user of X status". Immunity still wins.
function confersStatus(action, statusName) {
  const item = findSourceItemForAction(action.name);
  const m = item && /confers the (\w+) status/i.exec(item.effect || '');
  return !!(m && m[1].toLowerCase() === statusName.toLowerCase());
}

// Which Miscellaneous actions can't run without an attacker and/or a target selected.
// (Most Misc actions are narrative and need neither, so this is opt-in.)
function miscRequirements(a) {
  const n = a.name.trim().toLowerCase();
  const src = findSourceItemForAction(a.name);
  const srcText = (src && src.effect) || '';
  const appliesStatus = /^Status(?!OK$)/i.test(a.effect || '');
  return {
    needsTarget: ['inspect', 'pickpocket', 'sacrifice'].includes(n) || appliesStatus,
    // a Transform acts on the attacker's weapon or inventory, so there has to be one
    needsAttacker: ['sacrifice', 'revive'].includes(n) || appliesStatus || /raises maximum hp by/i.test(srcText) || !!a.transform || /^BuffAB/i.test(a.effect || ''),
  };
}

// Checked BEFORE the item is spent or a life is taken: an action that couldn't meaningfully
// go through must not use up its item or kill the sacrificer for nothing. Returns the reason
// as a string if it's a no-op, otherwise null.
function getMiscBlocker(nameLower, attacker, target) {
  if (nameLower === 'revive') {
    if (!attacker) return 'No attacker selected.';
    if (num(attacker['Current HP']) > 0) return `${attacker['Name']} isn't defeated, so there is nothing to revive and the item is kept.`;
  }
  if (nameLower === 'sacrifice') {
    if (!attacker || !target) return 'Needs both an attacker and a target.';
    if (num(attacker['Current HP']) <= 0) return `${attacker['Name']} has no life left to give.`;
    if (attacker === target) return `${attacker['Name']} can't sacrifice themselves for themselves, so nothing happens.`;
    const cause = hasStatus(target, 'Parasite') ? 'Parasite' : (hasStatus(target, 'Vampire') ? 'Vampire' : null);
    if (cause) return `${target['Name']}'s ${cause} status would negate the restoration, so no sacrifice is made.`;
    const hp = num(target['Current HP']);
    if (hp > 0 && hp >= effectiveMaxHP(target)) return `${target['Name']} is already at full health, so no sacrifice is made.`;
  }
  return null;
}

// Consumables are used up (cleared from whichever inventory slot holds them);
// equip-slot items whose Effect/description says "Breaks after use" (e.g. the
// Strange Crucible) are unequipped after their action fires. Neither of these
// is a coinflip — it's a guaranteed consequence of taking the action at all.
function consumeOrBreakSourceItem(action, attacker) {
  if (!attacker) return null;
  const item = findSourceItemForAction(action.name);
  if (!item) return null;

  if (item.type === 'Consumable') {
    for (const slot of INVENTORY_SLOT_KEYS) {
      if ((attacker[slot] || '').trim().toLowerCase() === item.name.trim().toLowerCase()) {
        attacker[slot] = 'None';   // "None", never blank: the cycle picture script draws a blank slot as a missing file
        return `${attacker['Name']} uses up their ${item.name}.`;
      }
    }
    return `${attacker['Name']} used ${action.name}, but no ${item.name} was found in their inventory to remove. Check their sheet.`;
  }

  if (/breaks after use/i.test(item.effect || '')) {
    for (const slot of EQUIP_SLOT_KEYS) {
      if ((attacker[slot] || '').trim().toLowerCase() === item.name.trim().toLowerCase()) {
        attacker[slot] = 'None';
        onEquipmentChanged(attacker, slot, item.name);
        return `${item.name} breaks after use and is removed from ${attacker['Name']}.`;
      }
    }
  }
  return null;
}

// ---------- File uploads ----------
document.getElementById('sheet-upload').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const rows = parseCSV(reader.result);
      const { headers, objs } = rowsToObjects(rows);
      state.headers = headers;
      state.characters = objs;
      ensureEntityColumns(); // adds Entity Type/Base Name + defaults everyone to Player if this is an older-format sheet
      ensureStatusColumns(); // adds any missing "Status X" column (e.g. an older sheet, or one missing just one status), backfilled FALSE
      state.characters.forEach(c => {
        if (!(c['Entity Type'] || '').trim()) c['Entity Type'] = 'Player';
        reconstructMobMetadata(c); // restores ability-gating for enemies from a previously exported sheet
      });
      ensureAppliedColumns(); // the four "Applied …" ledger columns; blank = nothing applied yet, so an older sheet is converted below
      const bonusesBefore = snapshotBonuses();
      state.characters.forEach(c => syncForcedStatus(c)); // e.g. anyone already listed wearing Cursed/Sealed/Molten Armour
      // Write whatever worn gear and Blind should contribute into the bonus columns (once: the ledger remembers it).
      // Loading never raises Current HP, so converting a sheet heals nobody.
      state.characters.forEach(c => syncAppliedModifiers(c));
      reportBonusChanges(bonusesBefore, 'Sheet loaded: gear and status bonuses applied');
      state.attackerIdx = null;
      state.targetIdx = null;
      state.detailIdx = null;
      document.getElementById('export-btn').disabled = false;
      renderRoster();
      renderDetail();
    } catch (err) {
      alert('Could not read that CSV: ' + err.message);
    }
  };
  reader.readAsText(file);
});

document.getElementById('actions-upload').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const rows = parseCSV(reader.result);
      const { objs } = rowsToObjects(rows);
      state.actions = objs.map(o => ({
        id: num(o.ID, 0),
        name: o.Name || '',
        description: o.Description || '',
        type: o.Type || 'Miscellaneous',
        rollMin: o['Roll Min'] || '',
        rollMax: o['Roll Max'] || '',
        rollNumber: o['Roll number'] || '',
        transform: o.Transform || '',
        effect: o.Effect || '',
        trigger: o.Trigger || '',
        notes: o.Notes || '',
      }));
      state.selectedActionId = null;
      renderTypeTabs();
      renderActionList();
      renderActionDetail();
    } catch (err) {
      alert('Could not read that actions CSV: ' + err.message);
    }
  };
  reader.readAsText(file);
});

document.getElementById('items-upload').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const rows = parseCSV(reader.result);
      const { objs } = rowsToObjects(rows);
      state.items = objs.filter(o => o.Name).map(o => ({
        id: num(o.ID, 0),
        name: o.Name || '',
        type: o.Type || '',
        effect: o.Effect || '',
        description: o.Description || '',
        action: o.Action || '',
        transform: o.Transform || '',
        value: o.Value || '',
        stackSize: o['Stack size'] || '',
        notes: o.Notes || '',
        // Optional forward-compatible columns — used instead of parsing Effect text when present.
        attackBonusDelta: o['Attack Bonus Delta'],
        defenceBonusDelta: o['Defence Bonus Delta'],
        speedBonusDelta: o['Speed Bonus Delta'],
        hpDelta: o['HP Delta'],
      }));
      rebuildItemGrantedActionNames();
      // Item effects (immunities, forced statuses, stat bonuses, action access) may now read differently — refresh everything.
      const bonusesBeforeItems = snapshotBonuses();
      state.characters.forEach(c => syncForcedStatus(c));
      state.characters.forEach(c => syncAppliedModifiers(c)); // a rebalanced item changes the bonus of everyone wearing it
      reportBonusChanges(bonusesBeforeItems, 'Items sheet loaded: bonuses updated');
      renderRoster();
      renderDetail();
      renderActionList();
      renderActionDetail();
    } catch (err) {
      alert('Could not read that items CSV: ' + err.message);
    }
  };
  reader.readAsText(file);
});

document.getElementById('bestiary-upload').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const rows = parseCSV(reader.result);
      const { objs } = rowsToObjects(rows);
      state.bestiary = objs.filter(o => o.Name).map(o => ({
        id: num(o.ID, 0),
        name: o.Name || '',
        description: o.Description || '',
        notes: o.Notes || '',
        region1: o['Region 1'] || '',
        region2: o['Region 2'] || '',
        hp: o.HP || '',
        attackBonus: o['Attack Bonus'] || '',
        defenceBonus: o['Defence Bonus'] || '',
        speedBonus: o['Speed Bonus'] || '',
        ability1: o['Ability 1'] || '',
        ability2: o['Ability 2'] || '',
        drop1: o['Drop 1'] || '',
        drop2: o['Drop 2'] || '',
        value: o.Value || '',
        namePlural: o['NamePlural'] || '',
        descriptionPlural: o['DescriptionPlural'] || '',
      }));
      state.characters.forEach(reconstructMobMetadata); // refresh ability lists for already-loaded enemies against the new bestiary
      renderBestiaryList();
      renderRoster();
      renderActionList();
      renderActionDetail();
    } catch (err) {
      alert('Could not read that bestiary CSV: ' + err.message);
    }
  };
  reader.readAsText(file);
});

document.getElementById('statuses-upload').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const rows = parseCSV(reader.result);
      const { objs } = rowsToObjects(rows);
      state.statuses = objs.filter(o => o.Name).map(o => ({
        id: num(o.ID, 0),
        name: o.Name || '',
        description: o.Description || '',
      }));
      renderDetail(); // Status field is a dropdown built from this list
    } catch (err) {
      alert('Could not read that statuses CSV: ' + err.message);
    }
  };
  reader.readAsText(file);
});

document.getElementById('export-btn').addEventListener('click', () => {
  ensureAppliedColumns();
  state.characters.forEach(c => syncAppliedModifiers(c)); // the sheet leaves the tool with every bonus up to date
  const csv = toCSV(state.headers, state.characters);
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'character-sheets-updated.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

document.getElementById('roster-search').addEventListener('input', (e) => {
  state.rosterFilter = e.target.value.toLowerCase();
  renderRoster();
});

document.getElementById('clear-log-btn').addEventListener('click', () => {
  state.log = [];
  renderLedger();
});

// ---------- Roster rendering ----------
// The Cycle field in the header: shows the cycle every character is on, and setting it sets it for EVERY character, so the exported sheet is one cycle.
function syncCycleInput() {
  const input = document.getElementById('cycle-input');
  if (!input || document.activeElement === input) return;
  const first = state.characters.find(c => String(c['Cycle'] == null ? '' : c['Cycle']).trim() !== '');
  input.value = first ? String(first['Cycle']).trim() : '';
  input.disabled = !state.characters.length;
}
function setCycleForAll(value) {
  if (!state.headers.includes('Cycle')) state.headers.push('Cycle');
  state.characters.forEach(c => { c['Cycle'] = String(value).trim(); });
}
document.getElementById('cycle-input').addEventListener('change', (ev) => { setCycleForAll(ev.target.value); renderRoster(); });

// Swaps who is attacking and who is the target. Only meaningful with both chosen; the actions on offer belong to the attacker, so the choice is cleared.
function swapAttackerTarget() {
  if (state.attackerIdx === null || state.attackerIdx === undefined || state.targetIdx === null || state.targetIdx === undefined) return false;
  [state.attackerIdx, state.targetIdx] = [state.targetIdx, state.attackerIdx];
  state.selectedActionId = null;
  state.detailIdx = null;
  return true;
}
function updateSwapButton() {
  const btn = document.getElementById('swap-btn');
  if (btn) btn.disabled = !(state.attackerIdx !== null && state.attackerIdx !== undefined && state.targetIdx !== null && state.targetIdx !== undefined);
}
document.getElementById('swap-btn').addEventListener('click', () => { if (swapAttackerTarget()) { renderRoster(); renderDetail(); renderActionList(); renderActionDetail(); } });

function renderRoster() {
  syncCycleInput();
  updateSwapButton();
  const list = document.getElementById('roster-list');
  document.getElementById('roster-count').textContent = state.characters.length ? state.characters.length + ' loaded' : '';
  if (!state.characters.length) {
    list.innerHTML = '<div class="empty-state"><span class="big">No sheet loaded</span>Upload a character sheet CSV to begin.</div>';
    return;
  }
  const filter = state.rosterFilter;
  list.innerHTML = '';
  state.characters.forEach((c, idx) => {
    const name = (c['Name'] || '(unnamed)');
    const loc = c['Current location'] || '';
    if (filter && !(name.toLowerCase().includes(filter) || loc.toLowerCase().includes(filter))) return;
    const row = document.createElement('div');
    row.className = 'roster-row' + (idx === state.attackerIdx || idx === state.targetIdx ? ' is-selected' : '');
    const activeStatuses = getActiveStatuses(c);
    const statusLabel = activeStatuses.length ? activeStatuses.join(', ') : 'OK';
    const statusClass = activeStatuses.length ? 'other' : 'ok';
    row.innerHTML = `
      <div class="rtags">
        <span class="rtag ${idx === state.attackerIdx ? 'on-atk' : ''}" data-role="atk" title="Set as attacker">ATK</span>
        <span class="rtag ${idx === state.targetIdx ? 'on-tgt' : ''}" data-role="tgt" title="Set as target">TGT</span>
      </div>
      <div>
        <div class="rname">${escapeHtml(name)}${c.__mob ? '<span class="mob-tag">MOB</span>' : ''}</div>
        <div class="rmeta">${escapeHtml(loc)} · <span class="status-pill ${statusClass}">${escapeHtml(statusLabel)}</span> · ${escapeHtml(c['Equipped weapon'] || 'None')}</div>
      </div>
      <div class="rhp">${escapeHtml(c['Current HP'] ?? '')}/${effectiveMaxHP(c)}</div>
      ${c.__mob ? '<button class="remove-mob-btn" type="button" title="Remove from roster">×</button>' : '<span></span>'}
    `;
    row.querySelector('[data-role="atk"]').addEventListener('click', (ev) => {
      ev.stopPropagation();
      state.attackerIdx = (state.attackerIdx === idx) ? null : idx;
      state.selectedActionId = null;
      state.detailIdx = null; // un-pin so the detail pane snaps back to reflect the new ATK/TGT automatically
      renderRoster(); renderDetail(); renderActionList(); renderActionDetail();
    });
    row.querySelector('[data-role="tgt"]').addEventListener('click', (ev) => {
      ev.stopPropagation();
      state.targetIdx = (state.targetIdx === idx) ? null : idx;
      state.detailIdx = null;
      renderRoster(); renderDetail(); renderActionDetail();
    });
    const removeBtn = row.querySelector('.remove-mob-btn');
    if (removeBtn) {
      removeBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        state.characters.splice(idx, 1);
        const shift = (i) => (i === null || i === undefined) ? i : (i === idx ? null : (i > idx ? i - 1 : i));
        state.attackerIdx = shift(state.attackerIdx);
        state.targetIdx = shift(state.targetIdx);
        state.detailIdx = shift(state.detailIdx);
        renderRoster(); renderDetail(); renderActionList(); renderActionDetail();
      });
    }
    row.addEventListener('click', () => {
      state.detailIdx = idx;
      renderDetail();
    });
    list.appendChild(row);
  });
}

// ---------- Character detail rendering ----------
// Dispatcher: decides whether to show one pinned character full-width, both
// ATK and TGT side by side, or the empty state — called everywhere the old
// single renderDetail() used to be, so no call site elsewhere needs to change.
function renderDetail() {
  const pinned = state.detailIdx;
  if (pinned !== null && pinned !== undefined && state.characters[pinned]) {
    renderSingleDetail(pinned);
    return;
  }
  const atk = state.attackerIdx, tgt = state.targetIdx;
  const hasAtk = atk !== null && atk !== undefined && state.characters[atk];
  const hasTgt = tgt !== null && tgt !== undefined && state.characters[tgt];
  if (hasAtk && hasTgt && atk !== tgt) {
    renderSplitDetail(atk, tgt);
  } else if (hasAtk) {
    renderSingleDetail(atk);
  } else if (hasTgt) {
    renderSingleDetail(tgt);
  } else {
    document.getElementById('detail-body').innerHTML = '<div class="empty-state"><span class="big">Nothing selected</span>Choose a character from the roster, or set an ATK/TGT, to view their sheet.</div>';
  }
}

// Compact side-by-side view for when both ATK and TGT are set — the everyday
// combat case, showing exactly what's needed to decide a roll (HP, stats,
// statuses, equipped gear) without the full single-character layout's width.
// Everything's still live-editable; Inventory is collapsed by default since
// it's rarely relevant mid-decision, and clicking either name "pins" that
// character to the full single-width sheet (via renderSingleDetail) for
// anything the compact view doesn't show.
function renderSplitDetail(atkIdx, tgtIdx) {
  const body = document.getElementById('detail-body');
  body.innerHTML = `<div class="split-grid">
    ${buildCompactCard(atkIdx, 'Attacker')}
    ${buildCompactCard(tgtIdx, 'Target')}
  </div>`;
  wireCompactCard(body, atkIdx);
  wireCompactCard(body, tgtIdx);
}

function buildCompactCard(idx, roleLabel) {
  const c = state.characters[idx];
  if (!c) return '';
  const maxHp = effectiveMaxHP(c);
  const hpPct = clamp((num(c['Current HP']) / Math.max(1, maxHp)) * 100, 0, 100);
  const bestiaryEntry = c.__mob ? state.bestiary.find(b => b.id === c.__bestiaryId) : null;

  // The box holds the character's real number (gear and Blind are already in it); hover for how much is gear.
  const compactStat = (key, label, gearKey) => `
      <div class="compact-stat-box"${appliedTitleAttr(c, gearKey)}>
        <span class="csk">${label}</span>
        <input type="number" data-key="${key}" value="${escapeAttr(num(c[key], 0))}">
      </div>`;

  // Same "preserve anything unrecognized" logic as the full view's itemSelect,
  // just in a single-column row instead of a 2-up grid — narrower is fine
  // since dropdowns don't need horizontal room to stay usable.
  const compactSelect = (key, label, types) => {
    const current = (c[key] ?? '').trim();
    const pool = types ? state.items.filter(it => types.includes(it.type)) : state.items;
    const sorted = [...pool].sort((x, y) => x.name.localeCompare(y.name));
    const isKnown = !current || current.toLowerCase() === 'none' || sorted.some(it => it.name.trim().toLowerCase() === current.toLowerCase());
    let options = `<option value="None" ${!current || current.toLowerCase() === 'none' ? 'selected' : ''}>None</option>`;
    if (!isKnown) options += `<option value="${escapeAttr(current)}" selected>${escapeHtml(current)} (unrecognized)</option>`;
    sorted.forEach(it => {
      const sel = it.name.trim().toLowerCase() === current.toLowerCase() ? 'selected' : '';
      options += `<option value="${escapeAttr(it.name)}" ${sel}>${escapeHtml(it.name)}</option>`;
    });
    return `
      <div class="compact-field-row">
        <span class="csk">${label}</span>
        <select data-key="${key}">${options}</select>
      </div>`;
  };

  const forced = (getForcedStatus(c) || '').toLowerCase();
  const statusList = getTrackedStatusNames().map(name => {
    const checked = hasStatus(c, name);
    const isForced = forced === name.toLowerCase();
    const statusDef = state.statuses.find(s => s.name.trim().toLowerCase() === name.toLowerCase());
    return `
      <label class="compact-status-row${checked ? ' active' : ''}" title="${escapeAttr(statusDef ? statusDef.description : '')}">
        <input type="checkbox" data-status="${escapeAttr(name)}" ${checked ? 'checked' : ''} ${isForced ? 'disabled' : ''}>
        <span>${escapeHtml(name)}</span>${isForced ? '<span class="forced-tag">forced</span>' : ''}
      </label>`;
  }).join('');

  const inventoryList = INVENTORY_SLOT_KEYS.map((key, i) => compactSelect(key, `Slot ${i + 1}`, null)).join('');

  return `
    <div class="compact-card" data-idx="${idx}">
      <div class="compact-card-head">
        <button class="compact-pin-btn" type="button" title="View full sheet">${escapeHtml(c['Name'] || '(unnamed)')}</button>
        <span class="compact-role-tag role-${roleLabel.toLowerCase()}">${roleLabel}</span>
      </div>
      <div class="compact-loc">${escapeHtml(c['Current location'] || '—')}${c['Previous location'] ? ' · from ' + escapeHtml(c['Previous location']) : ''}</div>

      <div class="compact-hp-cols">
        <div class="compact-stat-box">
          <span class="csk">Current</span>
          <input type="number" data-key="Current HP" value="${escapeAttr(c['Current HP'] ?? 0)}">
        </div>
        <div class="compact-stat-box">
          <span class="csk">Max</span>
          <input type="number" data-key="Max HP"${appliedTitleAttr(c, 'hp')} value="${escapeAttr(num(c['Max HP'], 0))}">
        </div>
      </div>
      <div class="hp-bar-track"><div class="hp-bar-fill" style="width:${hpPct}%;"></div></div>

      <div class="compact-stat-row">
        ${compactStat('Attack Bonus', 'ATK', 'attack')}
        ${compactStat('Defence Bonus', 'DEF', 'defence')}
        ${compactStat('Speed Bonus', 'SPD', 'speed')}
      </div>

      <div class="compact-status-list">${statusList}</div>
      ${hasStatus(c, 'Poison') ? '<button class="btn small compact-poison-btn" type="button">Poison tick (−1 HP)</button>' : ''}

      <div class="compact-equip-list">
        ${compactSelect('Equipped weapon', 'Weapon', ['Weapon'])}
        ${compactSelect('Equipped armour', 'Armour', ['Armour'])}
        ${compactSelect('Equipped trinket', 'Trinket', ['Trinket'])}
      </div>

      <div class="csk" style="margin-top:2px;">Inventory</div>
      <div class="compact-inv-list">${inventoryList}</div>

      ${bestiaryEntry ? `
      <div class="compact-field-row">
        <span class="csk">Drops</span>
        <span class="cs-drops">${escapeHtml(bestiaryEntry.drop1 || '—')} (70%) · ${escapeHtml(bestiaryEntry.drop2 || '—')} (30%)</span>
      </div>
      <button class="btn small compact-roll-drop-btn" type="button">Roll drop</button>
      <span class="randomizer-result compact-drop-result"></span>` : ''}
    </div>`;
}

function wireCompactCard(container, idx) {
  const card = container.querySelector(`.compact-card[data-idx="${idx}"]`);
  if (!card) return;
  const c = state.characters[idx];
  const bestiaryEntry = c.__mob ? state.bestiary.find(b => b.id === c.__bestiaryId) : null;

  card.querySelectorAll('input[data-key], select[data-key]').forEach(el => {
    el.addEventListener('change', () => {
      const key = el.dataset.key;
      const prevValue = c[key];
      if (!state.headers.includes(key)) state.headers.push(key);   // a column the sheet did not have yet (Win condition) is added, so it exports
      c[key] = el.value;
      if (EQUIP_SLOT_KEYS.includes(key)) onEquipmentChanged(c, key, prevValue); // the bonuses move with the gear
      // Deferred one tick: the split view's two cards sit right next to each
      // other, and replacing this input's own ancestor synchronously (inside
      // its own change event) can race the browser's native blur/cleanup for
      // that same input. A microtask delay lets that finish first — same
      // state change, just avoids a harmless-but-noisy console warning.
      setTimeout(() => {
        renderDetail();
        renderRoster();
        renderActionList();
        renderActionDetail();
      }, 0);
    });
  });

  card.querySelectorAll('input[type="checkbox"][data-status]').forEach(cb => {
    cb.addEventListener('change', () => {
      setStatus(c, cb.dataset.status, cb.checked);
      setTimeout(() => {
        renderDetail();
        renderRoster();
        renderActionList();
        renderActionDetail();
      }, 0);
    });
  });

  const poisonBtn = card.querySelector('.compact-poison-btn');
  if (poisonBtn) {
    poisonBtn.addEventListener('click', () => {
      state.turn += 1;
      const prevHP = num(c['Current HP']);
      const newHP = Math.max(0, prevHP - 1);
      c['Current HP'] = String(newHP);
      const note = checkDefeatOrRevive(c, prevHP);
      addLogEntry({ cls: 'dmg', atk: c['Name'], action: 'Poison tick', tgt: null, rollLine: '', resultLine: '-1 HP' + hpOnly(c), note });
      renderDetail();
      renderRoster();
    });
  }

  const pinBtn = card.querySelector('.compact-pin-btn');
  if (pinBtn) {
    pinBtn.addEventListener('click', () => {
      state.detailIdx = idx;
      renderDetail();
    });
  }


  const dropBtn = card.querySelector('.compact-roll-drop-btn');
  if (dropBtn && bestiaryEntry) {
    dropBtn.addEventListener('click', () => {
      const has1 = !!(bestiaryEntry.drop1 && bestiaryEntry.drop1.trim() && bestiaryEntry.drop1.trim() !== '-');
      const has2 = !!(bestiaryEntry.drop2 && bestiaryEntry.drop2.trim() && bestiaryEntry.drop2.trim() !== '-');
      const resultEl = card.querySelector('.compact-drop-result');
      let pick;
      if (has1 && has2) pick = Math.random() < 0.7 ? bestiaryEntry.drop1 : bestiaryEntry.drop2;
      else if (has1) pick = bestiaryEntry.drop1;
      else if (has2) pick = bestiaryEntry.drop2;
      else pick = null;
      showDropResult(resultEl, pick);
    });
  }
}

// Shows one character's full editable sheet, full width. Used when a specific
// character is "pinned" (clicked by name) or when only one of ATK/TGT is set.
function renderSingleDetail(idx) {
  const body = document.getElementById('detail-body');
  if (idx === undefined || idx === null || !state.characters[idx]) {
    body.innerHTML = '<div class="empty-state"><span class="big">Nothing selected</span>Choose a character from the roster to view and edit their sheet.</div>';
    return;
  }
  const c = state.characters[idx];
  const maxHp = effectiveMaxHP(c);
  const hpPct = clamp((num(c['Current HP']) / Math.max(1, maxHp)) * 100, 0, 100);
  const bestiaryEntry = c.__mob ? state.bestiary.find(b => b.id === c.__bestiaryId) : null;

  // The box holds the character's real number (gear and Blind are already in it); hover for how much is gear.
  const editableStat = (key, label, gearKey) => `
    <div class="stat-box"${appliedTitleAttr(c, gearKey)}>
      <span class="k">${label}</span>
      <input type="number" data-key="${key}" value="${escapeAttr(num(c[key], 0))}">
    </div>`;

  // Builds a <select> of items filtered to the given type(s) (or all items, for
  // inventory slots). Whatever's already in the cell is preserved as a selected
  // option even if it doesn't match a known item, so we never silently clobber
  // existing sheet data that predates the item list or doesn't match it exactly.
  const itemSelect = (key, label, types) => {
    const current = (c[key] ?? '').trim();
    const pool = types ? state.items.filter(it => types.includes(it.type)) : state.items;
    const sorted = [...pool].sort((x, y) => x.name.localeCompare(y.name));
    const isKnown = !current || current.toLowerCase() === 'none' || sorted.some(it => it.name.trim().toLowerCase() === current.toLowerCase());
    let options = `<option value="None" ${!current || current.toLowerCase() === 'none' ? 'selected' : ''}>None</option>`;
    if (!isKnown) options += `<option value="${escapeAttr(current)}" selected>${escapeHtml(current)} (unrecognized)</option>`;
    let lastType = null;
    sorted.forEach(it => {
      if (types && types.length > 1 && it.type !== lastType) { lastType = it.type; }
      const sel = it.name.trim().toLowerCase() === current.toLowerCase() ? 'selected' : '';
      options += `<option value="${escapeAttr(it.name)}" ${sel}>${escapeHtml(it.name)}</option>`;
    });
    return `
    <div class="field-row">
      <span class="k">${label}</span>
      <select data-key="${key}">${options}</select>
    </div>`;
  };

  // A checkbox per tracked status — multiple can be active on the same
  // character at once now, unlike the old single-dropdown model. Forced
  // statuses (from equipped armour) are shown checked but disabled, since
  // they're a consequence of what's worn, not something to toggle by hand —
  // unequip the armour (or use Cure, if it's not one of the resistant ones)
  // to actually clear them.
  const statusCheckboxes = () => {
    const forced = (getForcedStatus(c) || '').toLowerCase();
    const boxes = getTrackedStatusNames().map(name => {
      const checked = hasStatus(c, name);
      const isForced = forced === name.toLowerCase();
      const statusDef = state.statuses.find(s => s.name.trim().toLowerCase() === name.toLowerCase());
      return `
        <label class="status-check${checked ? ' active' : ''}" title="${escapeAttr(statusDef ? statusDef.description : '')}">
          <input type="checkbox" data-status="${escapeAttr(name)}" ${checked ? 'checked' : ''} ${isForced ? 'disabled' : ''}>
          ${escapeHtml(name)}${isForced ? ' <span class="forced-tag">forced</span>' : ''}
        </label>`;
    }).join('');
    return `<div class="status-check-grid">${boxes}</div>`;
  };

  const equipField = (key, label) => `
    <div class="field-row">
      <span class="k">${label}</span>
      <input type="text" data-key="${key}" value="${escapeAttr(c[key] ?? '')}">
    </div>`;

  body.innerHTML = `
    <div class="char-head">
      <div>
        <h3 contenteditable="false">${escapeHtml(c['Name'] || '(unnamed)')}</h3>
        <div class="loc">${escapeHtml(c['Current location'] || '—')} ${c['Previous location'] ? '· from ' + escapeHtml(c['Previous location']) : ''}</div>
      </div>
      ${state.attackerIdx !== null && state.targetIdx !== null && state.attackerIdx !== state.targetIdx ? '<button class="btn small" id="back-to-split-btn" type="button">⇄ Compare ATK vs TGT</button>' : ''}
    </div>

    <div class="hp-block">
      <div class="hp-row">
        <span class="label">HP</span>
        <span class="value"><input type="number" id="hp-current" data-key="Current HP" value="${escapeAttr(c['Current HP'] ?? 0)}" style="width:3.2em;background:transparent;border:none;color:inherit;font:inherit;text-align:right;"> / <input type="number" id="hp-max" data-key="Max HP"${appliedTitleAttr(c, 'hp')} value="${escapeAttr(num(c['Max HP'], 0))}" style="width:3.2em;background:transparent;border:none;color:inherit;font:inherit;"></span>
      </div>
      <div class="hp-bar-track"><div class="hp-bar-fill" id="hp-bar-fill" style="width:${hpPct}%;"></div></div>
    </div>

    <div class="field-row">
      <span class="k">Likes</span>
      <input type="number" data-key="Likes" value="${escapeAttr(c['Likes'] ?? '')}">
    </div>
    <div class="field-row">
      <span class="k">Win condition</span>
      <select data-key="Win condition">${winConditionOptions(c['Win condition'])}</select>
    </div>

    <div class="section-label">Bonuses</div>
    <div class="stat-grid">
      ${editableStat('Attack Bonus', 'Attack', 'attack')}
      ${editableStat('Defence Bonus', 'Defence', 'defence')}
      ${editableStat('Speed Bonus', 'Speed', 'speed')}
    </div>

    <div class="section-label">Status</div>
    ${statusCheckboxes()}
    ${hasStatus(c, 'Poison') ? `
    <div class="field-row">
      <span class="k"></span>
      <button class="btn small" id="poison-tick-btn" type="button" style="justify-self:start;">Apply Poison tick (−1 HP)</button>
    </div>` : ''}
    <div class="field-row loc-row">
      <span class="k">Location</span>
      <div class="loc-pair">
        <label class="loc-field"><span>Current</span><input type="text" data-key="Current location" value="${escapeAttr(c['Current location'] ?? '')}"></label>
        <label class="loc-field"><span>Previous</span><input type="text" data-key="Previous location" value="${escapeAttr(c['Previous location'] ?? '')}"></label>
      </div>
    </div>
    <div class="field-row loc-row">
      <span class="k">Move</span>
      <div class="loc-moves">
        ${['NW','NE','SW','SE'].map(d => { const to = mapNeighbour(c['Current location'], d); return `<button type="button" class="btn small" data-move="${d}" ${to ? '' : 'disabled'} title="${to ? 'Move to ' + to : 'Off the map or no valid current location'}">${d}${to ? ' ' + to : ''}</button>`; }).join('')}
      </div>
    </div>

    <div class="section-label">Equipment</div>
    <div class="equip-grid">
      ${itemSelect('Equipped weapon', 'Weapon', ['Weapon'])}
      ${itemSelect('Equipped armour', 'Armour', ['Armour'])}
    </div>
    ${itemSelect('Equipped trinket', 'Trinket', ['Trinket'])}

    <div class="section-label">Inventory</div>
    <div class="equip-grid">
      ${itemSelect('Inventory slot 1','Slot 1', null)}
      ${itemSelect('Inventory slot 2','Slot 2', null)}
      ${itemSelect('Inventory slot 3','Slot 3', null)}
      ${itemSelect('Inventory slot 4','Slot 4', null)}
      ${itemSelect('Inventory slot 5','Slot 5', null)}
      ${itemSelect('Inventory slot 6','Slot 6', null)}
    </div>

    ${bestiaryEntry ? `
    <div class="section-label">Bestiary</div>
    <div class="field-row">
      <span class="k">Drops</span>
      <span style="font-size:12px;color:var(--text-muted);">${escapeHtml(bestiaryEntry.drop1 || '—')} (70%) · ${escapeHtml(bestiaryEntry.drop2 || '—')} (30%)</span>
    </div>
    <div class="field-row">
      <span class="k"></span>
      <div style="display:flex;align-items:center;gap:10px;">
        <button class="btn small" id="roll-drop-btn" type="button">Roll drop</button>
        <span class="randomizer-result" id="drop-roll-result"></span>
      </div>
    </div>` : ''}
  `;

  body.querySelectorAll('button[data-move]').forEach(btn => {
    btn.addEventListener('click', () => { moveCharacter(c, btn.dataset.move); renderDetail(); renderRoster(); renderActionList(); renderActionDetail(); });
  });
  body.querySelectorAll('input[data-key], select[data-key]').forEach(el => {
    el.addEventListener('change', () => {
      const key = el.dataset.key;
      const prevValue = c[key];
      if (!state.headers.includes(key)) state.headers.push(key);   // a column the sheet did not have yet (Win condition) is added, so it exports
      c[key] = el.value;
      if (EQUIP_SLOT_KEYS.includes(key)) {
        // The bonuses move with the gear; for armour this also applies or clears a forced status
        // (Cursed/Sealed/Molten Armour), and that can move a bonus too (Sealed Armour forces Blind).
        onEquipmentChanged(c, key, prevValue);
      }
      renderDetail();
      renderRoster();
      renderActionList();
      renderActionDetail();
    });
  });

  // Status checkboxes (separate from the input/select listener above since
  // there's one per tracked status, not a single field).
  body.querySelectorAll('input[type="checkbox"][data-status]').forEach(cb => {
    cb.addEventListener('change', () => {
      setStatus(c, cb.dataset.status, cb.checked);
      renderDetail();
      renderRoster();
      renderActionList();
      renderActionDetail();
    });
  });

  // Poison has no automatic "end of turn" in this tool (there's no cycle timer to
  // hook into), so this is a manual once-per-tick button for the GM to click —
  // it logs to the ledger like everything else so it stays in the BBCode record.
  const poisonBtn = document.getElementById('poison-tick-btn');
  if (poisonBtn) {
    poisonBtn.addEventListener('click', () => {
      state.turn += 1;
      const prevHP = num(c['Current HP']);
      const newHP = Math.max(0, prevHP - 1);
      c['Current HP'] = String(newHP);
      const resultLine = '-1 HP' + hpOnly(c);
      const note = checkDefeatOrRevive(c, prevHP);
      addLogEntry({
        cls: 'dmg',
        atk: c['Name'],
        action: 'Poison tick',
        tgt: null,
        rollLine: '',
        resultLine,
        note,
      });
      renderDetail();
      renderRoster();
    });
  }

  // Drop roll: Drop 1 at 70%, Drop 2 at 30% — purely informational, shown
  // inline rather than logged, since a drop isn't a combat action.
  const dropBtn = document.getElementById('roll-drop-btn');
  if (dropBtn) {
    dropBtn.addEventListener('click', () => {
      const has1 = !!(bestiaryEntry.drop1 && bestiaryEntry.drop1.trim() && bestiaryEntry.drop1.trim() !== '-');
      const has2 = !!(bestiaryEntry.drop2 && bestiaryEntry.drop2.trim() && bestiaryEntry.drop2.trim() !== '-');
      const resultEl = document.getElementById('drop-roll-result');
      let pick;
      if (has1 && has2) pick = Math.random() < 0.7 ? bestiaryEntry.drop1 : bestiaryEntry.drop2;
      else if (has1) pick = bestiaryEntry.drop1;
      else if (has2) pick = bestiaryEntry.drop2;
      else pick = null;
      showDropResult(resultEl, pick);
    });
  }

  const backToSplitBtn = document.getElementById('back-to-split-btn');
  if (backToSplitBtn) {
    backToSplitBtn.addEventListener('click', () => {
      state.detailIdx = null; // un-pin — dispatcher will show the ATK/TGT split view again
      renderDetail();
    });
  }
}

// ---------- Actions rendering ----------
// What a monster can do right now: its two abilities from the bestiary, changed by its statuses exactly as a player's actions are. A Zombie can only
// use Zombie Bite (its other abilities are replaced); a Vampire keeps its abilities and ADDS Vampire Bite.
function getMobAbilityNames(c) {
  const base = (c.__abilities || []).slice();
  if (hasStatus(c, 'Zombie')) return ['Zombie Bite'];
  if (hasStatus(c, 'Vampire') && !base.some(n => n.trim().toLowerCase() === 'vampire bite')) base.push('Vampire Bite');
  return base;
}

function attackerIsMob() {
  const attacker = state.characters[state.attackerIdx];
  return !!(attacker && attacker.__mob);
}

function renderTypeTabs() {
  const wrap = document.getElementById('type-tabs');
  if (attackerIsMob()) {
    wrap.style.display = 'none';
    return;
  }
  wrap.style.display = '';
  const types = ['All', ...Array.from(new Set(state.actions.map(a => a.type)))];
  wrap.innerHTML = '';
  types.forEach(t => {
    const tab = document.createElement('span');
    tab.className = 'type-tab' + (state.activeType === t ? ' active' : '');
    tab.textContent = t;
    tab.addEventListener('click', () => { state.activeType = t; renderActionList(); });
    wrap.appendChild(tab);
  });
}

function renderActionList() {
  renderTypeTabs();
  const list = document.getElementById('action-list');
  const attacker = state.characters[state.attackerIdx];
  document.getElementById('ability-randomizer').style.display = 'none'; // re-shown below only for a mob with 2+ abilities

  const renderRows = (actions) => {
    list.innerHTML = '';
    actions.forEach(a => {
      const row = document.createElement('div');
      row.className = 'action-row' + (a.id === state.selectedActionId ? ' is-selected' : '');
      row.innerHTML = `<span class="aname">${escapeHtml(a.name)}</span><span class="atype mono">${escapeHtml(a.type)}</span>`;
      row.addEventListener('click', () => {
        state.selectedActionId = a.id;
        renderActionList();
        renderActionDetail();
      });
      list.appendChild(row);
    });
  };

  if (attacker && attacker.__mob) {
    const abilityNames = getMobAbilityNames(attacker).map(n => n.toLowerCase());
    const filtered = state.actions.filter(a => abilityNames.includes(a.name.toLowerCase()));
    document.getElementById('actions-count').textContent = `${attacker['Name']}'s abilities`;
    if (state.selectedActionId !== null && !filtered.some(a => a.id === state.selectedActionId)) state.selectedActionId = null;

    const randomizer = document.getElementById('ability-randomizer');
    if (abilityNames.length >= 2) {
      randomizer.style.display = 'flex';
      document.getElementById('ability-randomizer-result').textContent = '';
    } else {
      randomizer.style.display = 'none';
    }

    if (!filtered.length) {
      list.innerHTML = '<div class="empty-state">This monster has no usable abilities on file.</div>';
      return;
    }
    renderRows(filtered);
    return;
  }

  // Player attacker: gate by type tab AND by what they currently have equipped/carried.
  const byType = state.actions.filter(a => state.activeType === 'All' || a.type === state.activeType);
  const filtered = attacker ? byType.filter(a => isActionAvailableToPlayer(a, attacker)) : byType;
  document.getElementById('actions-count').textContent = attacker
    ? `${filtered.length} available to ${attacker['Name']}`
    : state.actions.length + ' actions';
  if (state.selectedActionId !== null && !filtered.some(a => a.id === state.selectedActionId)) state.selectedActionId = null;
  if (!filtered.length) {
    list.innerHTML = '<div class="empty-state">Nothing available in this category — check their equipment and inventory.</div>';
    return;
  }
  renderRows(filtered);
}

function formulaText(a) {
  const n = a.rollNumber === 'entityNum' ? '(per target)' : (num(a.rollNumber, 0));
  if (a.type === 'Miscellaneous' || a.type === 'StatusClear') return 'No dice roll for this action.';
  if (n === 0 && num(a.rollMin) === 0 && num(a.rollMax) === 0) return 'No dice roll — effect only.';
  return `Roll ${n} × [${a.rollMin} to ${a.rollMax}]${a.type.startsWith('Damage') ? ', then + Attack Bonus − Defence Bonus' : ''}`;
}

function renderActionDetail() {
  const wrap = document.getElementById('action-detail');
  const a = state.actions.find(x => x.id === state.selectedActionId);
  if (!a) {
    wrap.innerHTML = '<div class="empty-state">Select an action to see its formula.</div>';
    return;
  }
  const attacker = state.characters[state.attackerIdx];
  const target = state.characters[state.targetIdx];

  const req = a.type === 'Miscellaneous' ? miscRequirements(a) : null;
  const needsAttacker = a.type !== 'Miscellaneous' || req.needsAttacker;
  const needsTarget = a.type !== 'Miscellaneous' || req.needsTarget;
  const missAtk = needsAttacker && !attacker, missTgt = needsTarget && !target;
  const warnText = missAtk && missTgt ? 'Set an ATK and TGT in the roster first.'
    : missAtk ? 'Set an ATK in the roster first.'
    : missTgt ? 'Set a TGT in the roster first.' : '';
  // A Transform can swap the equipped weapon OR drop a new item into the inventory
  // (Fruit Seed, Aromatic Herb) — label it for what it actually does.
  const transformItem = a.transform ? findItem(a.transform) : null;
  const transformIsWeapon = !transformItem || transformItem.type === 'Weapon';

  wrap.innerHTML = `
    <h4>${escapeHtml(a.name)}</h4>
    <div class="desc">${escapeHtml(a.description)}</div>
    <div class="formula-chip">${escapeHtml(formulaText(a))}</div>
    <div class="meta-tags">
      <span class="meta-tag">${escapeHtml(a.type)}</span>
      ${a.effect ? `<span class="meta-tag">Effect: ${escapeHtml(a.effect)}</span>` : ''}
      ${a.trigger ? `<span class="meta-tag">Target: ${escapeHtml(a.trigger)}</span>` : ''}
      ${a.transform ? `<span class="meta-tag">${transformIsWeapon ? 'Weapon becomes' : 'Adds to inventory'}: ${escapeHtml(a.transform)}</span>` : ''}
    </div>
    ${a.transform && transformIsWeapon && attacker ? `<div class="warn-line" style="color:var(--text-muted);border-color:var(--border-soft);background:transparent;">Attacker's weapon right now: <strong>${escapeHtml(attacker['Equipped weapon'] || 'None')}</strong></div>` : ''}
    ${a.notes ? `<div class="desc" style="opacity:.75;"><em>${escapeHtml(a.notes)}</em></div>` : ''}
    <div class="roll-cta">
      <button class="primary" id="roll-btn" ${warnText ? 'disabled' : ''}>
        ${a.type === 'Miscellaneous' ? 'Log action' : 'Roll & apply'}
      </button>
    </div>
    ${warnText ? `<div class="warn-line" style="margin-top:8px;">${warnText}</div>` : ''}
  `;

  const rollBtn = document.getElementById('roll-btn');
  if (rollBtn) rollBtn.addEventListener('click', () => performAction(a));
}

// ---------- Dice + resolution ----------
function rollDie(min, max) {
  // inclusive range, supports negative min
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// If the action has a Transform value, the attacker's equipped weapon becomes that
// exact item (e.g. Chain Lash -> "Kusarigama, Sickle", Sickle Slash -> "Kusarigama, Chain").
// Transform is a single item name, even when it contains a comma — never split it.
// This is applied unconditionally, purely as an outcome of using the action — there is
// no "required weapon" check anywhere; you're choosing the action yourself.
// If the action has a Transform value, figure out what kind of transform it
// actually is by checking what that item is:
//  - a Weapon (Chain Lash -> "Kusarigama, Sickle", Reload -> "Crossbow", etc.)
//    -> the attacker's equipped weapon becomes that item, as before.
//  - anything else (Eat Bright Fruit -> "Fruit Seed") -> that's not a weapon
//    swap at all, it's the action granting a new item, which goes into the
//    first empty inventory slot instead.
// Transform is always a single item name, even when it contains a comma —
// never split it.
// "a Fruit Seed" / "an Aromatic Herb"
function withArticle(name) {
  return (/^[aeiou]/i.test(name) ? 'an ' : 'a ') + name;
}

function applyTransform(a, attacker) {
  if (!a.transform || !attacker) return null;
  const transformItem = findItem(a.transform);

  // A Transform naming something that isn't in the Items sheet (a typo, or an item renamed
  // without updating the Actions sheet) must do nothing. It used to fall through to the
  // weapon swap below and quietly overwrite the attacker's real weapon with the bad name.
  if (!transformItem) {
    return `"${a.transform}" isn't in the Items sheet, so nothing was changed. Check the Transform cell for ${a.name}.`;
  }

  // Not every Transform means "turn into". For a non-weapon target it means "produce": the new
  // item goes into the first free inventory slot and the source item is left alone (Harvest
  // Herb produces an Aromatic Herb and leaves the Pocket Tree intact). Whether the source is
  // used up is decided separately, by consumeOrBreakSourceItem, from the source's own type.
  if (transformItem.type !== 'Weapon') {
    for (const slot of INVENTORY_SLOT_KEYS) {
      const val = (attacker[slot] || '').trim();
      if (!val || val.toLowerCase() === 'none') {
        attacker[slot] = transformItem.name;
        return `${attacker['Name']} receives ${withArticle(transformItem.name)}.`;
      }
    }
    return `${attacker['Name']} would receive ${withArticle(transformItem.name)}, but their inventory is full.`;
  }

  const prev = attacker['Equipped weapon'] || 'None';
  attacker['Equipped weapon'] = a.transform;
  onEquipmentChanged(attacker, 'Equipped weapon', prev);
  if (prev.trim().toLowerCase() === a.transform.trim().toLowerCase()) {
    return `${attacker['Name']}'s weapon stays "${a.transform}".`;
  }
  return `${attacker['Name']}'s weapon changes from "${prev}" to "${a.transform}".`;
}

// Rolls the target's own status-effect chance for this action's Effect column
// (a coinflip, unless it's an outright buff), respecting immunity. Returns a
// short note describing what happened, or '' if there was nothing to roll.
// Vampire and Zombie no longer spread through every attack: only their own bite (Vampire Bite, Zombie Bite) has the chance, through the
// ability's Effect column (StatusVampire / StatusZombie), rolled by rollAbilityEffect like any other status chance.

// A new line naming a status and what it does, taken from the Statuses sheet ("Frozen: -1 Speed Bonus."). Empty if the sheet has no such status.
function statusEffectLine(statusName) {
  const def = state.statuses.find(s => (s.name || '').trim().toLowerCase() === String(statusName).trim().toLowerCase());
  return def && (def.description || '').trim() ? `\n${def.name.trim()}: ${def.description.trim()}` : '';
}

function rollAbilityEffect(a, attacker, target) {
  const effect = a.effect || '';
  const buffMatch = /^BuffAB(-?\d+)$/.exec(effect);
  if (buffMatch) {
    if (!attacker) return '';
    const delta = num(buffMatch[1], 0);
    attacker['Attack Bonus'] = String(num(attacker['Attack Bonus'], 0) + delta);
    return `${attacker['Name']} gains ${delta >= 0 ? '+' : ''}${delta} Attack Bonus.`;
  }
  const statusMatch = /^Status(.+)$/.exec(effect);
  if (!statusMatch || !target) return '';
  const raw = statusMatch[1];
  const statusName = EFFECT_STATUS_MAP[raw] || raw;
  if (isImmuneTo(target, statusName)) {
    return `${target['Name']} is immune to ${statusName}, so there is no effect.`;
  }
  if (hasStatus(target, statusName)) return '';   // already has it: nothing new to report (and no chance roll)
  if (confersStatus(a, statusName) || Math.random() < 0.5) {
    setStatus(target, statusName, true);
    return `${target['Name']} is now afflicted with ${statusName}!` + statusEffectLine(statusName);
  }
  return `${statusName} attempt failed.`;
}

// Applies a defending item's passive retaliation (e.g. Thorned Breastplate,
// Molten Armour) back onto the attacker, whenever the defender is hit by a
// damaging action. This is guaranteed, not a coinflip — it's a gear effect,
// not an ability roll.
function applyRetaliation(target, attacker) {
  const notes = [];
  if (!target || !attacker) return notes;
  const eff = getEquippedEffects(target);
  let attackerDefeated = false;
  if (eff.retaliateDamage > 0) {
    const prevHP = num(attacker['Current HP']);
    const newHP = Math.max(0, prevHP - eff.retaliateDamage);
    attacker['Current HP'] = String(newHP);
    notes.push(`${attacker['Name']} takes ${eff.retaliateDamage} retaliation damage from ${target['Name']}'s armour.`);
    const defeatNote = checkDefeatOrRevive(attacker, prevHP);
    if (defeatNote) { notes.push(defeatNote); attackerDefeated = newHP <= 0; }
  }
  if (eff.retaliateStatus && !attackerDefeated) {
    if (isImmuneTo(attacker, eff.retaliateStatus)) {
      notes.push(`${attacker['Name']} is immune to the retaliation status.`);
    } else if (!hasStatus(attacker, eff.retaliateStatus)) {   // already has it: not reported again
      setStatus(attacker, eff.retaliateStatus, true);
      notes.push(`${attacker['Name']} receives ${eff.retaliateStatus} from ${target['Name']}'s armour.` + statusEffectLine(eff.retaliateStatus));
    }
  }
  return notes;
}

// Moves a character one tile: the new tile becomes Current location and the old one becomes Previous location. Returns false (and changes nothing)
// when the move is off the map or the current location is not a tile.
function winConditionOptions(current) {
  const names = (typeof DEFAULT_WIN_CONDITIONS !== 'undefined' ? DEFAULT_WIN_CONDITIONS : []).map(w => w.name).filter(Boolean);
  const cur = String(current == null ? '' : current).trim();
  const known = names.some(n => n.toLowerCase() === cur.toLowerCase());
  const options = [''].concat(names);
  if (cur && !known) options.push(cur);   // whatever the sheet already says (an alias, say) stays selectable
  return options.map(n => `<option value="${escapeAttr(n)}" ${n.toLowerCase() === cur.toLowerCase() ? 'selected' : ''}>${n === '' ? '(none)' : escapeHtml(n)}</option>`).join('');
}

function moveCharacter(c, direction) {
  const to = mapNeighbour(c['Current location'], direction);
  if (!to) return false;
  c['Previous location'] = String(c['Current location']).trim().toUpperCase();
  c['Current location'] = to;
  return true;
}

// A heal's roll can be more than there was room for: "+5 HP (2 healed)" says how much of it actually went on. Nothing is added when all of it did.
// An item written up the way the cycle message's inventory shows it, ready to paste:
//   [B]Name[/B] [SIZE=3](Type)[/SIZE] / effect / [I]description[/I] / "Gives the action [Action] - description (roll)"
function itemSummaryBBCode(name) {
  const item = findItem(name);
  if (!item) return '';
  let t = `[B]${item.name}[/B] [SIZE=3](${item.type})[/SIZE]\n[SIZE=3]${item.effect}[/SIZE]\n[SIZE=3][I]${item.description}[/I][/SIZE]`;
  const row = item.action && item.action !== '-' ? state.actions.find(a => a.name.trim().toLowerCase() === item.action.trim().toLowerCase()) : null;
  if (row) {
    const n = String(row.rollNumber == null ? '' : row.rollNumber).trim(), lo = String(row.rollMin == null ? '' : row.rollMin).trim(), hi = String(row.rollMax == null ? '' : row.rollMax).trim();
    const per = n.toLowerCase() === 'entitynum';
    const ok = (per || (n !== '' && Number.isFinite(Number(n)))) && lo !== '' && hi !== '' && Number.isFinite(Number(lo)) && Number.isFinite(Number(hi)) && !(!per && Number(n) === 0 && Number(lo) === 0 && Number(hi) === 0);
    const roll = ok ? ` (${per ? '1 per entity' : Number(n)} * ${Number(lo) === Number(hi) ? Number(lo) : (Number(lo) < 0 ? `(${Number(lo)} to ${Number(hi)})` : `(${Number(lo)}-${Number(hi)})`)})` : '';
    const worn = ['weapon', 'armour', 'trinket'].includes(String(item.type).trim().toLowerCase());
    t += `\n[SIZE=3]Gives the action [${row.name}]${worn ? ' when equipped' : ''}${row.description ? ' - ' + row.description : ''}${roll}[/SIZE]`;
  }
  return t;
}
// Shows a rolled drop, and under it the item's summary in a box with a Copy button (the summary is also copied straight away).
function showDropResult(resultEl, pick) {
  if (!pick) { resultEl.textContent = 'No drops on file.'; return; }
  const summary = itemSummaryBBCode(pick);
  resultEl.innerHTML = `-&gt; ${escapeHtml(pick)}` + (summary ? `<pre class="bbcode-preview show drop-summary">${escapeHtml(summary)}</pre><button type="button" class="btn small drop-copy">Copy item summary</button>` : ' (not in the Items sheet, so no summary)');
  if (summary) {
    copyText(summary);
    resultEl.querySelector('.drop-copy').addEventListener('click', (ev) => { copyText(summary); ev.target.textContent = 'Copied!'; });
  }
}

function healedSuffix(rolled, healed, character) {
  const now = character ? hpNow(character) : '';
  const bits = [healed === rolled || isEnemyCharacter(character) ? '' : `${healed} healed`, now].filter(Boolean);
  return bits.length ? ` (${bits.join(', ')})` : '';
}
// "now 8/10": the character's HP after the change, for the result line of anything that changes it
function hpNow(character) { return character && !isEnemyCharacter(character) ? `now ${num(character['Current HP'])}/${effectiveMaxHP(character) || num(character['Max HP'])}` : ''; }
// Enemies' maximum HP is not something the players are told, so only players get an HP summary (or an amount healed, which would give it away)
function isEnemyCharacter(c) { return !!c && (String(c['Entity Type'] || '').trim().toLowerCase() === 'enemy' || !!c.__mob); }
function hpOnly(character) { const now = hpNow(character); return now ? ` (${now})` : ''; }

function performAction(a, opts = {}) {
  state.turn += 1;
  const attacker = state.characters[state.attackerIdx];
  const target = state.characters[state.targetIdx];
  const min = num(a.rollMin, 0);
  const max = num(a.rollMax, 0);
  let count = a.rollNumber === 'entityNum' ? 1 : num(a.rollNumber, 0); // single target only, so entityNum -> 1

  if (a.type === 'Miscellaneous' || a.type === 'StatusClear') {
    const nameLower = a.name.trim().toLowerCase();
    // Decided before anything is spent: a no-op leaves the item and everyone's HP alone.
    const blocker = getMiscBlocker(nameLower, attacker, target);
    const transformNote = (opts.skipTransform || blocker) ? null : applyTransform(a, attacker);
    const itemNote = blocker ? null : consumeOrBreakSourceItem(a, attacker);
    let resultLine = blocker || (a.type === 'StatusClear' ? 'Status effects cleared.' : '');
    let cureNote = '';
    let bookmarkNote = '';   // a change to the bookmark (marked, cleared)
    let invNote = '';        // a change to an inventory (a pickpocketed item that could not be carried)
    let plainNote = '';      // anything else worth saying
    let effectNote = '';
    let miscCls = 'info';
    let infoLines = null;

    if (blocker) {
      // nothing to do — resultLine already says why
    } else if (nameLower === 'inspect') {
      if (target) {
        infoLines = buildInspectLines(target);
      } else {
        resultLine = 'No target selected to inspect.';
      }
    } else if (nameLower === 'pickpocket') {
      // Excludes Pebble Weight from what's stealable — otherwise once a target has
      // one, further attempts can steal that same Pebble Weight and "replace" it
      // with another, generating junk indefinitely. Confirmed intentional: a target
      // whose inventory is all decoys (or genuinely empty) is meant to have nothing
      // left worth taking, not an infinite supply of worthless items to cycle through.
      if (!target) {
        resultLine = 'No target selected to pickpocket.';
      } else {
        const occupied = INVENTORY_SLOT_KEYS.filter(k => {
          const v = (target[k] || '').trim();
          return v && v.toLowerCase() !== 'none' && v.toLowerCase() !== 'pebble weight';
        });
        if (!occupied.length) {
          resultLine = `${target['Name']} has nothing worth stealing.`;
        } else {
          const slot = occupied[Math.floor(Math.random() * occupied.length)];
          const stolenName = target[slot];
          target[slot] = 'Pebble Weight';
          resultLine = `Stole ${stolenName} from ${target['Name']}.`;
          if (attacker) {
            const emptySlot = INVENTORY_SLOT_KEYS.find(k => {
              const v = (attacker[k] || '').trim();
              return !v || v.toLowerCase() === 'none';
            });
            if (emptySlot) {
              attacker[emptySlot] = stolenName;
            } else {
              invNote = `${attacker['Name']}'s inventory is full, so the ${stolenName} couldn't be carried.`;
            }
          }
        }
      }
    } else if (nameLower === 'mark location' && attacker) {
      attacker['Bookmark'] = attacker['Current location'] || '';
      bookmarkNote = `${attacker['Name']} marks ${attacker['Bookmark'] || 'this location'}. Return is now available.`;
    } else if (nameLower === 'return' && attacker) {
      const dest = attacker['Bookmark'] || '';
      if (hasBookmark(attacker)) {
        attacker['Current location'] = dest;
        attacker['Bookmark'] = '-1'; // matches the sheet's own "unset" sentinel
        resultLine = `Returned to ${dest}.`;
        bookmarkNote = `${attacker['Name']}'s bookmark is cleared.`;
      } else {
        resultLine = 'No marked location to return to.';
      }
    } else if (nameLower === 'unstable magick' && attacker) {
      const pool = state.actions.filter(x => x.id >= 18 && x.id <= 54);
      const chosen = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
      plainNote = chosen
        ? `${attacker['Name']} channels a random spell: ${chosen.name}!`
        : `${attacker['Name']}'s spell fizzles because no eligible spell was found.`;
      if (chosen) {
        // Resolved as its own separate ledger entry right after this one, with its own
        // dice/effects/everything — but its Transform (if it has one) is suppressed, so
        // a coincidentally-picked melee ability can't hijack the Spellbook's own
        // Unstable/Tapped weapon-state cycle out from under it.
        setTimeout(() => performAction(chosen, { skipTransform: true }), 0);
      }
    } else if (nameLower === 'revive') {
      // Strange Crucible: back from death at full HP (immediately — "after one cycle" is
      // the human's call about when to use it, the tool can't wait on a cycle).
      const prevHP = num(attacker['Current HP']);
      const full = Math.max(1, effectiveMaxHP(attacker));
      attacker['Current HP'] = String(full);
      resultLine = `+${full - prevHP} HP`;
      miscCls = 'heal';
      effectNote = checkDefeatOrRevive(attacker, prevHP);
    } else if (nameLower === 'sacrifice') {
      // Ring of Sacrifice: target to full health, sacrificer to 0. Works on a defeated
      // target too, which doubles as a revive. getMiscBlocker has already ruled out the
      // cases where this would cost a life for nothing.
      const prevTgt = num(target['Current HP']);
      const prevAtk = num(attacker['Current HP']);
      const full = Math.max(1, effectiveMaxHP(target));
      target['Current HP'] = String(full);
      attacker['Current HP'] = '0';
      resultLine = `+${full - prevTgt} HP`;
      miscCls = 'heal';
      effectNote = [
        `${attacker['Name']} gives their life to restore ${target['Name']} to full health.`,
        checkDefeatOrRevive(attacker, prevAtk),
        checkDefeatOrRevive(target, prevTgt),
      ].filter(Boolean).join(' ');
    } else if (a.type === 'Miscellaneous' && /^Status(?!OK$)/i.test(a.effect || '') && target) {
      // e.g. Writhing Symbiote. Goes through the same path as every other status effect,
      // so immunity is respected and "Confers the X status" items are guaranteed.
      resultLine = rollAbilityEffect(a, attacker, target);
    } else if (a.type === 'Miscellaneous' && /^BuffAB-?\d+$/i.test(a.effect || '') && attacker) {
      // e.g. Howl: a self-buff, applied to the user (whoever is selected as ATK) whether or
      // not a target is selected. Same code as buffs on attack abilities, so it writes to
      // the stored Attack Bonus: permanent and stacking.
      resultLine = rollAbilityEffect(a, attacker, null);
    }

    // Items worded "Raises maximum HP by N" (Bright Fruit): applies to whoever used it.
    if (!blocker && attacker) {
      const srcItem = findSourceItemForAction(a.name);
      const hpUp = srcItem && /raises maximum hp by (\d+)/i.exec(srcItem.effect || '');
      if (hpUp) {
        const gain = parseInt(hpUp[1], 10);
        attacker['Max HP'] = String(num(attacker['Max HP']) + gain);
        effectNote = [effectNote, `${attacker['Name']}'s maximum HP rises by ${gain} (now ${attacker['Max HP']}).`].filter(Boolean).join(' ');
      }
    }

    if (a.type === 'StatusClear' && /^StatusOK$/i.test(a.effect || '') && target) {
      // Some cure items only target one specific status (Ice Crystal → just Burned);
      // others (Gleaming Elixir, the Cure trinket ability) clear everything. Either
      // way, a status forced by equipped armour (Blind/Zombie specifically) resists
      // being cleared — everything else the target actually has active comes off.
      const cureTargets = resolveCureTargets(a);
      const forced = (getForcedStatus(target) || '').toLowerCase();
      const cleared = [];
      const blocked = [];
      cureTargets.forEach(name => {
        if (!hasStatus(target, name)) return;
        if (forced === name.toLowerCase() && CURE_RESISTANT_FORCED_STATUSES.includes(forced)) {
          blocked.push(name);
        } else {
          setStatus(target, name, false);
          cleared.push(name);
        }
      });
      if (blocked.length && !cleared.length) {
        resultLine = 'Cure failed.';
        cureNote = `${target['Name']}'s ${blocked.join(', ')} status is forced by their armour, so it can't be removed while it's equipped.`;
      } else if (!cleared.length) {
        resultLine = `${target['Name']} had nothing to cure.`;
      } else {
        resultLine = `Cleared: ${cleared.join(', ')}.`;
        if (blocked.length) cureNote = `${target['Name']}'s ${blocked.join(', ')} status is forced by their armour and remains.`;
      }
    }

    // A self-buff (Howl) affects only its user, so it's logged without a target — otherwise a
    // stale selection would read "Dire Wolf uses Howl on Alice", which is wrong.
    const isSelfBuff = a.type === 'Miscellaneous' && /^BuffAB/i.test(a.effect || '');
    addLogEntry({
      cls: miscCls,
      atk: attacker ? attacker['Name'] : 'Nobody',
      action: a.name,
      tgt: target && !isSelfBuff ? target['Name'] : null,
      rollLine: '',
      resultLine,
      infoLines,
      inventoryLines: [itemNote, transformNote, invNote],   // blue: what is used up, then what is received
      changeLines: [bookmarkNote, effectNote],              // purple: a change to a stat, a status, HP or the bookmark
      note: [cureNote, plainNote, a.effect && !/^(Status|BuffAB)/i.test(a.effect) ? `Effect: ${a.effect}` : ''].filter(Boolean).join(' '),
    });
    renderRoster(); renderDetail(); renderActionList(); renderActionDetail();
    return;
  }

  const isHeal = a.type === 'HealRange';
  const isDamageType = !isHeal;
  const targetBurned = isDamageType && hasStatus(target, 'Burned');

  // Charged: adds +1 to the attack, discharges (clears) after use, and costs
  // the attacker 1 HP themselves — a flat addition to the final total.
  // Parasite: modeled as +1 Attack Bonus rather than a flat damage add, per
  // its own alternate phrasing — since Attack Bonus already applies per hit
  // (not once per attack), this means Parasite scales with hit count on
  // multi-hit weapons (Flurry Attack etc.), unlike Charged.
  let outgoingBonus = 0;
  let parasiteAttackBonus = 0;
  const outgoingNotes = [];
  // An action that rolls no dice (Howl, Toxic Spore) isn't an attack roll, so attack-roll
  // modifiers like Charged's bonus and Parasite's per-hit bonus don't apply to it either.
  if (isDamageType && attacker && count > 0) {
    if (hasStatus(attacker, 'Charged')) {
      outgoingBonus += 1;
      const prevHP = num(attacker['Current HP']);
      attacker['Current HP'] = String(Math.max(0, prevHP - 1));
      setStatus(attacker, 'Charged', false); // discharges regardless of whether the self-damage also defeats them — these are independent now
      outgoingNotes.push(`${attacker['Name']}'s Charged status adds 1 damage, then discharges (costing them 1 HP).`);
      const chargedDefeatNote = checkDefeatOrRevive(attacker, prevHP);
      if (chargedDefeatNote) outgoingNotes.push(chargedDefeatNote);
    }
    if (hasStatus(attacker, 'Parasite')) {
      parasiteAttackBonus = 1;
      outgoingNotes.push(`${attacker['Name']}'s Parasite status adds 1 Attack Bonus per hit.`);
    }
  }

  // roll dice — a Burned target takes +1 on every individual die, not just once on the total
  const rolls = [];       // each die with a Burned target's +1 included (what the damage is worked out from)
  const rawRolls = [];    // each die as rolled, for the log
  for (let i = 0; i < Math.max(count, 0); i++) {
    let die = rollDie(min, max);
    rawRolls.push(die);
    if (targetBurned) die += 1;
    rolls.push(die);
  }
  const rollSum = rolls.reduce((s, v) => s + v, 0);

  // Cursed Magick only, per its own description ("prone to failure") — a negative
  // roll means the spell misfires into a heal instead of damage. This is checked
  // against the raw die, before Attack/Defence Bonus, and is intentionally kept
  // as an isolated early exit so it can't affect how any other action's damage
  // or healing is calculated.
  if (a.name.trim().toLowerCase() === 'cursed magick' && rolls.length && rolls[0] < 0) {
    const healAmount = Math.abs(rolls[0]);
    let healNote = '';
    let misfireChange = '';
    let healedBy = healAmount;
    let finalHeal = healAmount;
    if (target && (hasStatus(target, 'Parasite') || hasStatus(target, 'Vampire'))) {
      const cause = hasStatus(target, 'Parasite') ? 'Parasite' : 'Vampire';
      healNote = `${target['Name']}'s ${cause} status negates the healing.`;
      finalHeal = 0;
    }
    if (target) {
      const prevHP = num(target['Current HP']);
      const newHP = clamp(prevHP + finalHeal, 0, effectiveMaxHP(target) || finalHeal);
      target['Current HP'] = String(newHP);
      healedBy = Math.max(0, newHP - prevHP);
      misfireChange = checkDefeatOrRevive(target, prevHP) || '';
    }
    const misfireTransformNote = opts.skipTransform ? null : applyTransform(a, attacker);
    const misfireItemNote = consumeOrBreakSourceItem(a, attacker);
    addLogEntry({
      cls: 'heal',
      atk: attacker ? attacker['Name'] : 'Nobody',
      action: a.name,
      tgt: target ? target['Name'] : null,
      rollLine: `[${min}-${max}] -> [${rawRolls[0]}]   (misfire: a negative roll heals instead of harming) = ${finalHeal}`,
      resultLine: `+${finalHeal} HP` + healedSuffix(finalHeal, healedBy, target),
      inventoryLines: [misfireItemNote, misfireTransformNote],
      changeLines: [misfireChange],
      note: healNote,
    });
    renderRoster(); renderDetail(); renderActionList(); renderActionDetail();
    return;
  }

  const atkBonus = num(attacker ? effectiveStat(attacker, 'Attack Bonus') : 0) + parasiteAttackBonus;
  const defBonus = num(target ? effectiveStat(target, 'Defence Bonus') : 0);

  let ignoreArmour = /ignorearmour/i.test(a.effect || '');
  let punishArmour = /punisharmour/i.test(a.effect || '');

  let total;
  let armourNote = '';
  let undeadNote = '';
  const extraMods = [];    // what is added to the total after the hits (Lantern, Charged), shown on its own line
  let hitBase = null;      // each hit's value after Attack and Defence, before those extras
  let perHitValues = null; // only populated for multi-hit damage actions, drives the multi-line display
  if (isHeal) {
    total = Math.max(0, rollSum); // heals don't apply attack/defence bonuses
  } else {
    // Attack/Defence Bonus apply per individual roll, not once to the summed
    // total — each hit is floored at 0 on its own before the hits are added
    // together, so a hit that doesn't clear the target's Defence Bonus
    // contributes nothing, rather than being propped up by a harder-hitting
    // hit elsewhere in the same attack.
    const lanternPerHit = (getEquippedEffects(attacker).undeadBonus && isUndead(target) && count > 0) ? getEquippedEffects(attacker).undeadBonus : 0;
    const perHit = (die) => {
      let v;
      if (ignoreArmour) v = die + atkBonus;
      else if (punishArmour) v = die + atkBonus + defBonus;
      else v = die + atkBonus - defBonus;
      return Math.max(0, v) + lanternPerHit;   // Ferryman's Lantern adds its damage to every hit, on top of Attack and Defence
    };
    if (ignoreArmour) armourNote = 'Armour ignored.';
    else if (punishArmour) armourNote = "Target's Defence Bonus added to damage instead of reducing it.";

    hitBase = rolls.map(perHit);
    if (rolls.length > 1) perHitValues = hitBase;
    // No dice means no attack roll, so no damage. (This used to evaluate perHit(0), which
    // turned the attacker's Attack Bonus into free damage: a Howl from an Attack Bonus 6 Dire
    // Wolf would hit its target for 6. It only showed up once Attack Bonus could snowball.)
    total = rolls.length === 0 ? 0
      : rolls.length > 1 ? perHitValues.reduce((s, v) => s + v, 0)
      : perHit(rolls[0]);

    const atkEffects = getEquippedEffects(attacker);
    if (lanternPerHit) undeadNote = `${target['Name']} is undead, so Ferryman's Lantern adds ${lanternPerHit} damage to each hit.`;
    if (outgoingBonus) extraMods.push(`+${outgoingBonus} Charged`);
    total += outgoingBonus;
  }

  let resultLine, cls, note = armourNote;
  const changeNotes = [];   // changes the action caused (defeat, revive, status cleared, HP cost), shown as their own purple lines
  if (isHeal) {
    cls = 'heal';
    let healNegatedNote = '';
    let healedBy = total;
    if (target && (hasStatus(target, 'Parasite') || hasStatus(target, 'Vampire'))) {
      const cause = hasStatus(target, 'Parasite') ? 'Parasite' : 'Vampire';
      healNegatedNote = `${target['Name']}'s ${cause} status negates the healing.`;
      total = 0;
    }
    if (target) {
      const prevHP = num(target['Current HP']);
      const newHP = clamp(prevHP + total, 0, effectiveMaxHP(target) || total);
      target['Current HP'] = String(newHP);
      healedBy = Math.max(0, newHP - prevHP);
      const reviveNote = checkDefeatOrRevive(target, prevHP);
      if (reviveNote) changeNotes.push(reviveNote);
    }
    // Rest is now a proper HealRange roll (1 HP, guaranteed), but it also clears
    // Poison on whoever's resting — matching "until player rests" from the rules,
    // same behaviour as before, just hooked into the roll path instead of the
    // old no-roll one now that Rest actually rolls dice.
    if (a.name.trim().toLowerCase() === 'rest' && attacker && hasStatus(attacker, 'Poison')) {
      setStatus(attacker, 'Poison', false);
      changeNotes.push(`${attacker['Name']}'s Poison clears after resting.`);
    }
    resultLine = `+${total} HP` + healedSuffix(total, healedBy, target);
    note = healNegatedNote;
  } else {
    cls = 'dmg';
    if (target) {
      const prevHP = num(target['Current HP']);
      const newHP = Math.max(0, prevHP - total);
      target['Current HP'] = String(newHP);
      const defeatNote = checkDefeatOrRevive(target, prevHP);
      if (defeatNote) changeNotes.push(defeatNote);
    }
    resultLine = `-${total} HP` + hpOnly(target);
    if (attacker && hasStatus(attacker, 'Vampire')) {
      const prevAtkHP = num(attacker['Current HP']);
      attacker['Current HP'] = String(clamp(prevAtkHP + 1, 0, effectiveMaxHP(attacker) || (prevAtkHP + 1)));
      outgoingNotes.push(`${attacker['Name']} heals 1 HP from their Vampire status.`);
      const vampReviveNote = checkDefeatOrRevive(attacker, prevAtkHP);
      if (vampReviveNote) outgoingNotes.push(vampReviveNote);
    }
  }
  note = [note, undeadNote].filter(Boolean).join(' ');
  changeNotes.push(...outgoingNotes);

  // Passive retaliation from the target's own armour (Thorned Breastplate, Molten Armour, etc.)
  const retaliationNotes = isDamageType ? applyRetaliation(target, attacker) : [];

  // The ability's own status-effect chance (coinflip, unless it's a guaranteed buff)
  const effectNote = rollAbilityEffect(a, attacker, target);

  const transformNote = applyTransform(a, attacker);
  const itemNote = consumeOrBreakSourceItem(a, attacker);

  // The roll lines all read the same way: what was rolled is in [square brackets] (the range, then the die), what is done to it is in (round brackets)
  // (the modifiers, then = the modified value), and the final result is the bold line under them, in neither.
  //   [1-3] -> [2]   (+1 ATK, -1 DEF = 2)         one line per roll; a multi-hit action numbers them #1, #2...
  let rollLine = '';
  let rollLines = null;
  const lanternHit = (!isHeal && count > 0 && getEquippedEffects(attacker).undeadBonus && isUndead(target)) ? getEquippedEffects(attacker).undeadBonus : 0;
  if (count > 0) {
    const rangeText = `[${min}-${max}]`;
    if (!isHeal) {
      const mods = [targetBurned ? '+1 Burned' : null, lanternHit ? `+${lanternHit} Lantern` : null, ignoreArmour ? `+${atkBonus} ATK, armour ignored` : punishArmour ? `+${atkBonus} ATK, +${defBonus} DEF` : `+${atkBonus} ATK, -${defBonus} DEF`].filter(Boolean).join(', ');
      const hitLines = rawRolls.map((die, i) => `${rawRolls.length > 1 ? `#${i + 1} ` : ''}${rangeText} -> [${die}]   (${mods}) = ${hitBase[i]}`);
      if (extraMods.length) hitLines.push(`Added to the total: (${rawRolls.length > 1 ? 'hits ' : 'hit '}${hitBase.reduce((x, y) => x + y, 0)}, ${extraMods.join(', ')}) = ${total}`);
      if (hitLines.length === 1) rollLine = hitLines[0]; else rollLines = hitLines;
    } else {
      const many = rawRolls.length > 1;
      const mods = targetBurned ? `+1 Burned${many ? ' each' : ''}` : '';
      rollLine = `${many ? rawRolls.length + ' x ' : ''}${rangeText} -> [${rawRolls.join(', ')}]` + (many || targetBurned ? `   (${targetBurned ? '+1 Burned' + (many ? ' each' : '') : 'total'}) = ${rollSum}` : '');
    }
  }

  addLogEntry({
    cls,
    atk: attacker ? attacker['Name'] : 'Nobody',
    action: a.name,
    tgt: target ? target['Name'] : null,
    rollLine,
    rollLines,
    resultLine,
    inventoryLines: [itemNote, transformNote],
    changeLines: [...changeNotes, ...retaliationNotes, effectNote],
    note,
  });

  renderRoster();
  renderDetail();
  renderActionList();
  renderActionDetail();
}

// The wording the tool writes itself uses plain keyboard characters (no em dashes, arrows or curly quotes). Text that comes from the sheets (item names and
// descriptions, action wording, messages) is passed through exactly as written. Empty lines are dropped. The kinds of line:
//   title (bold: who does what), roll lines (small grey), result (bold, green heal / red damage), info lines (italic),
//   inventoryLines (blue italic, each on its own line: an item used up, received or lost),
//   changeLines (purple italic, each on its own line: a stat, status, HP or location change), note (italic: anything else)
function cleanLines(lines) { return (lines || []).flatMap(l => String(l == null ? '' : l).split('\n')).map(l => l.trim()).filter(Boolean); }   // a line with a break in it is two lines
function addLogEntry(raw) {
  const entry = { ...raw };
  if (entry.rollLines) entry.rollLines = cleanLines(entry.rollLines);
  entry.infoLines = cleanLines(entry.infoLines);
  entry.inventoryLines = cleanLines([...(entry.inventoryLines || []), entry.transform]);   // "transform" is the older name for an item received
  entry.changeLines = cleanLines(entry.changeLines);
  delete entry.transform;
  const atk = entry.atk || 'Nobody';
  const action = entry.action || '';
  const tgt = entry.tgt;
  const title = entry.customTitle || `${atk} uses ${action}${tgt ? ' on ' + tgt : ''}`;
  const bbTitle = entry.customTitle ? `[b]${entry.customTitle}[/b]` : `[b]${atk}[/b] uses [b]${action}[/b]${tgt ? ' on [b]' + tgt + '[/b]' : ''}`;
  state.logIdCounter = (state.logIdCounter || 0) + 1;
  state.log.push({ ...entry, title, bbTitle, id: state.logIdCounter, turn: state.turn, ts: new Date() });
  renderLedger();
  // The ledger is column-reverse (newest visually on top, chronological in the DOM),
  // so scrollTop 0 is exactly where the newest entry sits — reset it here so a fresh
  // roll is always immediately visible, even if the GM had scrolled down into older history.
  const ledgerBody = document.getElementById('ledger-body');
  // Column-reverse means scrollTop=0 actually shows the OLDEST entry, not the
  // newest — verified empirically, not assumed. The newest is at the most
  // negative scrollTop, i.e. -(scrollHeight - clientHeight), so that's what
  // needs setting here to actually jump to a fresh roll.
  if (ledgerBody) ledgerBody.scrollTop = -(ledgerBody.scrollHeight - ledgerBody.clientHeight);
}

// Builds a BBCode block (for XenForo-style forums) from a ledger entry:
// bold names/action on the title line, the dice breakdown shrunk and muted,
// the result bolded and colour-coded (green for heals, red for damage), a
// weapon/item transform always in its own fixed style (regardless of whether
// it was the only thing that happened, like Reload, or a side-effect of an
// attack, like Chain Lash — same style either way), and any other note in italics.
const INVENTORY_COLOR = '#6f93c9', CHANGE_COLOR = '#8a63c7';   // blue: items; purple: stats, statuses, HP, location
function toBBCode(e) {
  const lines = [e.bbTitle];
  if (e.rollLines) {
    e.rollLines.forEach(l => lines.push(`[size=1][color=#8b8f9c]${l}[/color][/size]`));
  } else if (e.rollLine) {
    lines.push(`[size=1][color=#8b8f9c]${e.rollLine}[/color][/size]`);
  }
  if (e.resultLine) {
    const color = e.cls === 'heal' ? '#2e7d4f' : (e.cls === 'dmg' ? '#b0362b' : null);
    lines.push(color ? `[b][color=${color}]${e.resultLine}[/color][/b]` : `[b]${e.resultLine}[/b]`);
  }
  (e.infoLines || []).forEach(l => lines.push(`[i]${l}[/i]`));
  (e.inventoryLines || []).forEach(l => lines.push(`[i][color=${INVENTORY_COLOR}]${l}[/color][/i]`));
  (e.changeLines || []).forEach(l => lines.push(`[i][color=${CHANGE_COLOR}]${l}[/color][/i]`));
  if (e.note) lines.push(`[i]${e.note}[/i]`);
  return lines.join('\n');
}

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  fallbackCopy(text);
  return Promise.resolve();
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch (e) { /* no-op */ }
  document.body.removeChild(ta);
}

function renderLedger() {
  const body = document.getElementById('ledger-body');
  if (!state.log.length) {
    body.innerHTML = '<div class="empty-state">Rolls you make will appear here, most recent first. Click any entry\'s "Copy for forum" button to grab a BBCode version for XenForo.</div>';
    return;
  }
  body.innerHTML = '';
  // column-reverse container + natural order => append in order, newest ends up on top visually
  state.log.forEach(e => {
    const div = document.createElement('div');
    div.className = 'ledger-entry ' + e.cls;
    div.innerHTML = `
      <div class="ledger-top">
        <span class="ledger-title">${escapeHtml(e.title)}</span>
        <span class="ledger-turn">#${e.turn} · ${e.ts.toLocaleTimeString()}</span>
      </div>
      ${e.rollLines ? e.rollLines.map(l => `<div class="ledger-roll">${escapeHtml(l)}</div>`).join('') : (e.rollLine ? `<div class="ledger-roll">${escapeHtml(e.rollLine)}</div>` : '')}
      ${e.resultLine ? `<div class="ledger-result ${e.cls}">${escapeHtml(e.resultLine)}</div>` : ''}
      ${e.infoLines && e.infoLines.length ? `<div class="ledger-info">${e.infoLines.map(l => escapeHtml(l)).join('<br>')}</div>` : ''}
      ${(e.inventoryLines || []).map(l => `<div class="ledger-transform">${escapeHtml(l)}</div>`).join('')}
      ${(e.changeLines || []).map(l => `<div class="ledger-change">${escapeHtml(l)}</div>`).join('')}
      ${e.note ? `<div class="ledger-note">${escapeHtml(e.note)}</div>` : ''}
      <div class="ledger-actions">
        <button class="copy-btn" type="button" data-id="${e.id}">Copy for forum</button>
      </div>
      <pre class="bbcode-preview"><button class="preview-close" type="button" title="Hide">×</button></pre>
    `;
    body.appendChild(div);
  });
}

document.getElementById('ledger-body').addEventListener('click', (ev) => {
  const closeBtn = ev.target.closest('.preview-close');
  if (closeBtn) {
    closeBtn.closest('.bbcode-preview').classList.remove('show');
    return;
  }
  const btn = ev.target.closest('.copy-btn');
  if (!btn) return;
  const id = Number(btn.dataset.id);
  const entry = state.log.find(x => x.id === id);
  if (!entry) return;
  const text = toBBCode(entry);
  copyText(text);
  const entryEl = btn.closest('.ledger-entry');
  const preview = entryEl.querySelector('.bbcode-preview');
  preview.textContent = text;
  const closeEl = document.createElement('button');
  closeEl.className = 'preview-close';
  closeEl.type = 'button';
  closeEl.title = 'Hide';
  closeEl.textContent = '×';
  preview.appendChild(closeEl);
  preview.classList.add('show');
  const original = btn.textContent;
  btn.textContent = 'Copied!';
  btn.classList.add('copied');
  clearTimeout(btn._resetTimer);
  btn._resetTimer = setTimeout(() => {
    btn.textContent = original;
    btn.classList.remove('copied');
  }, 1400);
});

// ---------- Utility ----------
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}
function escapeAttr(s) { return escapeHtml(s); }

// ---------- Init ----------
rebuildItemGrantedActionNames();
renderTypeTabs();
renderActionList();
renderActionDetail();
renderRoster();
renderDetail();
renderLedger();
