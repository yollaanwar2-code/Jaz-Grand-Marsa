// Exploration progress (the "game" layer, kept quiet): which places and details a visitor has
// discovered. Stored locally; nothing leaves the browser.
import { bus } from './bus.js';
import { data } from './data.js';

const KEY = 'jgm.world.progress.v1';
let state = { scenes: {}, spots: {}, tours: {} };
try { state = { ...state, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { /* private mode */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ } };

export const progress = {
  /** Mark a scene as visited. Returns true if it is a first visit. */
  visit(sceneId) {
    if (state.scenes[sceneId]) return false;
    state.scenes[sceneId] = Date.now(); save();
    bus.emit('progress', { type: 'scene', id: sceneId, first: true });
    return true;
  },
  /** Mark an info hotspot as discovered. */
  found(spotId) {
    if (state.spots[spotId]) return false;
    state.spots[spotId] = Date.now(); save();
    bus.emit('progress', { type: 'spot', id: spotId, first: true });
    return true;
  },
  tourDone(id) { state.tours[id] = Date.now(); save(); bus.emit('progress', { type: 'tour', id }); },
  seen: sceneId => !!state.scenes[sceneId],
  seenSpot: spotId => !!state.spots[spotId],
  /** {visited, total, pct} over every scene in the scene index, or over one area. */
  stats(areaId) {
    const all = Object.entries(data.sceneIndex).filter(([, m]) => !areaId || m.area === areaId).map(([id]) => id);
    const visited = all.filter(id => state.scenes[id]).length;
    return { visited, total: all.length, pct: all.length ? Math.round(visited / all.length * 100) : 0, spots: Object.keys(state.spots).length };
  },
  reset() { state = { scenes: {}, spots: {}, tours: {} }; save(); bus.emit('progress', { type: 'reset' }); },
};
