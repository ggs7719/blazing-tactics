import { TERRAIN, TERRAIN_INFO } from '../data/maps.js';
import { DIRECTIONS } from './combatMath.js';
import { getTile, getUnitAt } from './pathfinding.js';

/**
 * 點燃指定座標（僅可燃格有效，規格書 4.2 / 4.3）
 */
export function igniteTile(state, x, y) {
  const tile = getTile(state, x, y);
  if (!tile) return false;
  const info = TERRAIN_INFO[tile.terrain];
  if (!info?.flammable) return false;

  tile.burningTicks = Math.max(tile.burningTicks, info.burnTicks);
  const occupant = getUnitAt(state, x, y);
  if (occupant) {
    occupant.burningTicks = 2;
  }
  return true;
}

/**
 * 熄滅指定座標的火焰並解除該格單位的燃燒狀態（規格書 4.4）
 */
export function extinguishTile(state, x, y) {
  const tile = getTile(state, x, y);
  if (!tile) return false;
  const hadFire = tile.burningTicks > 0;
  tile.burningTicks = 0;

  const occupant = getUnitAt(state, x, y);
  let clearedUnit = false;
  if (occupant && occupant.burningTicks > 0) {
    occupant.burningTicks = 0;
    clearedUnit = true;
  }
  return hadFire || clearedUnit;
}

/**
 * 計算下回合火焰蔓延預告格（相鄰燃燒格的森林格，規格書 4.5）
 */
export function getFireSpreadPreviewTiles(state) {
  const result = [];
  const seen = new Set();

  for (let y = 1; y <= state.map.height; y++) {
    for (let x = 1; x <= state.map.width; x++) {
      const tile = getTile(state, x, y);
      if (!tile || tile.burningTicks <= 0) continue;

      for (const d of DIRECTIONS) {
        const nx = x + d.dx;
        const ny = y + d.dy;
        const key = `${nx},${ny}`;
        if (seen.has(key)) continue;
        const adj = getTile(state, nx, ny);
        if (adj && adj.terrain === TERRAIN.FOREST && adj.burningTicks === 0) {
          seen.add(key);
          result.push({ x: nx, y: ny });
        }
      }
    }
  }
  return result;
}

/**
 * 取得相鄰格仍在燃燒的祭壇／建築清單（供守護值威脅提示，規格書 4.5）
 */
export function getThreatenedStructures(state) {
  const threatened = [];
  for (const st of state.map.structures) {
    const burningAdj = DIRECTIONS.some((d) => {
      const t = getTile(state, st.x + d.dx, st.y + d.dy);
      return t && t.burningTicks > 0;
    });
    if (burningAdj) {
      threatened.push(st);
    }
  }
  return threatened;
}

/**
 * 火焰結算步驟 1：燃燒傷害（單位最多受 1 點，不疊加；燃燒狀態 -1）
 */
export function stepFireBurnDamage(state, applyDamageFn) {
  const events = [];
  const allUnits = [...state.heroes, ...state.enemies].filter((u) => u.alive);

  for (const unit of allUnits) {
    const tile = getTile(state, unit.x, unit.y);
    const onBurningTile = (tile?.burningTicks ?? 0) > 0;
    const hasBurningStatus = unit.burningTicks > 0;

    if (onBurningTile || hasBurningStatus) {
      applyDamageFn(state, unit.id, 1);
      events.push({ type: 'fire_damage', x: unit.x, y: unit.y, amount: 1, unitId: unit.id });
      state.logs.push(`${unit.name} 受火焰燃燒 1 點傷害`);
    }
    if (unit.burningTicks > 0) {
      unit.burningTicks = Math.max(0, unit.burningTicks - 1);
    }
  }
  return events;
}

/**
 * 火焰結算步驟 2：守護值檢查（任一祭壇或建築相鄰格燃燒，守護值 -1，每回合最多 -1）
 */
export function stepFireGuardianCheck(state) {
  const threatened = getThreatenedStructures(state);
  if (threatened.length === 0) return [];

  state.guardian = Math.max(0, state.guardian - 1);
  const first = threatened[0];
  state.logs.push(`${first.name}周圍燃燒，守護值 -1（剩餘 ${state.guardian}）`);
  return [{ type: 'fire_guardian', x: first.x, y: first.y, amount: 1, structures: threatened }];
}

/**
 * 火焰結算步驟 3：蔓延（每個燃燒格點燃相鄰森林格；新點燃者不在同次繼續蔓延）
 * 回傳新點燃格清單（供步驟 4 排除）
 */
export function stepFireSpread(state) {
  const toIgnite = getFireSpreadPreviewTiles(state);
  const newlyIgnitedKeys = new Set();
  const events = [];

  for (const pos of toIgnite) {
    const key = `${pos.x},${pos.y}`;
    if (igniteTile(state, pos.x, pos.y)) {
      newlyIgnitedKeys.add(key);
      events.push({ type: 'fire_spread', x: pos.x, y: pos.y });
    }
  }
  if (events.length > 0) {
    state.logs.push(`火焰蔓延至 ${events.length} 格森林！`);
  }
  return { events, newlyIgnitedKeys };
}

/**
 * 火焰結算步驟 4：熄滅（原有燃燒格剩餘次數 -1；歸零森林變焦土、平地恢復）
 */
export function stepFireExtinguish(state, newlyIgnitedKeys = new Set()) {
  const events = [];
  for (let y = 1; y <= state.map.height; y++) {
    for (let x = 1; x <= state.map.width; x++) {
      if (newlyIgnitedKeys.has(`${x},${y}`)) continue;
      const tile = getTile(state, x, y);
      if (!tile || tile.burningTicks <= 0) continue;

      tile.burningTicks -= 1;
      if (tile.burningTicks === 0) {
        if (tile.terrain === TERRAIN.FOREST) {
          tile.terrain = TERRAIN.SCORCHED;
          events.push({ type: 'tile_scorched', x, y });
        } else {
          events.push({ type: 'fire_out', x, y });
        }
      }
    }
  }
  return events;
}

/**
 * 同步執行完整四步驟火焰結算（供測試與同步流程使用）
 */
export function resolveFirePhaseSync(state, applyDamageFn, checkOutcomeFn) {
  const dmgEvents = stepFireBurnDamage(state, applyDamageFn);
  if (checkOutcomeFn(state)) return { dmgEvents, guardianEvents: [], spreadEvents: [], extEvents: [] };

  const guardianEvents = stepFireGuardianCheck(state);
  if (checkOutcomeFn(state)) return { dmgEvents, guardianEvents, spreadEvents: [], extEvents: [] };

  const { events: spreadEvents, newlyIgnitedKeys } = stepFireSpread(state);
  const extEvents = stepFireExtinguish(state, newlyIgnitedKeys);
  return { dmgEvents, guardianEvents, spreadEvents, extEvents };
}
