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
      const folios = parsed.folios && typeof parsed.folios === 'object' ? parsed.folios : {};
      let highestUnlocked = Math.max(1, Math.min(9, Number(parsed.highestUnlocked) || 1));
      const hasCompletionFlags = Object.keys(folios).some(function (id) {
        return folios[id] && folios[id].completed === true;
      });
      if (hasCompletionFlags) {
        highestUnlocked = 1;
        for (let folioId = 1; folioId <= 9; folioId += 1) {
          if (!folios[folioId] || folios[folioId].completed !== true) break;
          highestUnlocked = Math.min(9, folioId + 1);
        }
      }
      return {
        highestUnlocked: highestUnlocked,
        audioEnabled: parsed.audioEnabled !== false,
        folios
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
      seals: Math.max(prev.seals || 0, seals),
      completed: true
    };
    let sequentialUnlock = 1;
    for (let id = 1; id <= totalFolios; id += 1) {
      if (next.folios[id] && next.folios[id].completed) {
        sequentialUnlock = Math.min(totalFolios, id + 1);
      } else {
        break;
      }
    }
    if (folioId === 1 && next.folios[1] && next.folios[1].completed) {
      sequentialUnlock = Math.max(sequentialUnlock, 2);
    }
    next.highestUnlocked = Math.max(
      1,
      Math.min(totalFolios, Math.max(next.highestUnlocked, sequentialUnlock))
    );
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
