(function (global) {
  'use strict';

  const STORAGE_KEY = 'chronicle_inclinometer_save_v1';

  function defaultProgress() {
    return {
      highestUnlocked: 1,
      audioEnabled: true,
      folios: {} // { [id]: { bestScore, seals } }
    };
  }

  function loadProgress(storageObj) {
    const store = storageObj || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return defaultProgress();
    try {
      const raw = store.getItem(STORAGE_KEY);
      if (!raw) return defaultProgress();
      const parsed = JSON.parse(raw);
      return {
        highestUnlocked: Math.max(1, Number(parsed.highestUnlocked) || 1),
        audioEnabled: parsed.audioEnabled !== false,
        folios: parsed.folios && typeof parsed.folios === 'object' ? parsed.folios : {}
      };
    } catch (_) {
      return defaultProgress();
    }
  }

  function saveProgress(progress, storageObj) {
    const store = storageObj || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return false;
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(progress));
      return true;
    } catch (_) {
      return false;
    }
  }

  function recordFolioResult(progress, folioId, score, seals, totalFolios) {
    const next = {
      highestUnlocked: progress.highestUnlocked,
      audioEnabled: progress.audioEnabled,
      folios: Object.assign({}, progress.folios)
    };
    const prev = next.folios[folioId] || { bestScore: 0, seals: 0 };
    next.folios[folioId] = {
      bestScore: Math.max(prev.bestScore || 0, score),
      seals: Math.max(prev.seals || 0, seals)
    };
    if (folioId >= next.highestUnlocked && folioId < totalFolios) {
      next.highestUnlocked = folioId + 1;
    }
    return next;
  }

  function summarizeProgress(progress) {
    let totalScore = 0;
    let totalSeals = 0;
    const keys = Object.keys(progress.folios || {});
    for (let i = 0; i < keys.length; i += 1) {
      const entry = progress.folios[keys[i]];
      totalScore += entry.bestScore || 0;
      totalSeals += entry.seals || 0;
    }
    return { totalScore, totalSeals };
  }

  function clearProgress(storageObj) {
    const fresh = defaultProgress();
    saveProgress(fresh, storageObj);
    return fresh;
  }

  const api = {
    STORAGE_KEY,
    defaultProgress,
    loadProgress,
    saveProgress,
    recordFolioResult,
    summarizeProgress,
    clearProgress
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.ChronicleStorage = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
