'use strict';

// ── Aufbau ──────────────────────────────────────────────────
const SVG_NS = 'http://www.w3.org/2000/svg';
const svg = document.getElementById('map');
const W = MAPDATA.width;
const H = MAPDATA.height;
svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

const KAT = {};
for (const k of KATEGORIEN) KAT[k.id] = k;
const byId = {};
for (const t of TERMS) byId[t.id] = t;

function projX(lon) { return (lon - MAPDATA.lonMin) * (W / (MAPDATA.lonMax - MAPDATA.lonMin)); }
function projY(lat) { return (MAPDATA.latMax - lat) * (H / (MAPDATA.latMax - MAPDATA.latMin)); }

function mk(tag, attrs, parent) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  if (parent) parent.appendChild(el);
  return el;
}

// Ebenen: Ozean → Land → Grenzen → Begriffe
const gRoot = mk('g', { id: 'viewport' }, svg);
mk('rect', { class: 'ocean', x: 0, y: 0, width: W, height: H }, gRoot);
mk('path', { class: 'land', d: MAPDATA.land.join(' ') }, gRoot);
const gBorders = mk('g', { class: 'borders' }, gRoot);
mk('path', { d: MAPDATA.borders.join(' ') }, gBorders);
const gTerms = mk('g', { id: 'terms' }, gRoot);
const gKat = {};
for (const k of KATEGORIEN) gKat[k.id] = mk('g', { 'data-kat': k.id }, gTerms);

function starPath(x, y, r) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const ang = -Math.PI / 2 + i * Math.PI / 5;
    pts.push((x + rad * Math.cos(ang)).toFixed(2) + ',' + (y + rad * Math.sin(ang)).toFixed(2));
  }
  return 'M' + pts.join('L') + 'Z';
}

function labelAnchor(t) {
  if (t.art === 'linie') return t.wege[Math.floor((t.wege.length - 1) / 2)];
  return [t.lon, t.lat];
}

const termEls = {}; // id -> { g, label, hlLabel }
function renderTerm(t) {
  const kat = KAT[t.kat];
  const g = mk('g', { class: 'term', 'data-id': t.id, 'data-kat': t.kat }, gKat[t.kat]);
  const color = kat.farbe;
  const entry = { g, label: null, hlLabel: null };

  if (t.art === 'linie') {
    const d = 'M' + t.wege.map(p => projX(p[0]).toFixed(1) + ' ' + projY(p[1]).toFixed(1)).join(' L');
    mk('path', { class: 'hit', d }, g);
    mk('path', {
      class: 'shape', d, stroke: color,
      'stroke-width': t.kat === 'fluesse' ? 2 : 2.5,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      'vector-effect': 'non-scaling-stroke'
    }, g);
  } else if (t.art === 'gipfel') {
    const x = projX(t.lon), y = projY(t.lat);
    mk('circle', { cx: x, cy: y, r: 9, fill: 'transparent' }, g);
    mk('path', { class: 'dotshape', d: `M${x},${y - 6} L${x - 5.5},${y + 4.5} L${x + 5.5},${y + 4.5} Z`, fill: color }, g);
  } else if (t.art === 'stadt') {
    mk('circle', { cx: projX(t.lon), cy: projY(t.lat), r: 8, fill: 'transparent' }, g);
    mk('circle', { class: 'dotshape', cx: projX(t.lon), cy: projY(t.lat), r: 3, fill: color }, g);
  } else if (t.art === 'punkt') {
    mk('circle', { cx: projX(t.lon), cy: projY(t.lat), r: 9, fill: 'transparent' }, g);
    mk('circle', { class: 'dotshape', cx: projX(t.lon), cy: projY(t.lat), r: 4.5, fill: color }, g);
  } else if (t.art === 'staat') {
    mk('circle', { cx: projX(t.hlLon), cy: projY(t.hlLat), r: 9, fill: 'transparent' }, g);
    mk('path', { class: 'hl-star', d: starPath(projX(t.hlLon), projY(t.hlLat), 6.5) }, g);
  }

  let cls = 'lbl';
  if (t.kat === 'staaten') cls += ' lbl-staat';
  else if (t.art === 'stadt') cls += ' lbl-stadt';
  else if (t.kat === 'meere') cls += ' lbl-meer';
  else if (t.kat === 'inseln') cls += ' lbl-insel';
  else if (t.kat === 'halbinseln') cls += ' lbl-halbinsel';
  const [lon, lat] = labelAnchor(t);
  const txt = mk('text', {
    class: cls, x: projX(lon) + 7, y: projY(lat) + 4,
    fill: t.kat === 'staaten' ? '#3d2154' : color
  }, g);
  txt.textContent = t.name;
  entry.label = txt;
  if (t.art === 'staat') {
    const ht = mk('text', { class: 'lbl lbl-hl', x: projX(t.hlLon) + 10, y: projY(t.hlLat) + 3.5, fill: '#6b5300' }, g);
    ht.textContent = t.hauptstadt;
    entry.hlLabel = ht;
  }
  termEls[t.id] = entry;
}
for (const t of TERMS) renderTerm(t);

