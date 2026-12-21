"use client";

import { useEffect } from "react";
import {
  APP_PREFERENCES_STORAGE_KEY,
  APP_PREFERENCES_UPDATED_EVENT,
  loadAppPreferences,
  type AppPreferences,
} from "../lib/appPreferences";

function applyAppPreferences(preferences: AppPreferences) {
  document.documentElement.dataset.reduceMotion = preferences.reduceMotion ? "true" : "false";
}

export default function PreferenceSync() {
  useEffect(() => {
    const sync = () => applyAppPreferences(loadAppPreferences());
    const onStorage = (event: StorageEvent) => {
      if (event.key === APP_PREFERENCES_STORAGE_KEY) sync();
    };
    const onUpdated = () => sync();

    sync();
    window.addEventListener("storage", onStorage);
    window.addEventListener(APP_PREFERENCES_UPDATED_EVENT, onUpdated);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(APP_PREFERENCES_UPDATED_EVENT, onUpdated);
    };
  }, []);

  return null;
}
