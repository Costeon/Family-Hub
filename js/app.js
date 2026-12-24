import { state, setTheme } from './state.js';
import './ui/confirmModal.js';
import { initProfileSwitcher } from './ui/profileSwitcher.js';
import { initSettingsModal } from './ui/settingsModal.js';
import { initNotesModule } from './features/notes.js';
import { initGroceriesModule } from './features/groceries.js';

function boot() {
  setTheme(state.theme);
  initProfileSwitcher();
  initSettingsModal();
  initNotesModule();
  initGroceriesModule();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
