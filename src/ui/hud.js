import { ALL_HERO_IDS, HERO_DEFS } from '../data/heroes.js';
import { TERRAIN, TERRAIN_INFO } from '../data/maps.js';
import { getEnemyLockedAttackTiles } from '../engine/enemyAi.js';
import { getTile } from '../engine/pathfinding.js';
import {
  getAssetUrl,
  getPortraitFile,
  getUnitSpriteFile,
  isAssetAvailable
} from './assets.js';

const PHASE_LABEL = {
  ENEMY_INTENT: '敵人意圖階段',
  PLAYER_TURN: '玩家階段',
  ENEMY_EXECUTE: '敵人執行階段',
  BATTLE_OVER: '戰鬥結束'
};

export function renderTopBar(container, state, options = {}) {
  const {
    activeEnemyName = null,
    cutinEnabled = true,
    isFullscreen = false,
    onToggleCutin = null,
    onToggleFullscreen = null,
    onOpenHelp = null,
    onOpenRoster = null,
    onOpenMobileMenu = null
  } = options;
  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'iAc 0.1.14 v15';
  const buildSerial = typeof __BUILD_SERIAL__ !== 'undefined' ? __BUILD_SERIAL__ : '';
  const phaseText = activeEnemyName
    ? `敵人執行（${activeEnemyName} 行動中）`
    : PHASE_LABEL[state.phase] ?? state.phase;

  container.innerHTML = `
    <div class="top-bar-row">
      <div class="stage-title">${state.stage.name} <span class="badge badge-version desktop-only">${appVersion} ${buildSerial}</span></div>
      <div class="badges">
        <span class="badge">第 ${state.turn}/${state.stage.turnLimit} 回合</span>
        <span class="badge badge-phase">${phaseText}</span>
        <span class="badge badge-guardian">守護 ${state.guardian}/${state.guardianMax}</span>
        <button class="badge badge-btn desktop-only" id="btn-open-roster">更換出戰</button>
        <button class="badge badge-btn desktop-only" id="btn-fullscreen">${isFullscreen ? '退出全螢幕' : '全螢幕'}</button>
        <button class="badge badge-btn desktop-only" id="btn-toggle-cutin" title="切換面對面戰鬥畫面">
          戰鬥特寫：${cutinEnabled ? '開' : '關'}
        </button>
        <button class="badge badge-btn badge-help desktop-only" id="btn-open-help">戰鬥說明</button>
        <button class="badge badge-btn mobile-only" id="btn-mobile-menu">≡ 選單</button>
      </div>
    </div>
    <div class="mission-text">
      任務：${state.stage.missionText}（註：場上現存敵人全部擊倒即立刻勝利，無須等待第 3 回合增援。）
    </div>
  `;

  if (onToggleCutin) {
    container.querySelector('#btn-toggle-cutin')?.addEventListener('click', onToggleCutin);
  }
  if (onToggleFullscreen) {
    container.querySelector('#btn-fullscreen')?.addEventListener('click', onToggleFullscreen);
  }
  if (onOpenHelp) {
    container.querySelector('#btn-open-help')?.addEventListener('click', onOpenHelp);
  }
  if (onOpenRoster) {
    container.querySelector('#btn-open-roster')?.addEventListener('click', onOpenRoster);
  }
  if (onOpenMobileMenu) {
    container.querySelector('#btn-mobile-menu')?.addEventListener('click', onOpenMobileMenu);
  }
}

