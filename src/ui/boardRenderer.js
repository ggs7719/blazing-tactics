import { TERRAIN } from '../data/maps.js';
import { getAllEnemyIntentTiles, getSkillTargetPositions } from '../engine/battleState.js';
import { getFireSpreadPreviewTiles, getThreatenedStructures } from '../engine/fire.js';
import {
  getAttackableTargets,
  getReachableTiles,
  getUnitAt,
  isWithinAttackRange
} from '../engine/pathfinding.js';
import {
  getAssetUrl,
  getTerrainAssetFile,
  getUnitSpriteFile,
  isAssetAvailable,
  markAssetFailed
} from './assets.js';

const TERRAIN_FALLBACK_ICON = {
  [TERRAIN.FOREST]: '🌲',
  [TERRAIN.RIVER]: '〰',
  [TERRAIN.MOUNTAIN]: '⛰',
  [TERRAIN.WALL]: '🧱',
  [TERRAIN.ALTAR]: '⛩',
  [TERRAIN.BUILDING]: '🏠',
  [TERRAIN.SCORCHED]: '·'
};

export function renderBoard(container, state, onTileClick, options = {}) {
  const {
    activeEnemyId = null,
    unitActions = {},
    hideMovePreview = false,
    deployMode = false,
    deploySelectedHeroId = null
  } = options;

  container.innerHTML = '';
  const grid = document.createElement('div');
  grid.className = 'board-grid';

  const selectedHero = state.heroes.find((h) => h.id === state.selectedHeroId && h.alive);
  const reachableSet = new Set();
  const attackRangeSet = new Set();
  const attackableSet = new Set();
  const skillRangeSet = new Set();
  const skillTargetSet = new Set();
  const isSkillMode = Boolean(selectedHero && state.actionMode === 'skill' && !selectedHero.hasActed);

  if (!deployMode && !state.result && selectedHero && state.phase === 'PLAYER_TURN' && !hideMovePreview) {
    if (!selectedHero.hasMoved) {
      for (const p of getReachableTiles(state, selectedHero)) {
        reachableSet.add(`${p.x},${p.y}`);
      }
    }
    if (!selectedHero.hasActed) {
      if (state.actionMode === 'skill') {
        if (selectedHero.skill) {
          for (let ty = 1; ty <= state.map.height; ty++) {
            for (let tx = 1; tx <= state.map.width; tx++) {
              if (isWithinAttackRange(selectedHero.skill, selectedHero, { x: tx, y: ty })) {
                skillRangeSet.add(`${tx},${ty}`);
              }
            }
          }
        }
        for (const p of getSkillTargetPositions(state, selectedHero)) {
          skillTargetSet.add(`${p.x},${p.y}`);
        }
      } else {
        for (let ty = 1; ty <= state.map.height; ty++) {
          for (let tx = 1; tx <= state.map.width; tx++) {
            if (isWithinAttackRange(selectedHero.attack, selectedHero, { x: tx, y: ty })) {
              attackRangeSet.add(`${tx},${ty}`);
            }
          }
        }
        for (const t of getAttackableTargets(state, selectedHero)) {
          attackableSet.add(`${t.x},${t.y}`);
        }
      }
    }
  }

  // 敵人意圖紅格（戰鬥結束後清除）
  const intentMap = new Map();
  if (!deployMode && !state.result) {
    for (const it of getAllEnemyIntentTiles(state)) {
      const key = `${it.x},${it.y}`;
      if (!intentMap.has(key)) intentMap.set(key, []);
      intentMap.get(key).push(it);
    }
  }

  // 火焰蔓延預告與受威脅建築（即時更新，規格書 4.5）
  const spreadSet = new Set(getFireSpreadPreviewTiles(state).map((p) => `${p.x},${p.y}`));
  const threatenedSet = new Set(getThreatenedStructures(state).map((s) => `${s.x},${s.y}`));

  // 攻擊／技能預覽：目標傷害、擊殺特效、AOE、推擠落點與新紅格
  const preview = state.pendingPreview;
  const targetPreviewKey = preview ? `${preview.targetPos.x},${preview.targetPos.y}` : null;
  const aoeSet = new Set((preview?.aoeTiles ?? []).map((p) => `${p.x},${p.y}`));
  const pushLandingKey =
    preview?.pushSim && !preview.lethalByAttack ? `${preview.pushSim.to.x},${preview.pushSim.to.y}` : null;
  const pushHasCollision = Boolean(!preview?.lethalByAttack && preview?.pushSim?.collision);
  const blockerCollisionKey =
    !preview?.lethalByAttack && preview?.pushSim?.collision?.type === 'unit'
      ? `${preview.pushSim.collision.x},${preview.pushSim.collision.y}`
      : null;
  const newIntentSet = new Set(
    (preview?.newEnemyIntentTiles ?? []).map((t) => `${t.x},${t.y}`)
  );

  // 增援提前一回合標示（規格書 2.3）
  const arrivingNext = (state.pendingReinforcements ?? []).filter((r) => r.turn === state.turn + 1);
  const spawnSet = new Set(
    arrivingNext
      .map((r) => state.map.spawnPositions[r.spawnIndex ?? 0] ?? state.map.spawnPositions[0])
      .filter(Boolean)
      .map((p) => `${p.x},${p.y}`)
  );

  const deploySet = new Set(
    deployMode ? state.map.deployPositions.map((p) => `${p.x},${p.y}`) : []
  );

  for (let y = 1; y <= state.map.height; y++) {
    for (let x = 1; x <= state.map.width; x++) {
      const tile = state.map.tiles[y - 1][x - 1];
      const key = `${x},${y}`;
      const el = document.createElement('div');
      el.className = `tile tile-${tile.terrain}`;
      el.dataset.x = String(x);
      el.dataset.y = String(y);

      if (deploySet.has(key)) el.classList.add('is-deploy-zone');

      const isReach = reachableSet.has(key);
      const isAtkRange = attackRangeSet.has(key);
      if (isSkillMode) {
        if (isReach) el.classList.add('is-reachable-dim');
        if (skillRangeSet.has(key)) el.classList.add('is-skill-range');
      } else if (isReach && isAtkRange) {
        el.classList.add('is-move-and-attack');
      } else {
        if (isReach) el.classList.add('is-reachable');
        if (isAtkRange) el.classList.add('is-attack-range');
      }
      if (attackableSet.has(key)) el.classList.add('is-attackable');
      if (skillTargetSet.has(key) || aoeSet.has(key)) el.classList.add('is-skill-target');
      if (
        (selectedHero && selectedHero.x === x && selectedHero.y === y) ||
        (deployMode && deploySelectedHeroId && getUnitAt(state, x, y)?.id === deploySelectedHeroId)
      ) {
        el.classList.add('is-selected');
      }

      // 1. 地形底圖
      const terrainFile = getTerrainAssetFile(tile.terrain);
      if (isAssetAvailable(terrainFile)) {
        const bgImg = document.createElement('img');
        bgImg.className = 'tile-bg';
        bgImg.src = getAssetUrl(terrainFile);
        bgImg.alt = '';
        bgImg.draggable = false;
        bgImg.onerror = () => {
          markAssetFailed(terrainFile);
          bgImg.remove();
        };
        el.appendChild(bgImg);
      } else if (TERRAIN_FALLBACK_ICON[tile.terrain]) {
        const tIcon = document.createElement('span');
        tIcon.className = 'tile-terrain-tag';
        tIcon.textContent = TERRAIN_FALLBACK_ICON[tile.terrain];
        el.appendChild(tIcon);
      }

      // 1.5 火焰燃燒格（動態火焰＋剩餘結算次數，區分森林與平地）
      if (tile.burningTicks > 0) {
        const isForestFire = tile.terrain === TERRAIN.FOREST;
        el.classList.add('tile-burning', isForestFire ? 'burn-forest' : 'burn-plain');
        const flameLayer = document.createElement('div');
        flameLayer.className = 'fire-flames';
        flameLayer.innerHTML = `
          <span class="flame-tongue f1"></span>
          <span class="flame-tongue f2"></span>
          ${isForestFire ? '<span class="flame-tongue f3"></span>' : ''}
        `;
        el.appendChild(flameLayer);

        const burnBadge = document.createElement('span');
        burnBadge.className = 'burn-ticks-badge';
        burnBadge.textContent = `🔥${tile.burningTicks}`;
        el.appendChild(burnBadge);
      }

      // 1.6 火焰蔓延預告（下回合將點燃的森林格）
      if (spreadSet.has(key)) {
        el.classList.add('is-spread-preview');
        const spTag = document.createElement('span');
        spTag.className = 'spread-tag';
        spTag.textContent = '🔥蔓延';
        el.appendChild(spTag);
      }

      // 1.7 建築／祭壇相鄰起火警告
      if (threatenedSet.has(key)) {
        el.classList.add('is-structure-threatened');
        const warn = document.createElement('span');
        warn.className = 'struct-fire-warn';
        warn.textContent = '⚠火脅';
        el.appendChild(warn);
      }

      // 2. 敵人意圖紅格＋來源編號＋傷害數字
      const intents = intentMap.get(key);
      if (intents && intents.length > 0) {
        el.classList.add('has-intent');
        const totalDmg = intents.reduce((s, item) => s + item.damage, 0);
        const structHits = intents.filter((item) => item.hitsStructure).length;
        const orderTags = intents.map((item) => `#${item.intentOrder}`).join('');
        const badge = document.createElement('span');
        badge.className = `intent-badge ${structHits > 0 ? 'intent-warn' : ''}`;
        badge.textContent = structHits > 0 ? `${orderTags} 護-${structHits}` : `${orderTags} ⚔${totalDmg}`;
        el.appendChild(badge);
      }

      // 3. 目標傷害／擊殺預覽、推擠落點與新紅格預覽
      if (targetPreviewKey === key && preview && preview.damage > 0) {
        if (preview.targetWillDie) el.classList.add('is-lethal-target');
        const dmgTag = document.createElement('span');
        dmgTag.className = `preview-dmg-tag ${preview.targetWillDie ? 'is-lethal' : ''}`;
        dmgTag.textContent = preview.targetWillDie
          ? `⚔-${preview.damage} 💀擊殺`
          : `⚔-${preview.damage}`;
        el.appendChild(dmgTag);
      }

      if (pushLandingKey === key && preview?.pushSim) {
        el.classList.add(pushHasCollision ? 'is-push-collision' : 'is-push-landing');
        const tag = document.createElement('span');
        tag.className = 'preview-tag';
        const targetColDmg = preview.pushSim.collisionDamages
          .filter((d) => d.unitId === preview.targetId)
          .reduce((s, d) => s + d.amount, 0);
        tag.textContent = pushHasCollision ? `💥撞-${targetColDmg}` : '落點';
        el.appendChild(tag);
      }

      if (blockerCollisionKey === key && preview?.pushSim) {
        el.classList.add('is-push-collision');
        const tag = document.createElement('span');
        tag.className = 'preview-tag';
        tag.textContent = '💥撞-1';
        el.appendChild(tag);
      }

      if (newIntentSet.has(key)) {
        el.classList.add('is-new-intent');
        const tag = document.createElement('span');
        tag.className = 'preview-tag';
        tag.textContent = '新紅格';
        el.appendChild(tag);
      }

      if (spawnSet.has(key)) {
        el.classList.add('is-reinforce-spawn');
        const sp = document.createElement('span');
        sp.className = 'reinforce-tag';
        sp.textContent = '⬇增援';
        el.appendChild(sp);
      }

      // 4. 單位精靈圖
      const unit = getUnitAt(state, x, y);
      if (unit) {
        const action = unitActions[unit.id] ?? 'idle';
        const spriteFile = getUnitSpriteFile(unit.defId, action);
        const slot = document.createElement('div');
        const isHero = unit.faction === 'hero';
        const actingCls = unit.id === activeEnemyId ? 'is-acting' : '';
        const isDone = isHero && unit.hasMoved && unit.hasActed;
        const actedCls = isDone ? 'acted' : '';
        slot.className = `unit-slot ${isHero ? 'is-hero' : 'is-enemy'} ${actingCls} ${actedCls}`;

        const aura = document.createElement('div');
        let auraCls = 'aura-enemy';
        if (isHero) {
          if (isDone) auraCls = 'aura-done';
          else if (unit.hasMoved && !unit.hasActed) auraCls = 'aura-hero-moved';
          else if (!unit.hasMoved && unit.hasActed) auraCls = 'aura-hero-attacked';
          else auraCls = 'aura-hero';
        }
        aura.className = `unit-aura ${auraCls}`;
        slot.appendChild(aura);

        if (isAssetAvailable(spriteFile)) {
          const img = document.createElement('img');
          img.className = 'unit-sprite';
          img.src = getAssetUrl(spriteFile);
          img.alt = unit.name;
          img.draggable = false;
          img.onerror = () => {
            markAssetFailed(spriteFile);
            img.remove();
            slot.appendChild(createFallbackToken(unit));
          };
          slot.appendChild(img);
        } else {
          slot.appendChild(createFallbackToken(unit));
        }

        const hpPill = document.createElement('div');
        hpPill.className = `unit-hp-pill ${isHero ? 'hp-hero' : 'hp-enemy'}`;
        const pct = Math.max(0, Math.round((unit.hp / unit.maxHp) * 100));
        hpPill.innerHTML = `
          <span class="hp-fill" style="width:${pct}%"></span>
          <span class="hp-num">${unit.hp}</span>
        `;
        slot.appendChild(hpPill);

        if (unit.burningTicks > 0) {
          const uBurn = document.createElement('span');
          uBurn.className = 'unit-burn-tag';
          uBurn.textContent = tile.burningTicks > 0 ? `身🔥${unit.burningTicks}` : `🔥${unit.burningTicks}`;
          slot.appendChild(uBurn);
        }

        if (isHero && !isDone && !deployMode) {
          if (unit.hasMoved && !unit.hasActed) {
            const st = document.createElement('span');
            st.className = 'hero-state-tag st-moved';
            st.textContent = '待攻';
            slot.appendChild(st);
          } else if (!unit.hasMoved && unit.hasActed) {
            const st = document.createElement('span');
            st.className = 'hero-state-tag st-attacked';
            st.textContent = '可移';
            slot.appendChild(st);
          }
        }

        if (!isHero) {
          const order = document.createElement('span');
          order.className = 'unit-order';
          order.textContent = String(unit.intentOrder);
          slot.appendChild(order);
        }

        el.appendChild(slot);
      }

      el.addEventListener('click', () => onTileClick(x, y));
      grid.appendChild(el);
    }
  }

  container.appendChild(grid);
}