// ── Namen aufdecken per Klick ───────────────────────────────
const revealedSet = new Set();
function revealTerm(t) {
  if (labelsOn) return; // bereits sichtbar
  const e = termEls[t.id];
  if (revealedSet.has(t.id)) {
    revealedSet.delete(t.id);
    if (e.label) e.label.classList.remove('lbl-reveal');
    if (e.hlLabel) e.hlLabel.classList.remove('lbl-reveal');
  } else {
    revealedSet.add(t.id);
    if (e.label) e.label.classList.add('lbl-reveal');
    if (e.hlLabel) e.hlLabel.classList.add('lbl-reveal');
  }
}
function clearReveals() {
  for (const id of revealedSet) {
    const e = termEls[id];
    if (e.label) e.label.classList.remove('lbl-reveal');
    if (e.hlLabel) e.hlLabel.classList.remove('lbl-reveal');
  }
  revealedSet.clear();
}

function showInfo(t) {
  const kat = KAT[t.kat];
  let html = `<strong>${t.name}</strong><br><span class="info-kat"><span class="dot" style="background:${kat.farbe}"></span>${kat.name}</span>`;
  if (t.art === 'staat') html += `<br>Hauptstadt: ${t.hauptstadt}`;
  if (t.info) html += `<br>${t.info}`;
  document.getElementById('info-content').innerHTML = html;
}

// ── Namen ein/aus ───────────────────────────────────────────
let labelsOn = false;
const btnLabels = document.getElementById('btn-labels');
function setLabels(on) {
  labelsOn = on;
  svg.classList.toggle('labels-off', !on);
  btnLabels.textContent = on ? 'Namen: AN' : 'Namen: AUS';
  if (!on) clearReveals();
}
btnLabels.addEventListener('click', () => setLabels(!labelsOn));
setLabels(false); // Standard: versteckt, Klick deckt einzeln auf

// ── Lernmodus ────────────────────────────────────────────────
let learnOn = false;
const learnPanel = document.getElementById('learn-panel');
const learnProgress = document.getElementById('learn-progress');
const btnLernen = document.getElementById('btn-lernen');

