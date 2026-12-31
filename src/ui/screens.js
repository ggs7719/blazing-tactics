import { ALL_HERO_IDS, HERO_DEFS } from '../data/heroes.js';
import { ALL_STAGES } from '../data/maps.js';
import { COMING_SOON_HEROES, LOBBY_UPGRADES } from '../data/upgrades.js';
import { getLobbyUpgradeCost } from '../engine/runState.js';
import {
  getAssetUrl,
  getPortraitFile,
  getUnitSpriteFile,
  isAssetAvailable
} from './assets.js';
import { renderBoard } from './boardRenderer.js';

/**
 * 畫面 1：大廳（永久升級、繼續上一輪、設定、清除進度，規格書 8.3 / 9.2 / 10.3）
 */
export function renderLobbyScreen(container, { lobby, hasSavedRun, settings, corruptedNotice, versionText, isFullscreen, handlers }) {
  const upgradeCards = LOBBY_UPGRADES.map((u) => {
    const level = lobby.permanentUpgrades[u.id] ?? 0;
    const cost = getLobbyUpgradeCost(u.id, level);
    const maxed = cost === null;
    const canBuy = !maxed && lobby.ember >= cost;
    return `
      <div class="lobby-upg-card ${maxed ? 'is-maxed' : ''}">
        <div class="lobby-upg-head">
          <b>${u.name}</b>
          <span class="badge">Lv.${level}/${u.costs.length}</span>
        </div>
        <div class="lobby-upg-desc">${u.description}</div>
        <button class="btn ${canBuy ? 'btn-accent' : ''}" data-buy-upg="${u.id}" ${!canBuy ? 'disabled' : ''}>
          ${maxed ? '已滿級' : `購買（${cost} 餘燼）`}
        </button>
      </div>
    `;
  }).join('');

  const soonCards = COMING_SOON_HEROES.map(
    (h) => `
      <div class="lobby-upg-card is-soon">
        <div class="lobby-upg-head"><b>${h.name}</b><span class="badge">即將推出</span></div>
        <div class="lobby-upg-desc">${h.note}</div>
        <button class="btn" disabled>敬請期待</button>
      </div>
    `
  ).join('');

  container.innerHTML = `
    <div class="screen-center-shell">
      <div class="lobby-card">
        <div class="lobby-hero-banner">
          <img class="lobby-banner-img" src="./assets/lobby_banner.webp" alt="烈焰戰棋視覺主圖" />
          <div class="lobby-banner-scrim"></div>
          <div class="lobby-banner-overlay">
            <div>
              <h1 class="lobby-title">🔥 烈焰戰棋</h1>
              <div class="lobby-sub">8×8 策略戰棋 × 火焰蔓延解謎｜試玩版 5 關一輪</div>
            </div>
            <div class="lobby-banner-badges">
              <span class="badge badge-version" data-version-slot ${versionText ? '' : 'style="display:none"'}>${versionText || ''}</span>
              <button class="badge badge-btn" id="btn-lobby-fullscreen">${isFullscreen ? '退出全螢幕' : '⛶ 全螢幕'}</button>
            </div>
          </div>
        </div>

        ${corruptedNotice ? `<div class="outcome-banner outcome-defeat">上一輪存檔格式不符已清除，大廳進度已完整保留。</div>` : ''}

        <div class="lobby-stats-row">
          <div class="stat-pill">🔥 餘燼：<b>${lobby.ember}</b></div>
          <div class="stat-pill">🏆 通關次數：<b>${lobby.clears}</b></div>
          <div class="stat-pill">⛩ 最佳守護值：<b>${lobby.bestGuardian}</b></div>
        </div>

        <div class="lobby-main-actions">
          ${hasSavedRun ? `<button class="btn btn-accent btn-lg" id="btn-continue-run">繼續上一輪</button>` : ''}
          <button class="btn btn-primary btn-lg" id="btn-new-run">開始新的一輪</button>
        </div>

        <div class="lobby-section-title">永久升級（餘燼商店）</div>
        <div class="lobby-upg-grid">${upgradeCards}${soonCards}</div>

        <div class="lobby-footer">
          <div class="lobby-settings">
            <label class="toggle-chip"><input type="checkbox" id="set-sfx" ${settings.sfxEnabled ? 'checked' : ''} /> 音效</label>
            <label class="toggle-chip"><input type="checkbox" id="set-cutin" ${settings.cutinEnabled ? 'checked' : ''} /> 面對面戰鬥畫面</label>
            <label class="toggle-chip"><input type="checkbox" id="set-fast" ${settings.enemyFast ? 'checked' : ''} /> 敵人階段加速</label>
          </div>
          <button class="btn btn-danger" id="btn-clear-all">清除全部進度</button>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-new-run')?.addEventListener('click', handlers.onNewRun);
  container.querySelector('#btn-continue-run')?.addEventListener('click', handlers.onContinueRun);
  container.querySelector('#btn-lobby-fullscreen')?.addEventListener('click', handlers.onToggleFullscreen);
  container.querySelectorAll('[data-buy-upg]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onBuyUpgrade(btn.dataset.buyUpg));
  });
  container.querySelector('#set-sfx')?.addEventListener('change', (e) => handlers.onToggleSetting('sfxEnabled', e.target.checked));
  container.querySelector('#set-cutin')?.addEventListener('change', (e) => handlers.onToggleSetting('cutinEnabled', e.target.checked));
  container.querySelector('#set-fast')?.addEventListener('change', (e) => handlers.onToggleSetting('enemyFast', e.target.checked));
  container.querySelector('#btn-clear-all')?.addEventListener('click', handlers.onClearAll);
}

/**
 * 畫面 2：選人（4 位英雄選 3 人出戰，規格書 5.6 / 9.2）
 */
export function renderHeroSelectScreen(container, selectedHeroIds, permanentUpgrades, handlers, notice = '') {
  const hpBonus = (permanentUpgrades.body_training ?? 0) > 0 ? 1 : 0;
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
        <div class="prebattle-stats">HP ${def.maxHp + hpBonus}｜移動 ${def.move}</div>
        <div class="prebattle-skill">普攻：${def.attack.name}（${def.attack.minRange}-${def.attack.maxRange}格，傷${def.attack.damage}）</div>
        <div class="prebattle-skill">技能：${def.skill.name}（CD ${def.skill.cooldown}）</div>
        <div class="prebattle-skill-desc">${def.skill.description}</div>
      </button>
    `;
  }).join('');

  container.innerHTML = `
    <div class="screen-center-shell">
      <div class="prebattle-card">
        <div class="prebattle-title">⚔ 選擇本輪出戰英雄（請選 3 位：${selectedHeroIds.length}/3）</div>
        ${notice ? `<div class="hero-select-notice">${notice}</div>` : ''}
        <div class="prebattle-grid">${cardsHtml}</div>
        <div class="prebattle-actions">
          <button class="btn" id="btn-back-lobby">回大廳</button>
          <button class="btn btn-primary prebattle-start-btn" id="btn-confirm-heroes" ${selectedHeroIds.length !== 3 ? 'disabled' : ''}>
            進入第 1 關（${selectedHeroIds.length}/3）
          </button>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-hero-id]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onToggleHero(btn.dataset.heroId));
  });
  container.querySelector('#btn-back-lobby')?.addEventListener('click', handlers.onBackLobby);
  container.querySelector('#btn-confirm-heroes')?.addEventListener('click', handlers.onConfirmHeroes);
}

/**
 * 畫面 3：關卡介紹與部署（點選兩位英雄交換部署格站位，規格書 2.1 / 9.2）
 */
export function renderDeployScreen(container, run, battleState, selectedDeployHeroId, handlers) {
  const stage = ALL_STAGES[run.stageIndex];
  container.innerHTML = `
    <div class="screen-center-shell">
      <div class="deploy-layout">
        <div class="deploy-board-box">
          <div class="deploy-board-hint">點擊部署區（黃框 D 格）兩位英雄可交換站位</div>
          <div class="board-wrap deploy-board-wrap" id="deploy-board-wrap"></div>
        </div>
        <div class="deploy-info-box">
          <div class="badge">關卡 ${run.stageIndex + 1} / ${ALL_STAGES.length}</div>
          <h2 class="deploy-title">${stage.name}</h2>
          <p class="deploy-story">${stage.story}</p>
          <div class="deploy-meta">
            <div>🎯 <b>任務目標</b>：${stage.missionText}</div>
            <div>⏳ <b>回合限制</b>：${stage.turnLimit} 回合</div>
            <div>⛩ <b>目前守護值</b>：${run.guardian}</div>
          </div>
          <div class="deploy-roster">
            ${battleState.heroes
              .map(
                (h) => `
                <div class="deploy-hero-row ${h.id === selectedDeployHeroId ? 'is-sel' : ''}">
                  <span>${h.name}（${h.weaponLabel}）</span>
                  <span>HP ${h.hp}/${h.maxHp}｜(${h.x},${h.y})</span>
                </div>`
              )
              .join('')}
          </div>
          <div class="deploy-actions">
            <button class="btn btn-primary btn-lg" id="btn-start-stage">確認部署・開始戰鬥</button>
            <button class="btn" id="btn-retreat-deploy">撤退回結算</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const boardWrap = container.querySelector('#deploy-board-wrap');
  renderBoard(boardWrap, battleState, handlers.onDeployTileClick, {
    deployMode: true,
    deploySelectedHeroId: selectedDeployHeroId
  });

  container.querySelector('#btn-start-stage')?.addEventListener('click', handlers.onStartStage);
  container.querySelector('#btn-retreat-deploy')?.addEventListener('click', handlers.onRetreat);
}