export function renderMobileMenuModal(container, isOpen, options = {}) {
  if (!isOpen) {
    container.innerHTML = '';
    container.classList.remove('is-open');
    return;
  }

  const {
    cutinEnabled = true,
    isFullscreen = false,
    onClose,
    onOpenRoster,
    onToggleFullscreen,
    onToggleCutin,
    onOpenHelp
  } = options;
  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'iAc 0.1.14 v15';
  const buildSerial = typeof __BUILD_SERIAL__ !== 'undefined' ? __BUILD_SERIAL__ : '';

  container.classList.add('is-open');
  container.innerHTML = `
    <div class="help-card" role="dialog" aria-label="遊戲選單">
      <div class="help-header">
        <span class="help-title">遊戲選單（${appVersion} ${buildSerial}）</span>
        <button class="btn" id="btn-close-mobile-menu">關閉</button>
      </div>
      <div class="mobile-menu-grid">
        <button class="btn" id="mm-roster">更換出戰英雄</button>
        <button class="btn" id="mm-fullscreen">${isFullscreen ? '退出全螢幕' : '進入全螢幕'}</button>
        <button class="btn" id="mm-cutin">戰鬥特寫：${cutinEnabled ? '開' : '關'}</button>
        <button class="btn btn-accent" id="mm-help">戰鬥說明</button>
      </div>
    </div>
  `;

  container.querySelector('#btn-close-mobile-menu')?.addEventListener('click', onClose);
  container.querySelector('#mm-roster')?.addEventListener('click', () => { onClose?.(); onOpenRoster?.(); });
  container.querySelector('#mm-fullscreen')?.addEventListener('click', () => { onClose?.(); onToggleFullscreen?.(); });
  container.querySelector('#mm-cutin')?.addEventListener('click', () => { onToggleCutin?.(); onClose?.(); });
  container.querySelector('#mm-help')?.addEventListener('click', () => { onClose?.(); onOpenHelp?.(); });
  container.onclick = (e) => {
    if (e.target === container) onClose?.();
  };
}

/**
 * 開戰前 4 選 3 置中放大選角視窗（選中＝attack 圖、未選中＝idle 圖）
 */
