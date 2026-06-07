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
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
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
    let choices = [q.answer, ...q.options];
    if (state.shuffleOptions) choices = shuffle(choices);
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
  show("quiz-screen");
  renderQuestion();
}

/* ---------- render ---------- */
function renderQuestion() {
  const q = state.queue[state.index];
  const saved = state.answers[state.index];

  el("q-theme").textContent = q.theme;
  el("q-index").textContent = `Question ${state.index + 1} sur ${state.queue.length}`;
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
  updateHud();
  el("next-btn").focus();
}

/* ---------- navigation ---------- */
function prevQuestion() {
  if (state.index > 0) {
    state.index -= 1;
    renderQuestion();
  }
}

function nextQuestion() {
  // Only advance once the current question has been answered.
  if (!state.answers[state.index]) return;
  if (isLast()) {
    endQuiz();
    return;
  }
  state.index += 1;
  renderQuestion();
}

function updateNav() {
  el("prev-btn").classList.toggle("hidden", state.index === 0);

  const next = el("next-btn");
  const answered = !!state.answers[state.index];
  next.classList.toggle("hidden", !answered);
  next.textContent = isLast() ? "Voir le résultat →" : "Question suivante →";
}

/* ---------- HUD / progress ---------- */
function updateHud() {
  el("hud-progress").textContent = `${state.index + 1} / ${state.queue.length}`;
  el("hud-score").textContent = correctCount();
  const ans = answeredCount();
  el("hud-rate").textContent = ans ? `${Math.round((correctCount() / ans) * 100)}%` : "—";
}

function updateProgress() {
  const pct = ((state.index + 1) / state.queue.length) * 100;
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
  el("result-detail").textContent = `${good} bonne(s) réponse(s) sur ${total} question(s) répondue(s).`;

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

  if (e.key === "ArrowLeft" && state.index > 0) {
    prevQuestion();
    return;
  }
  if ((e.key === "Enter" || e.key === "ArrowRight") && !el("next-btn").classList.contains("hidden")) {
    nextQuestion();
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
