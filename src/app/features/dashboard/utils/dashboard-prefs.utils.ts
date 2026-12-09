import {
  DEFAULT_PARK_ID,
  ResortId,
  getParkById,
  getParksForResort,
} from '../../../core/constants/park.constants';

export interface DashboardPrefs {
  resort: ResortId;
  parkId: string;
  favoritesMode: boolean;
  showHidden: boolean;
}

/** Keys and string formats are shared with every installed copy of the app; changing them drops saved choices. */
const DASHBOARD_PREF_KEYS: Record<keyof DashboardPrefs, string> = {
  resort: 'orlando-park-pulse-resort',
  parkId: 'orlando-park-pulse-park',
  favoritesMode: 'orlando-park-pulse-favorites-mode',
  showHidden: 'orlando-park-pulse-show-hidden',
};

export function loadDashboardPrefs(storage: Pick<Storage, 'getItem'>): DashboardPrefs {
  const resort: ResortId =
    storage.getItem(DASHBOARD_PREF_KEYS.resort) === 'universal' ? 'universal' : 'wdw';
  const storedParkId = storage.getItem(DASHBOARD_PREF_KEYS.parkId);
  const parkId =
    storedParkId && getParkById(storedParkId)
      ? storedParkId
      : (getParksForResort(resort)[0]?.id ?? DEFAULT_PARK_ID);

  return {
    resort,
    parkId,
    favoritesMode: storage.getItem(DASHBOARD_PREF_KEYS.favoritesMode) === 'true',
    showHidden: storage.getItem(DASHBOARD_PREF_KEYS.showHidden) === 'true',
  };
}

export function saveDashboardPref<K extends keyof DashboardPrefs>(
  key: K,
  value: DashboardPrefs[K],
  storage: Pick<Storage, 'setItem'>
): void {
  storage.setItem(DASHBOARD_PREF_KEYS[key], String(value));
}