export function renderPreBattleModal(container, isOpen, selectedHeroIds, onToggleHero, onStartBattle) {
  if (!isOpen) {
    container.innerHTML = '';
    container.classList.remove('is-open');
    return;
  }

  container.classList.add('is-open');
  const cardsHtml = ALL_HERO_IDS.map((id) => {
    const def = HERO_DEFS[id];
    const active = selectedHeroIds.includes(id);
    const spriteFile = getUnitSpriteFile(id, active ? 'attack' : 'idle');
    const spriteHtml = isAssetAvailable(spriteFile)
      ? `<img class="prebattle-sprite" src="${getAssetUrl(spriteFile)}" alt="${def.name}" />`
      : `<div class="prebattle-fallback" style="background:${def.color}">${def.shortLabel}</div>`;

    return `
      <button class="prebattle-hero-card ${active ? 'active' : ''}" data-hero-id="${id}">
        <div class="prebattle-badge">${active ? '✓ 已出戰' : '點擊選擇'}</div>
        <div class="prebattle-sprite-wrap">${spriteHtml}</div>
        <div class="prebattle-name">${def.name}（${def.weaponLabel}）</div>
        <div class="prebattle-stats">HP ${def.maxHp}｜移動 ${def.move}</div>
        <div class="prebattle-skill">${def.attack.name}（射程 ${def.attack.minRange}-${def.attack.maxRange}、傷 ${def.attack.damage}）</div>
      </button>
    `;
  }).join('');

  container.innerHTML = `
    <div class="prebattle-card" role="dialog" aria-label="選擇出戰英雄">
      <div class="prebattle-title">⚔ 選擇出戰英雄（請選 3 位，目前已選 ${selectedHeroIds.length}/3）</div>
      <div class="prebattle-grid">${cardsHtml}</div>
      <div class="prebattle-actions">
        <button class="btn btn-primary prebattle-start-btn" id="btn-start-battle" ${
          selectedHeroIds.length !== 3 ? 'disabled' : ''
        }>開始戰鬥（${selectedHeroIds.length}/3）</button>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-hero-id]').forEach((btn) => {
    btn.addEventListener('click', () => onToggleHero(btn.dataset.heroId));
  });
  container.querySelector('#btn-start-battle')?.addEventListener('click', onStartBattle);
}

export function renderHud(container, state, handlers) {
  const selectedHero = state.heroes.find((h) => h.id === state.selectedHeroId && h.alive);
  const preview = state.pendingPreview;

  let bannerHtml = '';
  if (state.result) {
    const cls = state.result.status === 'victory' ? 'outcome-victory' : 'outcome-defeat';
    bannerHtml = `<div class="outcome-banner ${cls}">${state.result.reason}</div>`;
  }

  let previewHtml = '';
  if (preview) {
    const attacker = state.heroes.find((h) => h.id === preview.attackerId);
    const target = state.enemies.find((e) => e.id === preview.targetId);
    const triText =
      preview.triangle.advantage === 'advantage'
        ? '武器克制 +1 傷 / +1 推擠'
        : preview.triangle.advantage === 'disadvantage'
        ? '被克制 -1 傷'
        : '無武器克制';
    const coverText = preview.forestCoverMod < 0 ? '｜森林掩護 -1 傷' : '';
    const pushText =
      preview.pushDistance > 0 && preview.pushSim
        ? `推擠 ${preview.pushDir.label} ${preview.pushDistance} 格 → 落點 (${preview.pushSim.to.x},${preview.pushSim.to.y})${
            preview.pushSim.collision ? '（撞擊 +1 傷）' : ''
          }`
        : '無推擠';
    const newRedText =
      preview.newEnemyIntentTiles.length > 0
        ? `｜推擠後新紅格：(${preview.newEnemyIntentTiles[0].x},${preview.newEnemyIntentTiles[0].y})`
        : preview.targetWillDie
        ? '｜目標將被擊倒，意圖移除'
        : '';

    const targetColDmg = preview.pushSim
      ? preview.pushSim.collisionDamages
          .filter((d) => d.unitId === preview.targetId)
          .reduce((s, d) => s + d.amount, 0)
      : 0;
    const lethalText = preview.targetWillDie ? ' <span class="lethal-badge">💀 可擊殺目標</span>' : '';

    previewHtml = `
      <div class="preview-box">
        <div class="preview-title">攻擊預覽：${attacker.name}「${attacker.attack.name}」→ ${target.name}${lethalText}</div>
        <div class="preview-details">
          攻擊傷害：<b>${preview.damage}</b>（${triText}${coverText}）｜撞擊傷害：<b>${targetColDmg}</b><br/>
          ${pushText}${newRedText}
        </div>
        <div class="action-row">
          <button class="btn btn-danger" id="btn-confirm-attack">確認執行攻擊</button>
          <button class="btn" id="btn-cancel-preview">取消預覽</button>
        </div>
      </div>
    `;
  }

  const cardsHtml = state.heroes
    .map((h) => {
      const sel = h.id === state.selectedHeroId ? 'selected' : '';
      const dead = !h.alive ? 'dead' : '';
      let stateCls = 'st-ready';
      let statusText = '未移動';
      if (!h.alive) {
        stateCls = 'st-done';
        statusText = '已倒下';
      } else if (h.hasMoved && h.hasActed) {
        stateCls = 'st-done';
        statusText = '已移動已攻擊';
      } else if (h.hasMoved && !h.hasActed) {
        stateCls = 'st-moved';
        statusText = '已移動未攻擊';
      } else if (!h.hasMoved && h.hasActed) {
        stateCls = 'st-attacked';
        statusText = '已攻擊未移動';
      }

      const pFile = getPortraitFile(h.defId);
      const portraitHtml = isAssetAvailable(pFile)
        ? `<img class="hero-card-portrait" src="${getAssetUrl(pFile)}" alt="${h.name}" />`
        : `<div class="hero-card-portrait-fallback" style="background:${h.color}">${h.shortLabel}</div>`;

      return `
        <button class="hero-card ${sel} ${dead} ${stateCls}" data-select-hero="${h.id}" ${!h.alive ? 'disabled' : ''}>
          <div class="hero-card-top">
            ${portraitHtml}
            <div class="hero-card-info">
              <div class="hero-card-name">${h.name}（${h.weaponLabel}）</div>
              <div class="hero-card-meta">HP ${h.hp}/${h.maxHp}｜移 ${h.move}</div>
            </div>
          </div>
          <div class="hero-card-meta">${h.attack.name}（射程 ${h.attack.minRange}-${h.attack.maxRange}）</div>
          <div class="status-pill ${stateCls}">${statusText}</div>
        </button>
      `;
    })
    .join('');

  const inspectedUnit =
    state.heroes.find((h) => h.id === handlers.inspectedUnitId && h.alive) ??
    state.enemies.find((e) => e.id === handlers.inspectedUnitId && e.alive) ??
    null;

  const inspectorHtml = renderInspectorContent(state, inspectedUnit);
  const terrainHtml = renderTerrainInfo(state, handlers.inspectedTilePos);

  const logsHtml = state.logs
    .slice(-4)
    .reverse()
    .map((line) => `<div>• ${line}</div>`)
    .join('');

  const heroAllDone = !selectedHero || (selectedHero.hasMoved && selectedHero.hasActed);
  const mobileTab = handlers.mobileTab ?? 'actions';
  const showDrawer = mobileTab === 'info' || mobileTab === 'logs';

  container.innerHTML = `
    ${bannerHtml}
    ${previewHtml}
    <div class="hud-actions-section m-show">
      <div class="hero-cards">${cardsHtml}</div>
      <div class="action-row">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn" id="btn-cancel-move" ${
            !selectedHero || !selectedHero.hasMoved || selectedHero.hasActed || state.result ? 'disabled' : ''
          }>取消移動</button>
          <button class="btn" id="btn-wait-hero" ${
            heroAllDone || state.result ? 'disabled' : ''
          }>待機</button>
          <button class="btn" id="btn-reset-turn" ${
            state.phase !== 'PLAYER_TURN' || state.result ? 'disabled' : ''
          }>重置本回合</button>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-primary" id="btn-end-turn" ${
            state.phase !== 'PLAYER_TURN' || state.result ? 'disabled' : ''
          }>結束本回合</button>
          <button class="btn" id="btn-restart">重新開局</button>
        </div>
      </div>
      <div class="mobile-drawer-btns mobile-only">
        <button class="mobile-tab ${mobileTab === 'info' ? 'active' : ''}" data-mobile-tab="${mobileTab === 'info' ? 'actions' : 'info'}">角色／地形</button>
        <button class="mobile-tab ${mobileTab === 'logs' ? 'active' : ''}" data-mobile-tab="${mobileTab === 'logs' ? 'actions' : 'logs'}">戰報紀錄</button>
      </div>
    </div>
    <div class="hud-bottom-grid ${showDrawer ? 'm-drawer-open' : ''}" data-active-tab="${mobileTab}">
      <div class="mobile-drawer-head mobile-only">
        <span>${mobileTab === 'info' ? '角色與地形資訊' : '戰鬥紀錄'}</span>
        <button class="btn" data-mobile-tab="actions">關閉</button>
      </div>
      <div class="unit-inspector ${mobileTab === 'info' ? 'm-show' : ''}">${inspectorHtml}</div>
      <div class="hud-info-col ${mobileTab === 'info' || mobileTab === 'logs' ? 'm-show' : ''}">
        <div class="terrain-box ${mobileTab === 'info' ? 'm-show' : ''}">${terrainHtml}</div>
        <div class="log-box ${mobileTab === 'logs' ? 'm-show' : ''}">
          ${logsHtml || '<div>點選棋盤單位或地形可檢視詳細資訊。</div>'}
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-mobile-tab]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onChangeMobileTab?.(btn.dataset.mobileTab));
  });

  container.querySelectorAll('[data-select-hero]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onSelectHero(btn.dataset.selectHero));
  });
  container.querySelector('#btn-cancel-move')?.addEventListener('click', handlers.onCancelMove);
  container.querySelector('#btn-wait-hero')?.addEventListener('click', handlers.onWaitHero);
  container.querySelector('#btn-reset-turn')?.addEventListener('click', handlers.onResetTurn);
  container.querySelector('#btn-end-turn')?.addEventListener('click', handlers.onEndTurn);
  container.querySelector('#btn-restart')?.addEventListener('click', handlers.onRestart);
  container.querySelector('#btn-confirm-attack')?.addEventListener('click', handlers.onConfirmAttack);
  container.querySelector('#btn-cancel-preview')?.addEventListener('click', handlers.onCancelPreview);
}

