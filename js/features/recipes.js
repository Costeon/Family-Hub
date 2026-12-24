import { api } from '../db.js';

const TAGS = ['Dinner', 'Meal Prep', 'Smoker', 'Griddle', 'Slow Cooker', 'Dutch Oven', 'Sides', 'Breakfast', 'Dessert', 'Other'];
const NUT_FIELDS = [
  { k: 'calories', l: 'Cal', v: 'cal', ph: '450' },
  { k: 'protein', l: 'Protein', v: 'protein', ph: '38g' },
  { k: 'carbs', l: 'Carbs', v: 'carbs', ph: '32g' },
  { k: 'fat', l: 'Fat', v: 'fat', ph: '18g' },
  { k: 'fiber', l: 'Fiber', v: 'fiber', ph: '4g' },
  { k: 'sugar', l: 'Sugar', v: 'sugar', ph: '6g' },
  { k: 'sodium', l: 'Sodium', v: 'sodium', ph: '680mg' },
  { k: 'servings', l: 'Servings', v: 'servings', ph: '4' }
];

const CHECK_KEY = 'fh_rec_checks_v1';

let recipes = [];
let activeRecipe = null;
let selectedCat = null;
let formStep = 1;
let viewStep = 1;
let parsedActive = null;
let nutOpen = false;
let pollTimer = null;

