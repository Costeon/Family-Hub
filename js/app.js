if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('Service worker registration failed:', err);
    });
  });
}

import { state, setTheme } from './state.js';
import './ui/confirmModal.js';
import { initProfileSwitcher } from './ui/profileSwitcher.js';
import { initSettingsModal } from './ui/settingsModal.js';
import { initNotesModule } from './features/notes.js?v=202612251955';
import { initGroceriesModule } from './features/groceries.js';
import { initPetsModule } from './features/pets.js';
import { initCalendarModule } from './features/calendar.js';
import { initRecipesModule } from './features/recipes.js';

function boot() {
  setTheme(state.theme);
  initProfileSwitcher();
  initSettingsModal();
  initNotesModule();
  initGroceriesModule();
  initPetsModule();
  initCalendarModule();
  initRecipesModule();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}