function renderInspectorContent(state, unit) {
  if (!unit) {
    return `<div class="inspector-empty">點選棋盤上任一我方或敵方角色，可在此檢視詳細數值、武器克制與攻擊意圖。</div>`;
  }

  const isHero = unit.faction === 'hero';
  const spriteFile = getUnitSpriteFile(unit.defId, 'walk');
  const imgHtml = isAssetAvailable(spriteFile)
    ? `<img class="inspector-full-sprite" src="${getAssetUrl(spriteFile)}" alt="${unit.name}" />`
    : `<div class="inspector-fallback" style="background:${unit.color}">${unit.shortLabel}</div>`;

  const triHint = {
    sword: '武器三角：克制「斧」（+1傷/+1推）、被「槍」克制',
    lance: '武器三角：克制「劍」（+1傷/+1推）、被「斧」克制',
    axe: '武器三角：克制「槍」（+1傷/+1推）、被「劍」克制',
    bow: '武器三角：無克制；遠程打森林敵人傷害 -1',
    magic: '武器三角：無克制；遠程打森林敵人傷害 -1'
  }[unit.weapon] ?? '';

  let extraLine = triHint;
  if (!isHero) {
    const locked = getEnemyLockedAttackTiles(unit, state.map.width, state.map.height);
    const intentDesc =
      locked.length > 0
        ? `鎖定攻擊 (${locked[0].x},${locked[0].y})（${unit.targetName ?? '目標'}）`
        : '本回合僅移動，無鎖定攻擊';
    extraLine = `行動順序 #${unit.intentOrder}｜${intentDesc}`;
  }

  const pushText = unit.attack.push > 0 ? `推擠 ${unit.attack.push} 格` : '無推擠';
  const factionBadge = isHero
    ? `<span class="inspector-tag tag-hero">我方</span>`
    : `<span class="inspector-tag tag-enemy">敵方 #${unit.intentOrder}</span>`;

  return `
    <div class="inspector-layout">
      <div class="inspector-sprite-box ${isHero ? 'is-hero' : 'is-enemy'}">
        ${imgHtml}
      </div>
      <div class="inspector-text-col">
        <div class="inspector-title">${factionBadge} ${unit.name}（${unit.weaponLabel}）</div>
        <div class="inspector-stats">HP ${unit.hp}/${unit.maxHp}｜移動 ${unit.move}｜(${unit.x},${unit.y})</div>
        <div class="inspector-detail">
          <b>${unit.attack.name}</b>：射程 ${unit.attack.minRange}-${unit.attack.maxRange}${unit.attack.lineOnly ? '（直線）' : ''}、傷 ${unit.attack.damage}、${pushText}
        </div>
        <div class="inspector-sub">${extraLine}</div>
      </div>
    </div>
  `;
}

