import { ALL_HERO_IDS, HERO_DEFS } from '../data/heroes.js';

const PHASE_LABEL = {
  ENEMY_INTENT: '敵人意圖階段',
  PLAYER_TURN: '玩家階段',
  ENEMY_EXECUTE: '敵人執行階段',
  BATTLE_OVER: '戰鬥結束'
};

export function renderTopBar(container, state, activeEnemyName = null) {
  const phaseText = activeEnemyName
    ? `敵人執行（${activeEnemyName} 行動中）`
    : PHASE_LABEL[state.phase] ?? state.phase;
  container.innerHTML = `
    <div class="top-bar-row">
      <div class="stage-title">${state.stage.name}</div>
      <div class="badges">
        <span class="badge">第 ${state.turn} / ${state.stage.turnLimit} 回合</span>
        <span class="badge badge-phase">${phaseText}</span>
        <span class="badge badge-guardian">守護值 ${state.guardian} / ${state.guardianMax}</span>
      </div>
    </div>
    <div class="mission-text">
      任務：${state.stage.missionText}（註：場上現存敵人全部擊倒即立刻勝利，無須等待第 3 回合增援。）
    </div>
  `;
}

export function renderRosterBar(container, selectedHeroIds, onToggleHero, onApplyRoster) {
  const chips = ALL_HERO_IDS.map((id) => {
    const def = HERO_DEFS[id];
    const active = selectedHeroIds.includes(id);
    return `
      <button class="roster-chip ${active ? 'active' : ''}" data-hero-id="${id}">
        ${def.name}（${def.weaponLabel}｜HP ${def.maxHp}｜移 ${def.move}）
      </button>
    `;
  }).join('');

  container.innerHTML = `
    <div class="roster-choices">${chips}</div>
    <button class="btn btn-accent" id="btn-apply-roster" ${selectedHeroIds.length !== 3 ? 'disabled' : ''}>
      切換出戰 3 人並重開 (${selectedHeroIds.length}/3)
    </button>
  `;

  container.querySelectorAll('[data-hero-id]').forEach((btn) => {
    btn.addEventListener('click', () => onToggleHero(btn.dataset.heroId));
  });
  container.querySelector('#btn-apply-roster')?.addEventListener('click', onApplyRoster);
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

    previewHtml = `
      <div class="preview-box">
        <div class="preview-title">攻擊預覽：${attacker.name}「${attacker.attack.name}」→ ${target.name}</div>
        <div class="preview-details">
          確定傷害：<b>${preview.damage}</b>（${triText}${coverText}）<br/>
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
      const statusText = !h.alive ? '已倒下' : h.hasActed ? '已結束' : h.hasMoved ? '已移動（可取消）' : '可行動';
      return `
        <button class="hero-card ${sel} ${dead}" data-select-hero="${h.id}" ${!h.alive ? 'disabled' : ''}>
          <div class="hero-card-name">${h.name}（${h.weaponLabel}）</div>
          <div class="hero-card-meta">HP ${h.hp}/${h.maxHp}｜移動 ${h.move}</div>
          <div class="hero-card-meta">${h.attack.name}（射程 ${h.attack.minRange}-${h.attack.maxRange}）</div>
          <div class="hero-card-meta">${statusText}</div>
        </button>
      `;
    })
    .join('');

  const logsHtml = state.logs
    .slice(-4)
    .reverse()
    .map((line) => `<div>• ${line}</div>`)
    .join('');

  container.innerHTML = `
    ${bannerHtml}
    ${previewHtml}
    <div class="hero-cards">${cardsHtml}</div>
    <div class="action-row">
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn" id="btn-cancel-move" ${
          !selectedHero || !selectedHero.hasMoved || selectedHero.hasActed || state.result ? 'disabled' : ''
        }>取消移動</button>
        <button class="btn" id="btn-wait-hero" ${
          !selectedHero || selectedHero.hasActed || state.result ? 'disabled' : ''
        }>待機</button>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary" id="btn-end-turn" ${
          state.phase !== 'PLAYER_TURN' || state.result ? 'disabled' : ''
        }>結束本回合</button>
        <button class="btn" id="btn-restart">重新開局</button>
      </div>
    </div>
    <div class="log-box">
      ${logsHtml || '<div>點選下方英雄或棋盤單位開始移動與攻擊（紅格為敵人鎖定攻擊）。</div>'}
    </div>
  `;

  container.querySelectorAll('[data-select-hero]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onSelectHero(btn.dataset.selectHero));
  });
  container.querySelector('#btn-cancel-move')?.addEventListener('click', handlers.onCancelMove);
  container.querySelector('#btn-wait-hero')?.addEventListener('click', handlers.onWaitHero);
  container.querySelector('#btn-end-turn')?.addEventListener('click', handlers.onEndTurn);
  container.querySelector('#btn-restart')?.addEventListener('click', handlers.onRestart);
  container.querySelector('#btn-confirm-attack')?.addEventListener('click', handlers.onConfirmAttack);
  container.querySelector('#btn-cancel-preview')?.addEventListener('click', handlers.onCancelPreview);
}