function loadChecks() {
  try {
    return JSON.parse(localStorage.getItem(CHECK_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveChecks(obj) {
  try {
    localStorage.setItem(CHECK_KEY, JSON.stringify(obj));
  } catch {}
}

function cleanLine(line) {
  return String(line || '').replace(/^\s*(?:[-*\u2022]\s*|\[\s*[xX ]?\s*\]\s*|\d+[.)]\s*)/, '').trim();
}

function normNut(key, val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (key === 'calories') return s.replace(/\s*(?:kcal|calories?|cals?)$/i, '').trim();
  if (key === 'sodium') return /^\d+(?:\.\d+)?$/.test(s) ? `${s}mg` : s;
  if (key === 'servings') return s.replace(/\s*servings?$/i, '').trim();
  return /^\d+(?:\.\d+)?$/.test(s) ? `${s}g` : s;
}

function parseNutrition(raw) {
  const out = {};
  const t = String(raw || '').replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ');
  if (!t.trim()) return out;

  const cl = t
    .replace(/\b(?:saturated|trans|polyunsaturated|monounsaturated)\s+fat\s*[:\-]?\s*\d+(?:\.\d+)?[ \t]*(?:g|mg)?/gi, ' ')
    .replace(/\badded\s+sugars?\s*[:\-]?\s*\d+(?:\.\d+)?[ \t]*(?:g|mg)?/gi, ' ')
    .replace(/\bnet\s+carbs?\s*[:\-]?\s*\d+(?:\.\d+)?[ \t]*(?:g|mg)?/gi, ' ');

  const grab = (re, src) => {
    const m = (src || cl).match(re);
    return m ? m[1].trim() : '';
  };

  const sv = grab(/(?:^|[\n|,;\u2022\s])(?:servings?|serves|yield|serving\s+size)\s*[:\-]?\s*(\d+(?:\s*[-\u2013]\s*\d+)?(?:[ \t]+(?:cups?|oz|tbsp|tsp|pcs?|pieces?|slices?|bowls?|plates?|g|ml))?)/i, t)
    || grab(/(\d+(?:\s*[-\u2013]\s*\d+)?)[ \t]*servings?\b/i, t);
  if (sv) out.servings = normNut('servings', sv);

  const cal = grab(/(?:^|[\n|,;\u2022\s])(?:calories?|energy|kcal)\s*[:\-]?\s*(\d+(?:\.\d+)?)/i, t)
    || grab(/(\d+(?:\.\d+)?)[ \t]*(?:kcal|calories?|cals?)\b/i, t);
  if (cal) out.calories = normNut('calories', cal);

  const pro = grab(/(?:^|[\n|,;\u2022\s])protein\s*[:\-]?\s*(\d+(?:\.\d+)?[ \t]*g?)/i, t)
    || grab(/(\d+(?:\.\d+)?[ \t]*g?)[ \t]*protein\b/i, t)
    || grab(/(?:^|[\s|/\u2022,])(\d+(?:\.\d+)?)[ \t]*g?[ \t]*P(?=\b|[\s|/\u2022,]|$)/, t);
  if (pro) out.protein = normNut('protein', pro);

  const cb = grab(/(?:^|[\n|,;\u2022\s])(?:total\s+)?(?:carbohydrates?|carbs?)\s*[:\-]?\s*(\d+(?:\.\d+)?[ \t]*g?)/i)
    || grab(/(\d+(?:\.\d+)?[ \t]*g?)[ \t]*(?:carbohydrates?|carbs?)\b/i)
    || grab(/(?:^|[\s|/\u2022,])(\d+(?:\.\d+)?)[ \t]*g?[ \t]*C(?=\b|[\s|/\u2022,]|$)/, t);
  if (cb) out.carbs = normNut('carbs', cb);

  const ft = grab(/(?:^|[\n|,;\u2022\s])(?:total\s+)?fat\s*[:\-]?\s*(\d+(?:\.\d+)?[ \t]*g?)/i)
    || grab(/(\d+(?:\.\d+)?[ \t]*g?)[ \t]*(?:total\s+)?fat\b/i)
    || grab(/(?:^|[\s|/\u2022,])(\d+(?:\.\d+)?)[ \t]*g?[ \t]*F(?=\b|[\s|/\u2022,]|$)/, t);
  if (ft) out.fat = normNut('fat', ft);

  const fb = grab(/(?:^|[\n|,;\u2022\s])(?:dietary\s+)?fiber\s*[:\-]?\s*(\d+(?:\.\d+)?[ \t]*g?)/i, t)
    || grab(/(\d+(?:\.\d+)?[ \t]*g?)[ \t]*(?:dietary\s+)?fiber\b/i, t);
  if (fb) out.fiber = normNut('fiber', fb);

  const sg = grab(/(?:^|[\n|,;\u2022\s])(?:total\s+)?sugars?\s*[:\-]?\s*(\d+(?:\.\d+)?[ \t]*g?)/i)
    || grab(/(\d+(?:\.\d+)?[ \t]*g?)[ \t]*(?:total\s+)?sugars?\b/i);
  if (sg) out.sugar = normNut('sugar', sg);

  const na = grab(/(?:^|[\n|,;\u2022\s])sodium\s*[:\-]?\s*(\d+(?:\.\d+)?[ \t]*m?g?)/i, t)
    || grab(/(\d+(?:\.\d+)?[ \t]*m?g?)[ \t]*sodium\b/i, t);
  if (na) out.sodium = normNut('sodium', na);

  return out;
}

function parseBody(raw) {
  const txt = String(raw || '').replace(/\r\n/g, '\n').trim();
  let prep = '';
  let cook = '';
  const nutrition = {};
  let notes = '';
  const lines = txt.split('\n');

  while (lines.length) {
    const first = (lines[0] || '').trim();
    if (!first) {
      lines.shift();
      continue;
    }
    if (/^(?:prep|cook)\s*:/i.test(first)) {
      const pm = first.match(/prep\s*:\s*([^|]+)/i);
      const cm = first.match(/cook\s*:\s*([^|]+)/i);
      if (pm) prep = pm[1].trim();
      if (cm) cook = cm[1].trim();
      lines.shift();
      continue;
    }
    if (/^nutrition(?:\s+(?:facts|info(?:rmation)?))?\s*:/i.test(first)) {
      Object.assign(nutrition, parseNutrition(first));
      lines.shift();
      continue;
    }
    break;
  }

  let body = lines.join('\n').trim();
  const nm = body.match(/(?:^|\n)[ \t]*nutrition(?:\s+(?:facts|info(?:rmation)?))?[ \t]*(?::[ \t]*|\n)([\s\S]*?)(?=(?:\n[ \t]*(?:ingredients|directions|instructions|steps|method|(?:cooks?[ \t]+)?notes?|tips?)[ \t]*:?[ \t]*(?:\n|$))|$)/i);
  if (nm) {
    Object.assign(nutrition, parseNutrition(nm[1]));
    body = body.replace(nm[0], '\n').trim();
  }

  const ntm = body.match(/(?:^|\n)[ \t]*(?:(?:cooks?[ \t]+)?notes?|tips?)[ \t]*(?::[ \t]*|\n)([\s\S]*?)(?=(?:\n[ \t]*(?:ingredients|directions|instructions|steps|method|nutrition(?:\s+(?:facts|info(?:rmation)?))?)[ \t]*:?[ \t]*(?:\n|$))|$)/i);
  if (ntm) {
    notes = ntm[1].trim();
    body = body.replace(ntm[0], '\n').trim();
  }

  const im = body.match(/(?:^|\n)[ \t]*ingredients[ \t]*:?[ \t]*\n([\s\S]*?)(?=(?:\n[ \t]*(?:directions|instructions|steps|method)[ \t]*:?[ \t]*(?:\n|$))|$)/i);
  const dm = body.match(/(?:^|\n)[ \t]*(?:directions|instructions|steps|method)[ \t]*:?[ \t]*\n([\s\S]*)$/i);

  let ingredients = [];
  let directions = [];
  if (im || dm) {
    if (im) ingredients = im[1].split('\n').map(cleanLine).filter(Boolean);
    if (dm) directions = dm[1].split('\n').map(cleanLine).filter(Boolean);
  } else if (body) {
    directions = body.split('\n').map((l) => l.trim()).filter(Boolean);
  }

  return { prep, cook, nutrition, notes, ingredients, directions, raw: txt };
}

function buildBody(prep, cook, ingT, dirT, nutObj, notesT) {
  const parts = [];
  const hdr = [];
  const meta = [];
  if (prep.trim()) meta.push(`Prep: ${prep.trim()}`);
  if (cook.trim()) meta.push(`Cook: ${cook.trim()}`);
  if (meta.length) hdr.push(meta.join(' | '));

  const np = [];
  NUT_FIELDS.forEach((f) => {
    const v = normNut(f.k, nutObj && nutObj[f.k]);
    if (v) np.push(`${f.k === 'calories' ? 'Calories' : f.l}: ${v}`);
  });
  if (np.length) hdr.push(`Nutrition: ${np.join(' | ')}`);
  if (hdr.length) parts.push(hdr.join('\n'));

  const ings = ingT.split('\n').map((l) => l.replace(/^\s*[-*\u2022]\s*/, '').trim()).filter(Boolean);
  const dirs = dirT.split('\n').map((l) => l.replace(/^\s*(?:\d+[.)]\s*|[-*\u2022]\s*)/, '').trim()).filter(Boolean);
  if (ings.length) parts.push(`Ingredients:\n${ings.map((x) => `- ${x}`).join('\n')}`);
  if (dirs.length) parts.push(`Directions:\n${dirs.map((x, i) => `${i + 1}. ${x}`).join('\n')}`);
  if (notesT && notesT.trim()) parts.push(`Notes:\n${notesT.trim()}`);

  return parts.join('\n\n');
}

async function sendToLow(items) {
  if (!items.length) return 0;
  if (typeof window.requirePin === 'function' && !window.requirePin()) return 0;
  let added = 0;
  for (const raw of items) {
    const val = String(raw || '').trim();
    if (!val) continue;
    try {
      await api('groceries', {
        method: 'POST',
        body: JSON.stringify({ item: val, category: 'Pantry', checked: false })
      });
      added += 1;
    } catch {}
  }
  return added;
}

function injectStyles() {
  if (document.getElementById('fhRecipesModuleStyles')) return;
  const style = document.createElement('style');
  style.id = 'fhRecipesModuleStyles';
  style.textContent = `
    .fh-nutr-subhead {
      width: 100%;
      flex-basis: 100%;
      font-size: 0.74rem;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--fh-muted);
      margin: 6px 0 2px;
    }
    #fhRecipesCard {
      background: var(--fh-surface);
      border: 1px solid var(--fh-border);
      border-radius: 16px;
      padding: 16px;
      margin-bottom: 16px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.04);
      color: var(--fh-text);
    }
    .fh-rec-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 10px;
    }
    .fh-rec-head h2 {
      margin: 0;
      font-size: 1.15rem;
    }
    #fhRecAddBtn {
      padding: 6px 12px;
      border-radius: 10px;
      font-weight: 700;
      cursor: pointer;
    }
    #fhRecSearch {
      width: 100%;
      margin-bottom: 10px;
      background: var(--fh-surface-alt);
      color: var(--fh-text);
      border: 1px solid var(--fh-border);
      border-radius: 10px;
      padding: 9px 12px;
    }
    .fh-rec-cat-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .fh-rec-cat-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      border-radius: 12px;
      border: 1px solid var(--fh-border);
      background: var(--fh-surface-alt);
      color: var(--fh-text);
      font-weight: 600;
      cursor: pointer;
    }
    .fh-rec-count {
      font-size: 0.78rem;
      color: var(--fh-muted);
    }
    .fh-rec-subbar {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 10px;
    }
    .fh-rec-back-btn {
      padding: 5px 10px;
      border-radius: 8px;
      cursor: pointer;
    }
    .fh-rec-item {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      text-align: left;
      padding: 10px 12px;
      margin-bottom: 8px;
      border-radius: 12px;
      border: 1px solid var(--fh-border);
      background: var(--fh-surface-alt);
      color: var(--fh-text);
      cursor: pointer;
    }
    .fh-rec-item-title {
      display: block;
      font-weight: 700;
    }
    .fh-rec-item-meta {
      display: block;
      font-size: 0.8rem;
      color: var(--fh-muted);
    }
    .fh-rec-tag {
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 0.76rem;
      font-weight: 700;
      background: var(--fh-accent-soft);
      color: var(--fh-text);
      border: 1px solid var(--fh-border);
      flex-shrink: 0;
    }
    .fh-rec-empty {
      padding: 12px;
      border-radius: 12px;
      background: var(--fh-surface-alt);
      color: var(--fh-muted);
      font-size: 0.9rem;
    }
    #fhRecBackdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.55);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 9999;
      padding: 16px;
    }
    #fhRecBackdrop.open {
      display: flex;
    }
    #fhRecModal {
      width: 100%;
      max-width: 640px;
      max-height: 90vh;
      overflow-y: auto;
      background: var(--fh-surface);
      color: var(--fh-text);
      border: 1px solid var(--fh-border);
      border-radius: 16px;
      padding: 18px;
      box-shadow: 0 18px 48px rgba(0, 0, 0, 0.35);
    }
    .fh-rec-modal-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
    }
    .fh-rec-modal-head h3 {
      margin: 0 0 6px;
    }
    #fhRecMetaRow, #fhRecNutRow {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 6px;
    }
    .fh-rec-time-pill, .fh-rec-nut-pill {
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 0.78rem;
      background: var(--fh-surface-alt);
      border: 1px solid var(--fh-border);
    }
    .fh-rec-step-tabs {
      display: flex;
      gap: 8px;
      margin-bottom: 12px;
    }
    .fh-rec-step-tab {
      flex: 1;
      padding: 8px 10px;
      border-radius: 10px;
      border: 1px solid var(--fh-border);
      background: var(--fh-surface-alt);
      color: var(--fh-text);
      font-weight: 700;
      cursor: pointer;
    }
    .fh-rec-step-tab.active {
      background: var(--fh-accent);
      color: var(--fh-accent-text);
      border-color: var(--fh-accent);
    }
    .fh-rec-hint-row, .fh-rec-label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.82rem;
      color: var(--fh-muted);
      margin-bottom: 6px;
    }
    .fh-rec-link-btn {
      padding: 3px 8px;
      border-radius: 8px;
      font-size: 0.78rem;
      cursor: pointer;
    }
    .fh-rec-check-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 10px;
      border: 1px solid var(--fh-border);
      background: var(--fh-surface-alt);
      margin-bottom: 6px;
      cursor: pointer;
    }
    .fh-rec-check-row.done span {
      text-decoration: line-through;
      opacity: 0.65;
    }
    .fh-rec-step-card {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--fh-border);
      background: var(--fh-surface-alt);
      margin-bottom: 8px;
      cursor: pointer;
    }
    .fh-rec-step-card.done {
      opacity: 0.6;
      text-decoration: line-through;
    }
    .fh-rec-step-num {
      width: 24px;
      height: 24px;
      border-radius: 999px;
      background: var(--fh-accent-soft);
      border: 1px solid var(--fh-border);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 0.78rem;
      font-weight: 700;
      flex-shrink: 0;
    }
    .fh-rec-send-btn {
      width: 100%;
      margin-top: 8px;
      padding: 9px 12px;
      border-radius: 10px;
      font-weight: 700;
      cursor: pointer;
    }
    .fh-rec-notes-box {
      margin-top: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      background: var(--fh-surface-alt);
      border: 1px solid var(--fh-border);
    }
    .fh-rec-notes-title {
      font-size: 0.76rem;
      font-weight: 700;
      text-transform: uppercase;
      color: var(--fh-muted);
      margin-bottom: 4px;
    }
    .fh-rec-notes-text {
      white-space: pre-wrap;
      font-size: 0.88rem;
    }
    .fh-rec-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 14px;
    }
    .fh-rec-spacer {
      margin-right: auto;
    }
    .fh-rec-two-col {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .fh-rec-nut-toggle {
      padding: 4px 10px;
      border-radius: 8px;
      font-size: 0.78rem;
      cursor: pointer;
    }
    .fh-rec-nut-box {
      margin-top: 8px;
      padding: 10px;
      border-radius: 12px;
      border: 1px solid var(--fh-border);
      background: var(--fh-surface-alt);
    }
    .fh-rec-nut-paste-row {
      display: flex;
      gap: 8px;
      margin-bottom: 8px;
    }
    .fh-rec-nut-hint {
      font-size: 0.78rem;
      color: var(--fh-muted);
      margin-bottom: 8px;
    }
    .fh-rec-nut-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .fh-rec-nut-input-pill {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px;
      border-radius: 8px;
      border: 1px solid var(--fh-border);
      background: var(--fh-surface);
      font-size: 0.78rem;
    }
    .fh-rec-nut-input-pill input {
      width: 100%;
      border: none;
      background: transparent;
      color: var(--fh-text);
      outline: none;
    }
  `;
  document.head.appendChild(style);
}

function ensureCard() {
  let c = document.getElementById('fhRecipesCard');
  if (c) return c;
  c = document.createElement('section');
  c.id = 'fhRecipesCard';
  c.className = 'card';
  c.innerHTML = '<div class="fh-rec-head"><h2>Family Recipes</h2><button type="button" id="fhRecAddBtn">+ Add Recipe</button></div><input type="search" id="fhRecSearch" placeholder="Search title, tag, or ingredient..." autocomplete="off" /><div id="fhRecList"></div>';
  const nh = Array.from(document.querySelectorAll('h2')).find((h) => /notice board/i.test(h.textContent || ''));
  const nc = nh ? nh.closest('section,.card') : null;
  if (nc && nc.parentNode) nc.parentNode.insertBefore(c, nc.nextSibling);
  else (document.querySelector('main') || document.body).appendChild(c);
  document.getElementById('fhRecAddBtn').addEventListener('click', () => openForm(null));
  document.getElementById('fhRecSearch').addEventListener('input', renderList);
  return c;
}

function readNutInputs() {
  const o = {};
  NUT_FIELDS.forEach((f) => {
    const el = document.getElementById(`fhRecNut_${f.k}`);
    if (el && el.value.trim()) o[f.k] = normNut(f.k, el.value);
  });
  return o;
}

function updateNutToggle() {
  const cnt = Object.keys(readNutInputs()).length;
  const btn = document.getElementById('fhRecNutToggle');
  if (!btn) return;
  btn.classList.toggle('has-data', cnt > 0);
  btn.textContent = nutOpen
    ? (cnt ? `Nutrition (${cnt}) \u25be` : 'Hide Nutrition \u25be')
    : (cnt ? `Nutrition (${cnt}) +` : '+ Nutrition');
}

function setNutOpen(open) {
  nutOpen = !!open;
  const bx = document.getElementById('fhRecNutBox');
  if (bx) bx.style.display = nutOpen ? 'block' : 'none';
  updateNutToggle();
}

function fillNutInputs(nut, clearFirst) {
  NUT_FIELDS.forEach((f) => {
    const el = document.getElementById(`fhRecNut_${f.k}`);
    if (!el) return;
    if (clearFirst) el.value = (nut && nut[f.k]) ? nut[f.k] : '';
    else if (nut && nut[f.k]) el.value = nut[f.k];
  });
  updateNutToggle();
}

function setFormStep(s) {
  if (s === 2 && !document.getElementById('fhRecTitleInput').value.trim()) {
    alert('Please enter a recipe title first.');
    document.getElementById('fhRecTitleInput').focus();
    return;
  }
  formStep = s;
  document.getElementById('fhRecFTab1').classList.toggle('active', s === 1);
  document.getElementById('fhRecFTab2').classList.toggle('active', s === 2);
  document.getElementById('fhRecFormStep1').style.display = s === 1 ? 'flex' : 'none';
  document.getElementById('fhRecFormStep2').style.display = s === 2 ? 'flex' : 'none';
  if (s === 2) setTimeout(() => document.getElementById('fhRecIngInput')?.focus(), 30);
}

function setViewStep(s) {
  viewStep = s;
  document.getElementById('fhRecVTab1').classList.toggle('active', s === 1);
  document.getElementById('fhRecVTab2').classList.toggle('active', s === 2);
  document.getElementById('fhRecViewStep1').style.display = s === 1 ? 'block' : 'none';
  document.getElementById('fhRecViewStep2').style.display = s === 2 ? 'block' : 'none';
  document.getElementById('fhRecViewNextBtn').textContent = s === 1 ? 'Next: Directions \u2192' : '\u2190 Ingredients';
}

function renderViewSteps() {
  if (!activeRecipe || !parsedActive) return;
  const all = loadChecks();
  const rc = all[activeRecipe.id] || { ing: {}, dir: {} };
  const ings = parsedActive.ingredients;
  const dirs = parsedActive.directions;

  document.getElementById('fhRecVTab1').textContent = `1. Ingredients${ings.length ? ` (${ings.length})` : ''}`;
  document.getElementById('fhRecVTab2').textContent = `2. Directions${dirs.length ? ` (${dirs.length})` : ''}`;

  const il = document.getElementById('fhRecIngList');
  const sb = document.getElementById('fhRecSendMissingBtn');
  il.innerHTML = '';
  if (!ings.length) {
    const e = document.createElement('div');
    e.className = 'fh-rec-empty';
    e.textContent = 'No separate ingredients list yet. Tap Edit to split them, or switch to Directions.';
    il.appendChild(e);
    sb.style.display = 'none';
  } else {
    ings.forEach((txt, idx) => {
      const lab = document.createElement('label');
      lab.className = `fh-rec-check-row${rc.ing[idx] ? ' done' : ''}`;
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!rc.ing[idx];
      const sp = document.createElement('span');
      sp.textContent = txt;
      cb.addEventListener('change', () => {
        const a = loadChecks();
        a[activeRecipe.id] = a[activeRecipe.id] || { ing: {}, dir: {} };
        a[activeRecipe.id].ing[idx] = cb.checked;
        saveChecks(a);
        renderViewSteps();
      });
      lab.appendChild(cb);
      lab.appendChild(sp);
      il.appendChild(lab);
    });
    const miss = ings.filter((_, i) => !rc.ing[i]);
    sb.style.display = 'block';
    sb.disabled = !miss.length;
    sb.textContent = miss.length ? `+ Send Missing to Running Low (${miss.length})` : 'All Ingredients Checked \u2713';
  }

  const dl = document.getElementById('fhRecDirList');
  dl.innerHTML = '';
  if (!dirs.length) {
    const e = document.createElement('div');
    e.className = 'fh-rec-empty';
    e.textContent = 'No directions saved yet.';
    dl.appendChild(e);
  } else {
    dirs.forEach((txt, idx) => {
      const d = document.createElement('div');
      d.className = `fh-rec-step-card${rc.dir[idx] ? ' done' : ''}`;
      const n = document.createElement('span');
      n.className = 'fh-rec-step-num';
      n.textContent = String(idx + 1);
      const t = document.createElement('span');
      t.textContent = txt;
      d.addEventListener('click', () => {
        const a = loadChecks();
        a[activeRecipe.id] = a[activeRecipe.id] || { ing: {}, dir: {} };
        a[activeRecipe.id].dir[idx] = !a[activeRecipe.id].dir[idx];
        saveChecks(a);
        renderViewSteps();
      });
      d.appendChild(n);
      d.appendChild(t);
      dl.appendChild(d);
    });
  }
}

function ensureModal() {
  let bd = document.getElementById('fhRecBackdrop');
  if (bd) return bd;
  bd = document.createElement('div');
  bd.id = 'fhRecBackdrop';
  const opts = TAGS.map((t) => `<option value="${t}">${t}</option>`).join('');
  const nutPills = NUT_FIELDS.map((f) => `<div class="fh-rec-nut-input-pill"><span>${f.l}</span><input type="text" id="fhRecNut_${f.k}" data-nut="${f.k}" placeholder="${f.ph}" autocomplete="off" /></div>`).join('');

  bd.innerHTML = `
    <div id="fhRecModal" role="dialog" aria-modal="true">
      <div class="fh-rec-modal-head">
        <div>
          <h3 id="fhRecModalTitle">Recipe</h3>
          <div id="fhRecMetaRow"></div>
          <div id="fhRecNutRow" style="display:none"></div>
        </div>
        <button type="button" id="fhRecCloseBtn">Close</button>
      </div>
      <div id="fhRecViewWrap" style="display:none">
        <div class="fh-rec-step-tabs">
          <button type="button" class="fh-rec-step-tab active" id="fhRecVTab1">1. Ingredients</button>
          <button type="button" class="fh-rec-step-tab" id="fhRecVTab2">2. Directions</button>
        </div>
        <div id="fhRecViewStep1">
          <div class="fh-rec-hint-row">
            <span>Check off what you have on hand</span>
            <button type="button" class="fh-rec-link-btn" id="fhRecResetChecksBtn">Reset checks</button>
          </div>
          <div id="fhRecIngList"></div>
          <button type="button" class="fh-rec-send-btn" id="fhRecSendMissingBtn">+ Send Missing to Running Low</button>
        </div>
        <div id="fhRecViewStep2" style="display:none">
          <div class="fh-rec-hint-row"><span>Tap any step to mark it done as you cook</span></div>
          <div id="fhRecDirList"></div>
        </div>
        <div id="fhRecNotesBox" class="fh-rec-notes-box" style="display:none">
          <div class="fh-rec-notes-title">Notes</div>
          <div id="fhRecNotesText" class="fh-rec-notes-text"></div>
        </div>
        <div class="fh-rec-actions">
          <button type="button" class="primary fh-rec-spacer" id="fhRecViewNextBtn">Next: Directions \u2192</button>
          <button type="button" id="fhRecCopyBtn">Copy</button>
          <button type="button" id="fhRecEditBtn">Edit</button>
          <button type="button" class="danger" id="fhRecDeleteBtn">Delete</button>
        </div>
      </div>
      <div id="fhRecForm" style="display:none">
        <div class="fh-rec-step-tabs">
          <button type="button" class="fh-rec-step-tab active" id="fhRecFTab1">1. Basics</button>
          <button type="button" class="fh-rec-step-tab" id="fhRecFTab2">2. Ingredients &amp; Steps</button>
        </div>
        <div id="fhRecFormStep1" style="display:flex;flex-direction:column;gap:10px">
          <div><label for="fhRecTitleInput">Recipe Title</label><input id="fhRecTitleInput" type="text" placeholder="e.g., Smoked Turkey Brine" /></div>
          <div><label for="fhRecTagSelect">Category / Tag</label><select id="fhRecTagSelect">${opts}</select></div>
          <div class="fh-rec-two-col">
            <div><label for="fhRecPrepInput">Prep Time (optional)</label><input id="fhRecPrepInput" type="text" placeholder="e.g., 15 min" /></div>
            <div><label for="fhRecCookInput">Cook Time (optional)</label><input id="fhRecCookInput" type="text" placeholder="e.g., 30 min" /></div>
          </div>
          <div>
            <div class="fh-rec-label-row"><label style="margin:0">Nutrition (optional)</label><button type="button" class="fh-rec-nut-toggle" id="fhRecNutToggle">+ Nutrition</button></div>
            <div id="fhRecNutBox" class="fh-rec-nut-box" style="display:none">
              <div class="fh-rec-nut-paste-row">
                <input type="text" id="fhRecNutPaste" placeholder="Paste nutrition info here to auto-fill pills..." autocomplete="off" />
                <button type="button" id="fhRecNutFillBtn">Fill</button>
              </div>
              <div id="fhRecNutHint" class="fh-rec-nut-hint"></div>
              <div class="fh-rec-nut-grid">${nutPills}</div>
            </div>
          </div>
          <div class="fh-rec-actions">
            <button type="button" id="fhRecCancelBtn">Cancel</button>
            <button type="button" class="primary" style="margin-left:auto" id="fhRecFormNextBtn">Next: Ingredients \u2192</button>
          </div>
        </div>
        <div id="fhRecFormStep2" style="display:none;flex-direction:column;gap:10px">
          <div>
            <div class="fh-rec-label-row"><label for="fhRecIngInput" style="margin:0">Ingredients (one per line)</label><button type="button" class="fh-rec-link-btn" id="fhRecAutoSplitBtn">Auto-Split Paste</button></div>
            <textarea id="fhRecIngInput" rows="5" placeholder="2 lb chicken breast&#10;1 tbsp olive oil"></textarea>
          </div>
          <div><label for="fhRecDirInput">Directions (one step per line)</label><textarea id="fhRecDirInput" rows="5" placeholder="Preheat oven to 400F&#10;Bake 20-25 min until 165F"></textarea></div>
          <div><label for="fhRecNotesInput">Notes (optional)</label><textarea id="fhRecNotesInput" rows="3" placeholder="Tweaks, substitutions, internal temps, or serving notes..."></textarea></div>
          <div class="fh-rec-actions">
            <button type="button" id="fhRecFormBackBtn">\u2190 Back</button>
            <button type="button" class="primary" style="margin-left:auto" id="fhRecSaveBtn">Save Recipe</button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(bd);
  const close = () => bd.classList.remove('open');
  bd.addEventListener('click', (e) => {
    if (e.target === bd || e.target.id === 'fhRecCloseBtn' || e.target.id === 'fhRecCancelBtn') close();
  });
  document.getElementById('fhRecVTab1').addEventListener('click', () => setViewStep(1));
  document.getElementById('fhRecVTab2').addEventListener('click', () => setViewStep(2));
  document.getElementById('fhRecViewNextBtn').addEventListener('click', () => setViewStep(viewStep === 1 ? 2 : 1));
  document.getElementById('fhRecFTab1').addEventListener('click', () => setFormStep(1));
  document.getElementById('fhRecFTab2').addEventListener('click', () => setFormStep(2));
  document.getElementById('fhRecFormNextBtn').addEventListener('click', () => setFormStep(2));
  document.getElementById('fhRecFormBackBtn').addEventListener('click', () => setFormStep(1));
  document.getElementById('fhRecNutToggle').addEventListener('click', () => setNutOpen(!nutOpen));

  const applyNutText = (raw) => {
    const parsed = parseNutrition(raw);
    const cnt = Object.keys(parsed).length;
    const ht = document.getElementById('fhRecNutHint');
    if (cnt) {
      fillNutInputs(parsed, false);
      if (ht) ht.textContent = `Auto-filled ${cnt} nutrition pill${cnt === 1 ? '' : 's'}!`;
      setTimeout(() => { if (ht) ht.textContent = ''; }, 2400);
    } else if (ht) {
      ht.textContent = 'Could not detect stats — enter values in the pills below.';
      setTimeout(() => { if (ht) ht.textContent = ''; }, 2600);
    }
    return cnt;
  };

  const npInp = document.getElementById('fhRecNutPaste');
  npInp.addEventListener('paste', (e) => {
    const txt = (e.clipboardData || window.clipboardData)?.getData('text/plain') || '';
    if (!txt.trim()) return;
    e.preventDefault();
    applyNutText(txt);
    npInp.value = '';
  });
  document.getElementById('fhRecNutFillBtn').addEventListener('click', () => {
    if (!npInp.value.trim()) return;
    applyNutText(npInp.value);
    npInp.value = '';
  });
  npInp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (npInp.value.trim()) {
        applyNutText(npInp.value);
        npInp.value = '';
      }
    }
  });

  NUT_FIELDS.forEach((f) => {
    const inp = document.getElementById(`fhRecNut_${f.k}`);
    if (!inp) return;
    inp.addEventListener('input', updateNutToggle);
    inp.addEventListener('paste', (e) => {
      const txt = (e.clipboardData || window.clipboardData)?.getData('text/plain') || '';
      const parsed = parseNutrition(txt);
      const ks = Object.keys(parsed);
      if (ks.length >= 2 || (ks.length === 1 && (ks[0] !== f.k || /(?:cal|kcal|protein|carb|fat|fiber|sugar|sodium|serv)/i.test(txt)))) {
        e.preventDefault();
        applyNutText(txt);
      }
    });
  });

  ['fhRecTitleInput', 'fhRecPrepInput', 'fhRecCookInput'].forEach((id) => {
    document.getElementById(id).addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        setFormStep(2);
      }
    });
  });

  document.getElementById('fhRecAutoSplitBtn').addEventListener('click', () => {
    const ii = document.getElementById('fhRecIngInput');
    const di = document.getElementById('fhRecDirInput');
    const ni = document.getElementById('fhRecNotesInput');
    const src = (ii.value.trim() && di.value.trim()) ? `${ii.value}\n\n${di.value}` : (ii.value || di.value);
    const p = parseBody(src);
    if (p.prep && !document.getElementById('fhRecPrepInput').value) document.getElementById('fhRecPrepInput').value = p.prep;
    if (p.cook && !document.getElementById('fhRecCookInput').value) document.getElementById('fhRecCookInput').value = p.cook;
    if (Object.keys(p.nutrition).length) fillNutInputs(p.nutrition, false);
    if (p.notes && !ni.value.trim()) ni.value = p.notes;
    if (p.ingredients.length) ii.value = p.ingredients.join('\n');
    if (p.directions.length) di.value = p.directions.join('\n');
    const b = document.getElementById('fhRecAutoSplitBtn');
    b.textContent = 'Split!';
    setTimeout(() => { b.textContent = 'Auto-Split Paste'; }, 1200);
  });

  document.getElementById('fhRecResetChecksBtn').addEventListener('click', () => {
    if (!activeRecipe) return;
    const a = loadChecks();
    delete a[activeRecipe.id];
    saveChecks(a);
    renderViewSteps();
  });

  document.getElementById('fhRecSendMissingBtn').addEventListener('click', async () => {
    if (!activeRecipe || !parsedActive) return;
    const a = loadChecks();
    const rc = a[activeRecipe.id] || { ing: {} };
    const miss = parsedActive.ingredients.filter((_, i) => !rc.ing[i]);
    if (!miss.length) return;
    const b = document.getElementById('fhRecSendMissingBtn');
    b.disabled = true;
    b.textContent = 'Sending...';
    const n = await sendToLow(miss);
    b.textContent = n ? `Added ${n} to Running Low!` : 'Could not add items';
    setTimeout(() => renderViewSteps(), 1600);
  });

  document.getElementById('fhRecCopyBtn').addEventListener('click', async () => {
    if (!activeRecipe) return;
    const b = document.getElementById('fhRecCopyBtn');
    try {
      await navigator.clipboard.writeText(`${activeRecipe.title}\n\n${activeRecipe.body}`);
      b.textContent = 'Copied!';
      setTimeout(() => { b.textContent = 'Copy'; }, 1400);
    } catch {}
  });

  document.getElementById('fhRecEditBtn').addEventListener('click', () => {
    if (activeRecipe) openForm(activeRecipe);
  });

  document.getElementById('fhRecDeleteBtn').addEventListener('click', async () => {
    if (!activeRecipe) return;
    if (typeof window.requirePin === 'function' && !window.requirePin()) return;
    if (!confirm(`Delete "${activeRecipe.title}"?`)) return;
    const id = activeRecipe.id;
    recipes = recipes.filter((r) => r.id !== id);
    const a = loadChecks();
    delete a[id];
    saveChecks(a);
    renderList();
    close();
    try {
      await api(`recipes?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch {}
  });

  document.getElementById('fhRecSaveBtn').addEventListener('click', async () => {
    if (typeof window.requirePin === 'function' && !window.requirePin()) return;
    const title = document.getElementById('fhRecTitleInput').value.trim();
    const tag = document.getElementById('fhRecTagSelect').value || 'Dinner';
    let prep = document.getElementById('fhRecPrepInput').value.trim();
    let cook = document.getElementById('fhRecCookInput').value.trim();
    let ingT = document.getElementById('fhRecIngInput').value.trim();
    let dirT = document.getElementById('fhRecDirInput').value.trim();
    let notesT = document.getElementById('fhRecNotesInput').value.trim();
    let nutObj = readNutInputs();
    if (!title) {
      setFormStep(1);
      return;
    }
    if (!dirT && /(?:directions|instructions|steps|method|nutrition|notes?)\s*:?/i.test(ingT)) {
      const p = parseBody(ingT);
      if (!prep && p.prep) prep = p.prep;
      if (!cook && p.cook) cook = p.cook;
      if (!notesT && p.notes) notesT = p.notes;
      nutObj = Object.assign({}, p.nutrition, nutObj);
      if (p.ingredients.length) ingT = p.ingredients.join('\n');
      if (p.directions.length) dirT = p.directions.join('\n');
    }
    const body = buildBody(prep, cook, ingT, dirT, nutObj, notesT);
    if (!body) {
      alert('Please add ingredients or directions.');
      return;
    }
    const payload = { title, tag, body, updated_at: new Date().toISOString() };
    const eid = activeRecipe ? activeRecipe.id : null;
    close();
    try {
      if (eid) {
        await api(`recipes?id=eq.${encodeURIComponent(eid)}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(payload)
        });
      } else {
        await api('recipes', {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(payload)
        });
      }
      await loadRecipes();
    } catch {}
  });

  return bd;
}

function openView(rec) {
  activeRecipe = rec;
  parsedActive = parseBody(rec.body);
  const bd = ensureModal();
  document.getElementById('fhRecModalTitle').textContent = rec.title;
  const mr = document.getElementById('fhRecMetaRow');
  mr.innerHTML = '';
  const tg = document.createElement('span');
  tg.className = 'fh-rec-tag';
  tg.textContent = rec.tag || 'Dinner';
  mr.appendChild(tg);
  if (parsedActive.prep) {
    const sp = document.createElement('span');
    sp.className = 'fh-rec-time-pill';
    sp.textContent = `Prep: ${parsedActive.prep}`;
    mr.appendChild(sp);
  }
  if (parsedActive.cook) {
    const sc = document.createElement('span');
    sc.className = 'fh-rec-time-pill';
    sc.textContent = `Cook: ${parsedActive.cook}`;
    mr.appendChild(sc);
  }

  const nr = document.getElementById('fhRecNutRow');
  nr.innerHTML = '';
  let nCnt = 0;
  const sub = document.createElement('div');
  sub.className = 'fh-nutr-subhead';
  sub.textContent = 'Amount per serving';
  nr.appendChild(sub);
  NUT_FIELDS.forEach((f) => {
    if (f.k === 'servings') return;
    const val = parsedActive.nutrition && parsedActive.nutrition[f.k];
    if (!val) return;
    nCnt += 1;
    const sp = document.createElement('span');
    sp.className = 'fh-rec-nut-pill';
    const st = document.createElement('strong');
    st.textContent = val;
    sp.appendChild(st);
    if (f.v) sp.appendChild(document.createTextNode(` ${f.v}`));
    nr.appendChild(sp);
  });
  if (!nCnt) nr.innerHTML = '';
  nr.style.display = nCnt ? 'flex' : 'none';

  const nb = document.getElementById('fhRecNotesBox');
  const nt = document.getElementById('fhRecNotesText');
  if (parsedActive.notes) {
    nt.textContent = parsedActive.notes;
    nb.style.display = 'block';
  } else {
    nb.style.display = 'none';
  }

  document.getElementById('fhRecForm').style.display = 'none';
  document.getElementById('fhRecViewWrap').style.display = 'flex';
  renderViewSteps();
  setViewStep(parsedActive.ingredients.length ? 1 : 2);
  bd.classList.add('open');
}

function openForm(rec) {
  activeRecipe = rec || null;
  const bd = ensureModal();
  document.getElementById('fhRecModalTitle').textContent = rec ? 'Edit Recipe' : 'Add Recipe';
  document.getElementById('fhRecMetaRow').innerHTML = '';
  document.getElementById('fhRecNutRow').style.display = 'none';
  document.getElementById('fhRecViewWrap').style.display = 'none';
  document.getElementById('fhRecForm').style.display = 'flex';
  document.getElementById('fhRecTitleInput').value = rec ? rec.title : '';
  document.getElementById('fhRecTagSelect').value = (rec && TAGS.includes(rec.tag)) ? rec.tag : 'Dinner';
  const p = rec ? parseBody(rec.body) : { prep: '', cook: '', nutrition: {}, notes: '', ingredients: [], directions: [] };
  document.getElementById('fhRecPrepInput').value = p.prep;
  document.getElementById('fhRecCookInput').value = p.cook;
  document.getElementById('fhRecNutPaste').value = '';
  document.getElementById('fhRecNutHint').textContent = '';
  fillNutInputs(p.nutrition, true);
  setNutOpen(Object.keys(p.nutrition).length > 0);
  document.getElementById('fhRecIngInput').value = p.ingredients.join('\n');
  document.getElementById('fhRecDirInput').value = p.directions.join('\n');
  document.getElementById('fhRecNotesInput').value = p.notes || '';
  setFormStep(1);
  bd.classList.add('open');
  setTimeout(() => document.getElementById('fhRecTitleInput')?.focus(), 40);
}

function mkRecBtn(rec, showTag) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'fh-rec-item';
  const left = document.createElement('div');
  left.style.minWidth = '0';
  const ti = document.createElement('span');
  ti.className = 'fh-rec-item-title';
  ti.textContent = rec.title;
  left.appendChild(ti);
  const p = parseBody(rec.body);
  const tm = [p.prep ? `Prep ${p.prep}` : '', p.cook ? `Cook ${p.cook}` : ''].filter(Boolean).join(' \u00b7 ');
  if (tm) {
    const me = document.createElement('span');
    me.className = 'fh-rec-item-meta';
    me.textContent = tm;
    left.appendChild(me);
  }
  b.appendChild(left);
  if (showTag) {
    const tg = document.createElement('span');
    tg.className = 'fh-rec-tag';
    tg.textContent = rec.tag || 'Dinner';
    b.appendChild(tg);
  }
  b.addEventListener('click', () => openView(rec));
  return b;
}

function renderList() {
  ensureCard();
  const list = document.getElementById('fhRecList');
  const q = (document.getElementById('fhRecSearch')?.value || '').trim().toLowerCase();
  if (!list) return;
  list.innerHTML = '';

  if (!recipes.length) {
    const e = document.createElement('div');
    e.className = 'fh-rec-empty';
    e.textContent = 'No recipes saved yet. Tap + Add Recipe to add one.';
    list.appendChild(e);
    return;
  }

  if (q) {
    const f = recipes.filter((r) =>
      (r.title || '').toLowerCase().includes(q) ||
      (r.tag || '').toLowerCase().includes(q) ||
      (r.body || '').toLowerCase().includes(q)
    );
    if (!f.length) {
      const e = document.createElement('div');
      e.className = 'fh-rec-empty';
      e.textContent = 'No matching recipes.';
      list.appendChild(e);
      return;
    }
    f.forEach((r) => list.appendChild(mkRecBtn(r, true)));
    return;
  }

  if (selectedCat) {
    const f = selectedCat === '__ALL__' ? recipes : recipes.filter((r) => (r.tag || 'Dinner') === selectedCat);
    if (!f.length) {
      selectedCat = null;
      renderList();
      return;
    }
    const bar = document.createElement('div');
    bar.className = 'fh-rec-subbar';
    const bk = document.createElement('button');
    bk.type = 'button';
    bk.className = 'fh-rec-back-btn';
    bk.textContent = '\u2190 Categories';
    bk.addEventListener('click', () => {
      selectedCat = null;
      renderList();
    });
    const lbl = document.createElement('strong');
    lbl.textContent = `${selectedCat === '__ALL__' ? 'All Recipes' : selectedCat} (${f.length})`;
    bar.appendChild(bk);
    bar.appendChild(lbl);
    list.appendChild(bar);
    f.forEach((r) => list.appendChild(mkRecBtn(r, selectedCat === '__ALL__')));
    return;
  }

  const counts = {};
  recipes.forEach((r) => {
    const t = r.tag || 'Dinner';
    counts[t] = (counts[t] || 0) + 1;
  });
  const cats = TAGS.filter((t) => counts[t]).concat(Object.keys(counts).filter((t) => !TAGS.includes(t)));
  const grid = document.createElement('div');
  grid.className = 'fh-rec-cat-grid';
  const addBucket = (name, key, cnt) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fh-rec-cat-btn';
    const nm = document.createElement('span');
    nm.textContent = name;
    const ct = document.createElement('span');
    ct.className = 'fh-rec-count';
    ct.textContent = String(cnt);
    b.appendChild(nm);
    b.appendChild(ct);
    b.addEventListener('click', () => {
      selectedCat = key;
      renderList();
    });
    grid.appendChild(b);
  };
  addBucket('All Recipes', '__ALL__', recipes.length);
  cats.forEach((t) => addBucket(t, t, counts[t]));
  list.appendChild(grid);
}

async function loadRecipes() {
  try {
    const rows = await api('recipes?select=*&order=updated_at.desc');
    if (Array.isArray(rows)) {
      recipes = rows;
      renderList();
    }
  } catch {
    renderList();
  }
}

export function initRecipesModule() {
  injectStyles();
  ensureCard();
  ensureModal();
  renderList();
  loadRecipes();
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(loadRecipes, 15000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) loadRecipes();
  });
}