function renderTerrainInfo(state, pos) {
  let activeLine = '點擊棋盤格可檢視該格地形效果';
  if (pos) {
    const tile = getTile(state, pos.x, pos.y);
    if (tile) {
      const info = TERRAIN_INFO[tile.terrain];
      const extras = [];
      if (!info.passable) extras.push('不可進入（撞擊 1 傷）');
      else extras.push(`移動消耗 ${info.moveCost}`);
      if (info.rangedCover > 0) extras.push(`遠程掩護 -${info.rangedCover}`);
      if (tile.terrain === TERRAIN.RIVER) extras.push('踏入滅火');
      if (tile.terrain === TERRAIN.ALTAR || tile.terrain === TERRAIN.BUILDING) {
        extras.push('受擊／鄰格燃燒守護 -1');
      } else if (info.flammable) {
        extras.push(`可燃(${info.burnTicks}回合)`);
      }
      activeLine = `<b>${info.label}</b>：${extras.join('｜')}`;
    }
  }

  return `
    <div class="terrain-active">${activeLine}</div>
    <div class="terrain-legend">
      地形速查：平地 耗1｜森林 耗2・遠程-1｜河川 耗2・滅火｜山地／祭壇 不可入
    </div>
  `;
}

/**
 * 面對面戰鬥畫面（規格書 9.1 / 素材整合要求 4）：
 * 用 attack 圖與 hurt 圖放大呈現，旁邊顯示 portrait 頭像與血量，可點擊跳過
 */
