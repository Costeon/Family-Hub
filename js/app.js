import { state, setTheme } from './state.js';
import './ui/confirmModal.js';
import { initProfileSwitcher } from './ui/profileSwitcher.js';
import { initSettingsModal } from './ui/settingsModal.js';

function boot() {
  setTheme(state.theme);
  initProfileSwitcher();
  initSettingsModal();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