function updateLearnProgress() {
  if (!learnOn) return;
  const total = TERMS.filter(t => katEnabled[t.kat]).length;
  let revealed = 0;
  for (const id of revealedSet) if (katEnabled[byId[id].kat]) revealed++;
  learnProgress.textContent = total > 0 && revealed >= total
    ? `✔ Alle ${total} Begriffe aufgedeckt!`
    : `Aufgedeckt: ${revealed} von ${total}`;
}
function setLearn(on) {
  learnOn = on;
  if (on) {
    stopQuiz(); // Quiz und Lernmodus schließen sich aus
    setLabels(false); // alle Begriffe verstecken
    clearReveals();
    btnLabels.disabled = true;
    learnPanel.classList.remove('hidden');
    btnLernen.textContent = 'Lernmodus: AN';
    btnLernen.classList.add('active');
    if (window.matchMedia('(max-width: 768px)').matches) {
      learnPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  } else {
    learnPanel.classList.add('hidden');
    btnLernen.textContent = 'Lernmodus: AUS';
    btnLernen.classList.remove('active');
    btnLabels.disabled = false;
  }
  updateLearnProgress();
}
btnLernen.addEventListener('click', () => setLearn(!learnOn));
document.getElementById('btn-learn-hide').addEventListener('click', () => { clearReveals(); updateLearnProgress(); });
document.getElementById('btn-learn-stop').addEventListener('click', () => setLearn(false));

// ── Ebenen-UI ───────────────────────────────────────────────
const katEnabled = {};
const layerList = document.getElementById('layer-list');
for (const k of KATEGORIEN) {
  katEnabled[k.id] = true;
  const count = TERMS.filter(t => t.kat === k.id).length;
  const label = document.createElement('label');
  label.className = 'layer-row';
  label.innerHTML = `<input type="checkbox" checked><span class="dot" style="background:${k.farbe}"></span> ${k.name} <span class="layer-count">${count}</span>`;
  layerList.appendChild(label);
  label.querySelector('input').addEventListener('change', e => {
    katEnabled[k.id] = e.target.checked;
    gKat[k.id].style.display = e.target.checked ? '' : 'none';
    updateLearnProgress();
  });
}
document.getElementById('cb-borders').addEventListener('change', e => {
  gBorders.style.display = e.target.checked ? '' : 'none';
});

// ── Pan & Zoom (Maus, Touch, Pinch) ─────────────────────────
const view = { k: 1, x: 0, y: 0 };
function applyView() {
  gRoot.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.k})`);
}
function svgPoint(clientX, clientY) {
  const pt = svg.createSVGPoint();
  pt.x = clientX; pt.y = clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}
svg.addEventListener('wheel', e => {
  e.preventDefault();
  const p = svgPoint(e.clientX, e.clientY);
  const k2 = Math.min(15, Math.max(1, view.k * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
  view.x = p.x - (p.x - view.x) * (k2 / view.k);
  view.y = p.y - (p.y - view.y) * (k2 / view.k);
  view.k = k2;
  applyView();
}, { passive: false });

// Pointer Events: 1 Finger/Maus = Drag-Pan, 2 Finger = Pinch-Zoom
const pointers = new Map(); // pointerId -> [clientX, clientY]
let dragging = false, dragMoved = false, lastPos = null, startPos = null;
let lastPinchDist = null;

svg.addEventListener('pointerdown', e => {
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pointers.size === 1) {
    dragging = true; dragMoved = false;
    lastPos = [e.clientX, e.clientY];
    startPos = [e.clientX, e.clientY];
    svg.classList.add('dragging');
  } else if (pointers.size === 2) {
    dragging = false;
    svg.classList.remove('dragging');
    dragMoved = true; // Pinch ist niemals ein Tap
    const pts = [...pointers.values()];
    lastPinchDist = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
  }
});

window.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  const pts = [...pointers.values()];
  if (pts.length === 2 && lastPinchDist) {
    const dist = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
    if (dist > 0 && lastPinchDist > 0) {
      const mid = svgPoint((pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2);
      const k2 = Math.min(15, Math.max(1, view.k * dist / lastPinchDist));
      view.x = mid.x - (mid.x - view.x) * (k2 / view.k);
      view.y = mid.y - (mid.y - view.y) * (k2 / view.k);
      view.k = k2;
      lastPinchDist = dist;
      applyView();
    }
    return;
  }
  if (!dragging || pts.length !== 1) return;
  const dx = e.clientX - lastPos[0], dy = e.clientY - lastPos[1];
  lastPos = [e.clientX, e.clientY];
  if (Math.hypot(e.clientX - startPos[0], e.clientY - startPos[1]) > 6) dragMoved = true;
  const ctm = svg.getScreenCTM();
  view.x += dx / ctm.a;
  view.y += dy / ctm.d;
  applyView();
});

function endPointer(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  const pts = [...pointers.values()];
  lastPinchDist = null;
  if (pts.length === 1) {
    dragging = true; // nach Pinch: verbleibenden Finger weiterziehen
    lastPos = pts[0];
    startPos = pts[0];
  } else {
    dragging = false;
    svg.classList.remove('dragging');
    setTimeout(() => { dragMoved = false; }, 0);
  }
}
window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', endPointer);
document.getElementById('btn-reset').addEventListener('click', () => {
  view.k = 1; view.x = 0; view.y = 0;
  applyView();
});
applyView();

// ── Quiz ────────────────────────────────────────────────────
const quizPanel = document.getElementById('quiz-panel');
const quizTitle = document.getElementById('quiz-title');
const quizTask = document.getElementById('quiz-task');
const quizFeedback = document.getElementById('quiz-feedback');
const quizScoreEl = document.getElementById('quiz-score');
const answerRow = document.getElementById('quiz-answer-row');
const quizInput = document.getElementById('quiz-input');
let quiz = null;

function shuffled(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function clearTermClasses() {
  for (const id in termEls) {
    const e = termEls[id];
    e.g.classList.remove('quiz-target', 'quiz-correct');
    if (e.label) e.label.classList.remove('lbl-reveal');
    if (e.hlLabel) e.hlLabel.classList.remove('lbl-reveal');
  }
  revealedSet.clear();
}
function revealLabel(t) {
  const e = termEls[t.id];
  if (e.label) e.label.classList.add('lbl-reveal');
  if (e.hlLabel) e.hlLabel.classList.add('lbl-reveal');
}
function updateScore() {
  if (quiz) quizScoreEl.textContent = `Fragen: ${quiz.nFragen} · Richtig: ${quiz.nRichtig}`;
}
function startQuiz(mode) {
  const pool = TERMS.filter(t => katEnabled[t.kat]);
  if (!pool.length) { alert('Bitte zuerst in der Seitenleiste mindestens eine Ebene aktivieren.'); return; }
  if (learnOn) setLearn(false);
  stopQuiz();
  quiz = {
    mode, pool: shuffled(pool), idx: 0, target: null, lock: false,
    nFragen: 0, nRichtig: 0, revealed: false, tries: 0
  };
  svg.classList.add('labels-off');
  btnLabels.disabled = true;
  quizPanel.classList.remove('hidden');
  quizTitle.textContent = mode === 'a' ? 'Quiz A – Finde den Begriff' : 'Quiz B – Wie heißt das?';
  document.getElementById('btn-quiz-a').classList.toggle('active', mode === 'a');
  document.getElementById('btn-quiz-b').classList.toggle('active', mode === 'b');
  answerRow.classList.toggle('hidden', mode !== 'b');
  if (window.matchMedia('(max-width: 768px)').matches) {
    quizPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  nextQuestion();
}
function nextQuestion() {
  if (!quiz) return;
  clearTermClasses();
  quiz.lock = false; quiz.tries = 0; quiz.revealed = false;
  if (quiz.idx >= quiz.pool.length) { quiz.pool = shuffled(quiz.pool); quiz.idx = 0; }
  quiz.target = quiz.pool[quiz.idx];
  quiz.idx++;
  quizTask.textContent = quiz.mode === 'a'
    ? `Finde auf der Karte: „${quiz.target.name}“`
    : 'Wie heißt der markierte Begriff auf der Karte?';
  quizFeedback.textContent = '';
  quizFeedback.className = '';
  if (quiz.mode === 'b') {
    termEls[quiz.target.id].g.classList.add('quiz-target');
    quizInput.value = '';
    quizInput.focus();
  }
  updateScore();
}
function stopQuiz() {
  if (!quiz) return;
  clearTermClasses();
  quiz = null;
  quizPanel.classList.add('hidden');
  btnLabels.disabled = false;
  document.getElementById('btn-quiz-a').classList.remove('active');
  document.getElementById('btn-quiz-b').classList.remove('active');
  svg.classList.toggle('labels-off', !labelsOn);
}
function norm(s) {
  return s.toLowerCase()
    .replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u')
    .replace(/ß/g, 'ss').replace(/é/g, 'e').replace(/ñ/g, 'n')
    .replace(/[^a-z0-9]/g, '');
}
function candidates(t) {
  const names = [t.name, t.name.replace(/\(.*?\)/g, '')];
  return [...new Set(names)].map(norm).filter(s => s.length >= 3);
}
function answerResult(t, viaReveal) {
  quiz.lock = true;
  if (!viaReveal) quiz.nRichtig++;
  termEls[t.id].g.classList.add('quiz-correct');
  revealLabel(t);
  quizFeedback.textContent = viaReveal ? `Aufgedeckt: „${t.name}“` : 'Richtig! ✔';
  quizFeedback.className = viaReveal ? '' : 'ok';
  updateScore();
}
function checkB() {
  if (!quiz || quiz.lock) return;
  const val = norm(quizInput.value);
  if (!val) return;
  const cands = candidates(quiz.target);
  const ok = cands.some(c => c === val) || cands.some(c => val.length >= 4 && c.includes(val));
  if (ok) {
    answerResult(quiz.target, false);
  } else {
    quiz.tries++;
    quizFeedback.className = 'bad';
    quizFeedback.textContent = quiz.tries >= 2
      ? `Nochmal – Tipp: beginnt mit „${quiz.target.name.charAt(0).toUpperCase()}“ (${quiz.target.name.length} Zeichen)`
      : 'Leider falsch – noch einmal versuchen.';
  }
}

// Klick auf Begriffe: Info oder Quiz-A-Antwort
gTerms.addEventListener('click', e => {
  if (dragMoved) return;
  const g = e.target.closest('.term');
  if (!g) return;
  const t = byId[g.dataset.id];
  if (quiz && !quiz.lock && quiz.mode === 'a') {
    if (t.id === quiz.target.id) answerResult(t, quiz.revealed);
    else {
      quizFeedback.textContent = `Falsch – das war „${t.name}“. Weitersuchen…`;
      quizFeedback.className = 'bad';
    }
    return;
  }
  revealTerm(t);
  showInfo(t);
  if (learnOn) updateLearnProgress();
});

document.getElementById('btn-quiz-a').addEventListener('click', () => startQuiz('a'));
document.getElementById('btn-quiz-b').addEventListener('click', () => startQuiz('b'));
document.getElementById('btn-next').addEventListener('click', nextQuestion);
document.getElementById('btn-stop').addEventListener('click', stopQuiz);
document.getElementById('btn-check').addEventListener('click', checkB);
quizInput.addEventListener('keydown', e => { if (e.key === 'Enter') checkB(); });
document.getElementById('btn-reveal').addEventListener('click', () => {
  if (!quiz || quiz.lock) return;
  quiz.revealed = true;
  answerResult(quiz.target, true);
});