export function renderCombatCutin(container, cutin, onSkip) {
  if (!cutin) {
    container.innerHTML = '';
    container.classList.remove('is-open');
    return;
  }

  const atkIdle = getUnitSpriteFile(cutin.attacker.defId, 'idle');
  const atkSprite = getUnitSpriteFile(cutin.attacker.defId, cutin.isSweep ? 'sweep' : 'attack');
  const defIdle = getUnitSpriteFile(cutin.defender.defId, 'idle');
  const defHurt = getUnitSpriteFile(cutin.defender.defId, 'hurt');
  const atkPortrait = getPortraitFile(cutin.attacker.defId);
  const defPortrait = getPortraitFile(cutin.defender.defId);

  const renderFighter = (unit, spriteFile, portraitFile, sideCls) => {
    const spriteHtml = isAssetAvailable(spriteFile)
      ? `<img class="cutin-sprite" src="${getAssetUrl(spriteFile)}" alt="${unit.name}" />`
      : `<div class="cutin-sprite-fallback" style="background:${unit.color}">${unit.shortLabel}</div>`;
    const portraitHtml = isAssetAvailable(portraitFile)
      ? `<img class="cutin-portrait" src="${getAssetUrl(portraitFile)}" alt="${unit.name}" />`
      : '';
    const pct = Math.max(0, Math.round((unit.hp / unit.maxHp) * 100));

    return `
      <div class="cutin-fighter ${sideCls}">
        <div class="cutin-header">
          ${portraitHtml}
          <div class="cutin-meta">
            <div class="cutin-name">${unit.name}</div>
            <div class="cutin-hp-bar">
              <div class="cutin-hp-fill ${unit.faction === 'hero' ? 'hp-hero' : 'hp-enemy'}" style="width:${pct}%"></div>
            </div>
            <div class="cutin-hp-text">HP ${unit.hp} / ${unit.maxHp}</div>
          </div>
        </div>
        <div class="cutin-stage">${spriteHtml}</div>
      </div>
    `;
  };

  container.classList.add('is-open');
  container.innerHTML = `
    <div class="cutin-card" role="dialog" aria-label="面對面戰鬥畫面">
      <div class="cutin-grid">
        ${renderFighter(cutin.attacker, atkIdle, atkPortrait, 'side-attacker')}
        <div class="cutin-center">
          <div class="cutin-skill">${cutin.skillName}</div>
          <div class="cutin-dmg">-${cutin.damage}</div>
          ${cutin.note ? `<div class="cutin-note">${cutin.note}</div>` : ''}
          <div class="cutin-skip">點擊任意處跳過</div>
        </div>
        ${renderFighter(cutin.defender, defIdle, defPortrait, 'side-defender')}
      </div>
    </div>
  `;

  // 雙方先呈現待機(idle)，攻擊者前衝切換 attack，受擊者於命中瞬間切換 hurt
  const atkImg = container.querySelector('.side-attacker .cutin-sprite');
  const defImg = container.querySelector('.side-defender .cutin-sprite');
  if (atkImg && isAssetAvailable(atkSprite) && isAssetAvailable(atkIdle)) {
    setTimeout(() => {
      if (container.classList.contains('is-open')) atkImg.src = getAssetUrl(atkSprite);
    }, 140);
    setTimeout(() => {
      if (container.classList.contains('is-open')) atkImg.src = getAssetUrl(atkIdle);
    }, 820);
  }
  if (defImg && isAssetAvailable(defHurt) && isAssetAvailable(defIdle)) {
    setTimeout(() => {
      if (container.classList.contains('is-open')) defImg.src = getAssetUrl(defHurt);
    }, 290);
  }

  container.onclick = onSkip;
}