/**
 * 畫面 5：強化三選一（第 1–4 關過關後，規格書 8.1 / 9.2）
 */
export function renderUpgradeChoiceScreen(container, run, handlers) {
  const choicesHtml = run.currentUpgradeChoices
    .map((u) => {
      const heroSelector =
        u.scope === 'hero_any'
          ? `<div class="upg-hero-picks">
              ${run.roster
                .filter((h) => u.id !== 'move_training' || !h.moveTrained)
                .map(
                  (h) =>
                    `<button class="btn btn-accent upg-pick-btn" data-pick-upg="${u.id}" data-target-hero="${h.defId}">套用至 ${HERO_DEFS[h.defId].name}</button>`
                )
                .join('')}
            </div>`
          : `<button class="btn btn-primary upg-pick-btn" data-pick-upg="${u.id}">選擇此強化</button>`;

      return `
        <div class="upgrade-choice-card">
          <div class="upgrade-choice-name">${u.name}</div>
          <div class="upgrade-choice-scope">${
            u.scope === 'team' ? '全隊通用' : u.scope === 'hero_any' ? '指定一位英雄' : `${HERO_DEFS[u.scope]?.name} 專屬`
          }</div>
          <div class="upgrade-choice-desc">${u.description}</div>
          ${heroSelector}
        </div>
      `;
    })
    .join('');

  const canReroll = run.rerollAvailable && !run.rerollUsed;

  container.innerHTML = `
    <div class="screen-center-shell">
      <div class="prebattle-card">
        <div class="prebattle-title">✨ 過關強化三選一（已完成第 ${run.stageIndex + 1} 關｜守護值 ${run.guardian}/${run.guardianInitial}）</div>
        <div class="hero-select-notice">過關修復：英雄回復生命，且守護值已自動回復 +1（不超過上限 ${run.guardianInitial}）</div>
        <div class="upgrade-grid">${choicesHtml}</div>
        <div class="prebattle-actions">
          ${canReroll ? `<button class="btn btn-accent" id="btn-reroll-upg">重抽強化選項（每輪限 1 次）</button>` : ''}
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-pick-upg]').forEach((btn) => {
    btn.addEventListener('click', () =>
      handlers.onPickUpgrade(btn.dataset.pickUpg, btn.dataset.targetHero || null)
    );
  });
  container.querySelector('#btn-reroll-upg')?.addEventListener('click', handlers.onReroll);
}

/**
 * 畫面 6：結算（通關／失敗／撤退，規格書 2.4 / 9.2）
 */
export function renderResultScreen(container, run, handlers) {
  const titleMap = {
    victory: '🏆 全 5 關通關！',
    defeat: '💀 本輪挑戰失敗',
    retreat: '🏳 已撤退結束本輪'
  };

  container.innerHTML = `
    <div class="screen-center-shell">
      <div class="prebattle-card" style="max-width:520px;text-align:center;">
        <div class="prebattle-title">${titleMap[run.outcome] ?? '本輪結算'}</div>
        <div class="result-summary">
          <div>通關關數：<b>${run.clearedStages} / ${ALL_STAGES.length}</b> 關</div>
          <div>完美防守關數：<b>${run.perfectStages}</b> 關</div>
          <div>剩餘守護值：<b>${run.guardian}</b></div>
          <div class="result-ember">獲得餘燼：<b>+${run.emberEarned}</b> 🔥</div>
        </div>
        <div class="prebattle-actions">
          <button class="btn btn-primary btn-lg" id="btn-return-lobby">返回大廳</button>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-return-lobby')?.addEventListener('click', handlers.onReturnLobby);
}
