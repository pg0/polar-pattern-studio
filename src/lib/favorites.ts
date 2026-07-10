// Saved patterns ("favorites"), persisted in localStorage. Stores the full state snapshot so a
// favorite reloads the exact pattern. Note: custom uploaded node-shapes live in the shape registry,
// not in state, so a favorite that referenced one falls back to a circle if that upload is gone.

import type { AppState } from './state';

export interface Favorite {
  id: string;
  name: string;
  state: AppState;
}

const KEY = 'pps-favorites';

export function listFavorites(): Favorite[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Favorite[]) : [];
  } catch {
    return [];
  }
}

function persist(list: Favorite[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // localStorage may be unavailable (private mode / quota) -- fail soft
  }
}

export function addFavorite(name: string, state: AppState): Favorite[] {
  const fav: Favorite = {
    id: `f${Date.now()}`,
    name: name.trim() || 'untitled',
    state: JSON.parse(JSON.stringify(state)) as AppState,
  };
  const next = [fav, ...listFavorites()];
  persist(next);
  return next;
}

export function deleteFavorite(id: string): Favorite[] {
  const next = listFavorites().filter((f) => f.id !== id);
  persist(next);
  return next;
}
