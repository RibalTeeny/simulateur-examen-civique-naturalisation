"use strict";

const KEYS = ["A", "B", "C", "D"];

const state = {
  bank: null,
  queue: [],        // questions for the current run
  answers: [],      // parallel to queue: null (unanswered) | { chosen, correct }
  index: 0,
  shuffleOptions: true,
};

const el = (id) => document.getElementById(id);

/* ---------- helpers ---------- */
function shuffle(arr, rand = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Deterministic PRNG seeded from a string: with "Mélanger les réponses" off,
// each question keeps the same order every time, but the answer is no
// longer always in position A.
function seededRandom(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function show(screen) {
  ["start-screen", "quiz-screen", "result-screen"].forEach((s) => {
    el(s).classList.toggle("hidden", s !== screen);
  });
}

const answeredCount = () => state.answers.filter(Boolean).length;
const correctCount = () => state.answers.filter((a) => a && a.correct).length;
const isLast = () => state.index + 1 >= state.queue.length;

/* ---------- init ---------- */
async function init() {
  try {
    // Relative path: works locally (served by Flask or any static server)
    // and on GitHub Pages where the file sits next to index.html.
    const res = await fetch("testbank_opus_answers1.json");
    if (!res.ok) throw new Error("HTTP " + res.status);
    state.bank = await res.json();
  } catch (e) {
    document.querySelector(".content").innerHTML =
      '<div class="card screen"><h2>Erreur</h2><p class="muted">Impossible de charger les questions. Le serveur Flask est-il lancé&nbsp;?</p></div>';
    return;
  }

  // Populate theme dropdown
  const sel = el("theme-select");
  const all = document.createElement("option");
  all.value = "__all__";
  all.textContent = "Tous les thèmes";
  sel.appendChild(all);
  state.bank.thematiques.forEach((t, i) => {
    const o = document.createElement("option");
    o.value = String(i);
    o.textContent = `${t.thematique} (${t.questions.length})`;
    sel.appendChild(o);
  });

  el("start-btn").addEventListener("click", startQuiz);
  el("prev-btn").addEventListener("click", prevQuestion);
  el("next-btn").addEventListener("click", nextQuestion);
  el("quit-btn").addEventListener("click", endQuiz);
  el("nav-toggle").addEventListener("click", () => toggleNavigator());
  el("nav-next-unanswered").addEventListener("click", jumpToNextUnanswered);
  el("nav-grid").addEventListener("click", (e) => {
    const b = e.target.closest(".nav-item");
    if (b) goTo(Number(b.dataset.index));
  });
  el("restart-btn").addEventListener("click", () => show("start-screen"));
  document.addEventListener("keydown", onKey);
}

/* ---------- build run ---------- */
function buildQueue() {
  const themeVal = el("theme-select").value;
  let pool = [];
  if (themeVal === "__all__") {
    state.bank.thematiques.forEach((t) =>
      t.questions.forEach((q) => pool.push({ ...q, theme: t.thematique }))
    );
  } else {
    const t = state.bank.thematiques[Number(themeVal)];
    pool = t.questions.map((q) => ({ ...q, theme: t.thematique }));
  }

  if (el("shuffle-q").checked) pool = shuffle(pool);

  const count = Number(el("count-select").value);
  if (count > 0 && count < pool.length) pool = pool.slice(0, count);

  // Pre-compute choices for each question (kept stable across navigation)
  return pool.map((q) => {
    const base = [q.answer, ...q.options];
    const choices = state.shuffleOptions ? shuffle(base) : shuffle(base, seededRandom(q.id));
    return { ...q, choices };
  });
}

function startQuiz() {
  state.shuffleOptions = el("shuffle-o").checked;
  state.queue = buildQueue();
  state.answers = new Array(state.queue.length).fill(null);
  state.index = 0;

  el("hud").classList.remove("hidden");
  el("progressbar").classList.remove("hidden");
  buildNavigator();
  toggleNavigator(false);
  show("quiz-screen");
  renderQuestion();
}

/* ---------- render ---------- */
function renderQuestion() {
  const q = state.queue[state.index];
  const saved = state.answers[state.index];

  el("q-theme").textContent = q.theme;
  el("q-index").textContent = `Question ${state.index + 1} / ${state.queue.length}`;
  el("q-text").textContent = q.question;

  const wrap = el("options");
  wrap.innerHTML = "";
  q.choices.forEach((choice, i) => {
    const btn = document.createElement("button");
    btn.className = "option";
    btn.dataset.value = choice;
    btn.innerHTML = `<span class="key">${KEYS[i]}</span><span class="label"></span>`;
    btn.querySelector(".label").textContent = choice;
    btn.addEventListener("click", () => selectAnswer(choice));
    wrap.appendChild(btn);
  });

  if (saved) {
    revealAnswer(saved.chosen, q);
  } else {
    el("feedback").classList.add("hidden");
    el("feedback-banner").className = "feedback-banner";
  }

  updateNav();
  updateProgress();
  updateHud();
  updateNavigator();
}

function revealAnswer(chosen, q) {
  const correct = chosen === q.answer;
  [...document.querySelectorAll(".option")].forEach((b) => {
    b.disabled = true;
    if (b.dataset.value === q.answer) b.classList.add("correct");
    else if (b.dataset.value === chosen) b.classList.add("wrong");
  });

  const banner = el("feedback-banner");
  banner.className = "feedback-banner " + (correct ? "ok" : "ko");
  banner.textContent = correct
    ? "✓ Bonne réponse !"
    : `✗ Mauvaise réponse — la bonne réponse était : ${q.answer}`;
  el("explanation-text").textContent = q.explanation || "(pas d'explication disponible)";
  el("feedback").classList.remove("hidden");
}

function selectAnswer(chosen) {
  if (state.answers[state.index]) return; // already answered
  const q = state.queue[state.index];
  const correct = chosen === q.answer;
  state.answers[state.index] = { chosen, correct };

  revealAnswer(chosen, q);
  updateNav();
  updateProgress();
  updateHud();
  updateNavigator();
  el("next-btn").focus();
}

/* ---------- navigation ---------- */
function goTo(i) {
  if (i < 0 || i >= state.queue.length) return;
  state.index = i;
  toggleNavigator(false);
  renderQuestion();
}

function prevQuestion() {
  if (state.index > 0) goTo(state.index - 1);
}

function nextQuestion() {
  // Unanswered questions can be skipped and revisited later.
  if (isLast()) {
    endQuiz();
    return;
  }
  goTo(state.index + 1);
}

function jumpToNextUnanswered() {
  const n = state.queue.length;
  for (let step = 1; step <= n; step++) {
    const i = (state.index + step) % n;
    if (!state.answers[i]) {
      goTo(i);
      return;
    }
  }
}

function updateNav() {
  el("prev-btn").classList.toggle("hidden", state.index === 0);

  const next = el("next-btn");
  const answered = !!state.answers[state.index];
  if (isLast()) next.textContent = "Voir le résultat →";
  else next.textContent = answered ? "Question suivante →" : "Passer →";
  next.classList.toggle("btn-primary", answered || isLast());
  next.classList.toggle("btn-ghost", !answered && !isLast());
}

/* ---------- question navigator ---------- */
function buildNavigator() {
  const grid = el("nav-grid");
  grid.innerHTML = "";
  state.queue.forEach((_, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "nav-item";
    b.dataset.index = String(i);
    b.setAttribute("role", "listitem");
    b.textContent = String(i + 1);
    grid.appendChild(b);
  });
}

function updateNavigator() {
  const items = el("nav-grid").children;
  for (let i = 0; i < items.length; i++) {
    const a = state.answers[i];
    const b = items[i];
    b.classList.toggle("current", i === state.index);
    b.classList.toggle("ok", !!a && a.correct);
    b.classList.toggle("ko", !!a && !a.correct);
    b.setAttribute("aria-current", i === state.index ? "true" : "false");
    b.title = `Question ${i + 1}` + (a ? (a.correct ? " — juste" : " — fausse") : " — non répondue");
  }
  const left = state.queue.length - answeredCount();
  el("nav-summary").textContent = `${answeredCount()} répondue(s) · ${left} restante(s)`;
  el("nav-next-unanswered").disabled = !state.answers.some((a, i) => !a && i !== state.index);
}

function toggleNavigator(force) {
  const panel = el("navigator");
  const open = force === undefined ? panel.classList.contains("hidden") : force;
  panel.classList.toggle("hidden", !open);
  el("nav-toggle").setAttribute("aria-expanded", String(open));
  el("nav-toggle").classList.toggle("open", open);
  if (open) {
    const cur = el("nav-grid").children[state.index];
    if (cur) cur.scrollIntoView({ block: "nearest" });
  }
}

/* ---------- HUD / progress ---------- */
function updateHud() {
  el("hud-progress").textContent = `${state.index + 1} / ${state.queue.length}`;
  el("hud-score").textContent = correctCount();
  const ans = answeredCount();
  el("hud-rate").textContent = ans ? `${Math.round((correctCount() / ans) * 100)}%` : "—";
}

function updateProgress() {
  // Based on answered questions, since jumping makes the position meaningless.
  const pct = (answeredCount() / state.queue.length) * 100;
  el("progressbar-fill").style.width = `${pct}%`;
}

/* ---------- result ---------- */
function endQuiz() {
  show("result-screen");
  el("progressbar-fill").style.width = "100%";

  const total = answeredCount();
  const good = correctCount();
  const pct = total ? Math.round((good / total) * 100) : 0;
  el("result-pct").textContent = `${pct}%`;
  const skipped = state.queue.length - total;
  el("result-detail").textContent =
    `${good} bonne(s) réponse(s) sur ${total} question(s) répondue(s).` +
    (skipped ? ` ${skipped} question(s) non répondue(s).` : "");

  let msg = "";
  if (pct >= 80) msg = "Excellent ! Tu es prêt(e). 🎉";
  else if (pct >= 60) msg = "Bien, continue à réviser les points manqués.";
  else msg = "Encore un peu de travail — relis les explications ci-dessous.";
  el("result-message").textContent = msg;

  const list = el("review-list");
  list.innerHTML = "";
  const wrong = [];
  state.answers.forEach((a, i) => {
    if (a && !a.correct) wrong.push({ q: state.queue[i], chosen: a.chosen });
  });

  if (wrong.length === 0) {
    const li = document.createElement("li");
    li.innerHTML = '<span class="empty">Aucune erreur. Bravo !</span>';
    list.appendChild(li);
  } else {
    wrong.forEach((w) => {
      const li = document.createElement("li");
      const q = document.createElement("div");
      q.className = "rl-q";
      q.textContent = w.q.question;
      const bad = document.createElement("div");
      bad.className = "rl-a bad";
      bad.textContent = `Ta réponse : ${w.chosen}`;
      const good = document.createElement("div");
      good.className = "rl-a";
      good.textContent = `Bonne réponse : ${w.q.answer}`;
      li.append(q, bad, good);
      list.appendChild(li);
    });
  }

  el("hud").classList.add("hidden");
}

/* ---------- keyboard ---------- */
function onKey(e) {
  if (el("quiz-screen").classList.contains("hidden")) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // Let a focused button handle Enter/Space natively (avoids double actions).
  if ((e.key === "Enter" || e.key === " ") && e.target.closest("button")) return;

  if (e.key === "Escape") {
    toggleNavigator(false);
    return;
  }
  if (e.key === "g" || e.key === "G") {
    toggleNavigator();
    return;
  }
  if (e.key === "ArrowLeft" && state.index > 0) {
    prevQuestion();
    return;
  }
  if (e.key === "ArrowRight" || e.key === "Enter") {
    // Skipping is fine, but never end the quiz on an unanswered last question by accident.
    const answered = !!state.answers[state.index];
    if ((e.key === "Enter" && answered) || (e.key === "ArrowRight" && (answered || !isLast()))) {
      nextQuestion();
    }
    return;
  }

  // A/B/C/D or 1-4 to answer (only when current question is unanswered)
  if (state.answers[state.index]) return;
  const buttons = [...document.querySelectorAll(".option")];
  if (!buttons.length) return;
  let idx = -1;
  const k = e.key.toUpperCase();
  if (KEYS.includes(k)) idx = KEYS.indexOf(k);
  else if (["1", "2", "3", "4"].includes(e.key)) idx = Number(e.key) - 1;
  if (idx >= 0 && idx < buttons.length) buttons[idx].click();
}

init();