/**
 * 攻守交替／戰鬥開始／勝負彈窗
 */
export function renderPhaseBanner(container, banner, onDismiss, onRestart) {
  if (!banner) {
    container.innerHTML = '';
    container.classList.remove('is-open');
    return;
  }

  container.classList.add('is-open');
  const actionsHtml = banner.showRestart
    ? `<div class="phase-banner-actions">
        <button class="btn btn-primary" id="btn-banner-restart">再戰一場</button>
        <button class="btn" id="btn-banner-close">檢視棋盤</button>
      </div>`
    : `<div class="cutin-skip">點擊任意處繼續</div>`;

  container.innerHTML = `
    <div class="phase-banner-card tone-${banner.tone ?? 'player'}" role="alertdialog">
      <div class="phase-banner-title">${banner.title}</div>
      <div class="phase-banner-sub">${banner.subtitle ?? ''}</div>
      ${actionsHtml}
    </div>
  `;

  if (banner.showRestart) {
    container.querySelector('#btn-banner-restart')?.addEventListener('click', (e) => {
      e.stopPropagation();
      onRestart?.();
    });
    container.querySelector('#btn-banner-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      onDismiss?.();
    });
    container.onclick = null;
  } else {
    container.onclick = onDismiss;
  }
}

/**
 * 戰鬥說明 Modal
 */
export function renderHelpModal(container, isOpen, onClose) {
  if (!isOpen) {
    container.innerHTML = '';
    container.classList.remove('is-open');
    return;
  }

  container.classList.add('is-open');
  container.innerHTML = `
    <div class="help-card" role="dialog" aria-label="戰鬥說明">
      <div class="help-header">
        <span class="help-title">《烈焰戰棋》戰鬥說明</span>
        <button class="btn" id="btn-close-help">關閉</button>
      </div>
      <div class="help-body">
        <p><b>1. 操作流程：</b>點選下方或棋盤上的<b>藍圈英雄</b> → 點擊<b>藍色格</b>移動（行動前可按「取消移動」退回原位）→ 點擊射程內<b>紅圈敵人</b>檢視攻擊預覽 → 確認執行。</p>
        <p><b>2. 紅格意圖與推擠平移：</b>紅格代表敵人本回合鎖定的攻擊位置，格上標有 <code>#編號</code> 與傷害（如 <code>#1 ⚔2</code> 或 <code>#2 護-1</code>）。<b>推擠敵人會讓它的紅格跟著平移、方向不變</b>，把敵人推離聖火祭壇即可避免扣守護值！</p>
        <p><b>3. 推擠撞擊：</b>被推擠撞到山地／城牆／祭壇／邊界會停下並受 <b>1 點撞擊傷</b>；撞到其他單位則雙方各受 <b>1 點撞擊傷</b>。</p>
        <p><b>4. 武器三角與地形：</b>劍克斧、斧克槍、槍克劍（克制時傷害 <b>+1</b>、推擠 <b>+1</b>；被克制時傷害 <b>-1</b> 最低 1）；弓與魔法不參與。森林移動消耗 <b>2</b>，遠程攻擊受掩護 <b>-1</b>。</p>
        <p><b>5. 勝負條件：</b>守住聖火祭壇 <b>4 回合</b>，或<b>提前殲滅場上全部敵人</b>即刻勝利（無須等第 3 回合增援）。守護值歸零或全隊倒下則失敗。</p>
      </div>
    </div>
  `;

  container.querySelector('#btn-close-help')?.addEventListener('click', onClose);
  container.onclick = (e) => {
    if (e.target === container) onClose();
  };
}