function createFallbackToken(unit) {
  const token = document.createElement('div');
  const factionCls = unit.faction === 'hero' ? 'unit-hero' : 'unit-enemy';
  token.className = `unit-token ${factionCls}`;
  token.style.background = unit.color;
  token.textContent = unit.shortLabel;
  return token;
}

/**
 * 在棋盤格上播放傷害／撞擊／火焰／滅火／焦土／守護值減少的動態效果
 */
export function playBoardEffects(container, events = []) {
  for (const ev of events) {
    const tileEl = container.querySelector(`.tile[data-x="${ev.x}"][data-y="${ev.y}"]`);
    if (!tileEl) continue;

    if (
      ev.type === 'damage' ||
      ev.type === 'fire_damage' ||
      ev.type === 'collision' ||
      ev.type === 'guardian' ||
      ev.type === 'fire_guardian'
    ) {
      tileEl.classList.remove('fx-hit-shake');
      void tileEl.offsetWidth;
      tileEl.classList.add('fx-hit-shake');

      const pop = document.createElement('span');
      const isFire = ev.type === 'fire_damage' || ev.type === 'fire_guardian';
      pop.className = `fx-dmg-pop ${
        ev.type === 'guardian' || ev.type === 'fire_guardian' ? 'fx-guardian' : ''
      } ${isFire ? 'fx-fire-pop' : ''}`;
      if (ev.type === 'guardian' || ev.type === 'fire_guardian') pop.textContent = `護-${ev.amount}`;
      else if (ev.type === 'collision') pop.textContent = `撞-${ev.amount}`;
      else if (ev.type === 'fire_damage') pop.textContent = `🔥-${ev.amount}`;
      else pop.textContent = `-${ev.amount}`;

      tileEl.appendChild(pop);
      setTimeout(() => pop.remove(), 850);
    } else if (ev.type === 'ignite' || ev.type === 'fire_spread') {
      const burst = document.createElement('div');
      burst.className = 'fx-ignite-ring';
      tileEl.appendChild(burst);
      setTimeout(() => burst.remove(), 650);
    } else if (ev.type === 'extinguish') {
      const splash = document.createElement('div');
      splash.className = 'fx-extinguish-ring';
      splash.textContent = '💧';
      tileEl.appendChild(splash);
      setTimeout(() => splash.remove(), 700);
    } else if (ev.type === 'tile_scorched') {
      tileEl.classList.add('fx-scorched-flash');
      setTimeout(() => tileEl.classList.remove('fx-scorched-flash'), 700);
    }
  }
}
