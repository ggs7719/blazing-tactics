/**
 * 存檔讀寫與版本遷移（依據規格書 10.3）
 * localStorage 三個鍵：大廳進度、一輪進度、設定
 */
export const SAVE_SCHEMA_VERSION = 1;

export const STORAGE_KEYS = {
  LOBBY: 'bt_lobby_v1',
  RUN: 'bt_run_v1',
  SETTINGS: 'bt_settings_v1'
};

function getStorage(customStorage = null) {
  if (customStorage) return customStorage;
  if (typeof localStorage !== 'undefined') return localStorage;
  return null;
}

export function defaultLobbyData() {
  return {
    version: SAVE_SCHEMA_VERSION,
    ember: 0,
    permanentUpgrades: {},
    clears: 0,
    bestGuardian: 0
  };
}

export function defaultSettingsData() {
  return {
    version: SAVE_SCHEMA_VERSION,
    sfxEnabled: true,
    cutinEnabled: true,
    enemyFast: false
  };
}

export function loadLobbyProgress(customStorage = null) {
  const s = getStorage(customStorage);
  if (!s) return defaultLobbyData();
  try {
    const raw = s.getItem(STORAGE_KEYS.LOBBY);
    if (!raw) return defaultLobbyData();
    const parsed = JSON.parse(raw);
    if (parsed?.version !== SAVE_SCHEMA_VERSION) return defaultLobbyData();
    return {
      ...defaultLobbyData(),
      ...parsed,
      permanentUpgrades: parsed.permanentUpgrades ?? {}
    };
  } catch {
    return defaultLobbyData();
  }
}

export function saveLobbyProgress(data, customStorage = null) {
  const s = getStorage(customStorage);
  if (!s) return false;
  s.setItem(
    STORAGE_KEYS.LOBBY,
    JSON.stringify({
      ...defaultLobbyData(),
      ...data,
      version: SAVE_SCHEMA_VERSION
    })
  );
  return true;
}

export function loadRunProgress(customStorage = null) {
  const s = getStorage(customStorage);
  if (!s) return { run: null, corrupted: false };
  try {
    const raw = s.getItem(STORAGE_KEYS.RUN);
    if (!raw) return { run: null, corrupted: false };
    const parsed = JSON.parse(raw);
    if (parsed?.version !== SAVE_SCHEMA_VERSION || !parsed?.run) {
      // 版本不符或格式損毀：保留大廳進度、清除一輪進度並提示玩家（規格書 10.3）
      s.removeItem(STORAGE_KEYS.RUN);
      return { run: null, corrupted: true };
    }
    return { run: parsed.run, corrupted: false };
  } catch {
    s.removeItem(STORAGE_KEYS.RUN);
    return { run: null, corrupted: true };
  }
}

export function saveRunProgress(run, customStorage = null) {
  const s = getStorage(customStorage);
  if (!s) return false;
  if (!run) {
    s.removeItem(STORAGE_KEYS.RUN);
    return true;
  }
  s.setItem(
    STORAGE_KEYS.RUN,
    JSON.stringify({
      version: SAVE_SCHEMA_VERSION,
      savedAt: Date.now(),
      run
    })
  );
  return true;
}

export function clearRunProgress(customStorage = null) {
  const s = getStorage(customStorage);
  if (!s) return;
  s.removeItem(STORAGE_KEYS.RUN);
}

export function loadSettings(customStorage = null) {
  const s = getStorage(customStorage);
  if (!s) return defaultSettingsData();
  try {
    const raw = s.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return defaultSettingsData();
    const parsed = JSON.parse(raw);
    if (parsed?.version !== SAVE_SCHEMA_VERSION) return defaultSettingsData();
    return { ...defaultSettingsData(), ...parsed };
  } catch {
    return defaultSettingsData();
  }
}

export function saveSettings(settings, customStorage = null) {
  const s = getStorage(customStorage);
  if (!s) return false;
  s.setItem(
    STORAGE_KEYS.SETTINGS,
    JSON.stringify({
      ...defaultSettingsData(),
      ...settings,
      version: SAVE_SCHEMA_VERSION
    })
  );
  return true;
}

export function clearAllProgress(customStorage = null) {
  const s = getStorage(customStorage);
  if (!s) return;
  s.removeItem(STORAGE_KEYS.LOBBY);
  s.removeItem(STORAGE_KEYS.RUN);
}
