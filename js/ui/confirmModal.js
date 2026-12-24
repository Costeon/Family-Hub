let resolver = null;

function ensureModal() {
  let backdrop = document.getElementById('fhConfirmBackdrop');
  if (backdrop) return backdrop;

  backdrop = document.createElement('div');
  backdrop.id = 'fhConfirmBackdrop';
  backdrop.innerHTML = `
    <div id="fhConfirmDialog" role="alertdialog" aria-modal="true" aria-labelledby="fhConfirmTitle" aria-describedby="fhConfirmMessage">
      <h3 id="fhConfirmTitle">Delete?</h3>
      <p id="fhConfirmMessage">Are you sure you want to delete this item?</p>
      <div class="fh-confirm-actions">
        <button type="button" class="fh-confirm-btn" id="fhConfirmCancel">Cancel</button>
        <button type="button" class="fh-confirm-btn danger" id="fhConfirmOk">Delete</button>
      </div>
    </div>
  `;

  const close = (result) => {
    backdrop.classList.remove('open');
    if (resolver) {
      const done = resolver;
      resolver = null;
      done(result);
    }
  };

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close(false);
  });
  backdrop.querySelector('#fhConfirmCancel').addEventListener('click', () => close(false));
  backdrop.querySelector('#fhConfirmOk').addEventListener('click', () => close(true));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && backdrop.classList.contains('open')) close(false);
  });

  document.body.appendChild(backdrop);
  return backdrop;
}

export function fhConfirmDelete(message = 'Are you sure you want to delete this?', title = 'Delete?') {
  const backdrop = ensureModal();
  backdrop.querySelector('#fhConfirmTitle').textContent = title;
  backdrop.querySelector('#fhConfirmMessage').textContent = message;
  backdrop.classList.add('open');
  backdrop.querySelector('#fhConfirmCancel').focus();

  return new Promise((resolve) => {
    resolver = resolve;
  });
}

// Expose globally so existing index.html code can call it during migration
window.fhConfirmDelete = fhConfirmDelete;
