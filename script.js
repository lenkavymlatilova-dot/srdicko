const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

let me = null;
let deck = [];
let busy = false;
let chatWith = null;
let pollTimer = null;
let lastMatch = null;

// ---------- pomocné ----------
async function api(url, options = {}) {
  const res = await fetch(url, { credentials: "same-origin", ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && me) { me = null; showAuth(); }
    throw new Error(data.error || "Něco se pokazilo.");
  }
  return data;
}
const post = (url, body) => api(url, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

function show(id) {
  $$(".view").forEach(v => (v.hidden = v.id !== id));
  $$("#nav [data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === id));
  clearInterval(pollTimer);
}

// ---------- přihlášení a registrace ----------
function showAuth() {
  $("#nav").hidden = true;
  show("auth");
}

$$(".tab").forEach(tab => tab.addEventListener("click", () => {
  $$(".tab").forEach(t => t.classList.toggle("active", t === tab));
  $("#loginForm").hidden = tab.dataset.form !== "loginForm";
  $("#registerForm").hidden = tab.dataset.form !== "registerForm";
}));

$("#registerForm [name=photo]").addEventListener("change", e => {
  const file = e.target.files[0];
  if (!file) return;
  $("#preview").src = URL.createObjectURL(file);
  $("#preview").hidden = false;
  $("#previewText").hidden = true;
});

async function submitAuth(form, url, asJson) {
  const err = $(".error", form);
  err.textContent = "";
  try {
    if (asJson) {
      await post(url, Object.fromEntries(new FormData(form)));
    } else {
      await api(url, { method: "POST", body: new FormData(form) });
    }
    await start();
  } catch (e) {
    err.textContent = e.message;
  }
}
$("#loginForm").addEventListener("submit", e => { e.preventDefault(); submitAuth(e.target, "/api/login", true); });
$("#registerForm").addEventListener("submit", e => { e.preventDefault(); submitAuth(e.target, "/api/register", false); });

$("#logout").addEventListener("click", async () => {
  await post("/api/logout", {});
  me = null;
  showAuth();
});

$$("#nav [data-view]").forEach(b => b.addEventListener("click", () => {
  if (b.dataset.view === "discover") openDiscover();
  else openMatches();
}));

// ---------- objevování ----------
async function openDiscover() {
  show("discover");
  deck = await api("/api/deck");
  renderStack();
}
$("#reload").addEventListener("click", openDiscover);

function makeCard(p, isBack) {
  const card = el("article", { className: "card" + (isBack ? " back" : "") });
  const img = el("img", { src: p.photo, alt: `Fotka: ${p.name}` });
  const info = el("div", { className: "info" },
    el("h3", { textContent: `${p.name}, ${p.age}` }),
    el("div", { className: "city", textContent: p.city || "" }),
    el("p", { textContent: p.bio || "" }));
  card.append(img,
    el("span", { className: "stamp yes", textContent: "LÍBÍ" }),
    el("span", { className: "stamp no", textContent: "NE" }),
    info);
  return card;
}

function renderStack() {
  const stack = $("#stack");
  stack.replaceChildren();
  const hasCards = deck.length > 0;
  stack.hidden = !hasCards;
  $("#actions").hidden = !hasCards;
  $("#empty").hidden = hasCards;
  if (!hasCards) return;
  if (deck[1]) stack.append(makeCard(deck[1], true));
  const top = makeCard(deck[0], false);
  stack.append(top);
  attachDrag(top);
}

function attachDrag(card) {
  let startX = 0, dx = 0, active = false;
  const yes = $(".stamp.yes", card), no = $(".stamp.no", card);

  card.addEventListener("pointerdown", e => {
    if (busy) return;
    active = true; startX = e.clientX;
    card.classList.remove("snap");
    card.classList.add("dragging");
    card.setPointerCapture(e.pointerId);
  });
  card.addEventListener("pointermove", e => {
    if (!active) return;
    dx = e.clientX - startX;
    card.style.transform = `translateX(${dx}px) rotate(${dx / 20}deg)`;
    const k = Math.min(Math.abs(dx) / 100, 1);
    yes.style.opacity = dx > 0 ? k : 0;
    no.style.opacity = dx < 0 ? k : 0;
  });
  const end = () => {
    if (!active) return;
    active = false;
    card.classList.remove("dragging");
    if (dx > 100) decide(true);
    else if (dx < -100) decide(false);
    else {
      card.classList.add("snap");
      card.style.transform = "";
      yes.style.opacity = no.style.opacity = 0;
    }
    dx = 0;
  };
  card.addEventListener("pointerup", end);
  card.addEventListener("pointercancel", end);
}

async function decide(liked) {
  if (busy || !deck.length) return;
  busy = true;
  const profile = deck[0];
  const card = $("#stack").lastElementChild;
  $(liked ? ".stamp.yes" : ".stamp.no", card).style.opacity = 1;
  card.classList.add("fly");
  card.style.transform = `translateX(${liked ? 600 : -600}px) rotate(${liked ? 25 : -25}deg)`;

  let result = { match: null };
  try { result = await post("/api/swipe", { id: profile.id, liked }); } catch (e) { /* pokračuj dál */ }

  setTimeout(async () => {
    deck.shift();
    if (deck.length === 0) deck = await api("/api/deck").catch(() => []);
    busy = false;
    renderStack();
    if (result.match) showMatch(result.match);
  }, 350);
}
$("#btnLike").addEventListener("click", () => decide(true));
$("#btnNope").addEventListener("click", () => decide(false));
document.addEventListener("keydown", e => {
  if ($("#discover").hidden || !$("#matchModal").hidden) return;
  if (e.key === "ArrowRight") decide(true);
  if (e.key === "ArrowLeft") decide(false);
});

// ---------- shoda ----------
function showMatch(p) {
  lastMatch = p;
  $("#matchPhoto").src = p.photo;
  $("#matchText").textContent = `Ty a ${p.name} jste se oba zalíbili.`;
  $("#matchModal").hidden = false;
}
$("#matchClose").addEventListener("click", () => ($("#matchModal").hidden = true));
$("#matchWrite").addEventListener("click", () => {
  $("#matchModal").hidden = true;
  openChat(lastMatch);
});

async function openMatches() {
  show("matches");
  const list = await api("/api/matches");
  const ul = $("#matchList");
  ul.replaceChildren();
  $("#noMatches").hidden = list.length > 0;
  list.forEach(p => {
    const li = el("li", {},
      el("img", { src: p.photo, alt: "" }),
      el("div", {}, el("strong", { textContent: `${p.name}, ${p.age}` }),
        el("small", { textContent: p.city || "" })));
    li.addEventListener("click", () => openChat(p));
    ul.append(li);
  });
}

// ---------- chat ----------
async function loadMessages(scroll) {
  if (!chatWith) return;
  const msgs = await api(`/api/messages/${chatWith.id}`).catch(() => null);
  if (!msgs) return;
  const box = $("#messages");
  const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 40;
  box.replaceChildren(...msgs.map(m =>
    el("div", { className: "msg" + (m.from_id === me.id ? " me" : ""), textContent: m.text })));
  if (scroll || atEnd) box.scrollTop = box.scrollHeight;
}

function openChat(p) {
  chatWith = p;
  show("chat");
  $("#chatPhoto").src = p.photo;
  $("#chatName").textContent = p.name;
  $("#messages").replaceChildren();
  loadMessages(true);
  pollTimer = setInterval(() => loadMessages(false), 4000);
}
$("#backToMatches").addEventListener("click", openMatches);

$("#chatForm").addEventListener("submit", async e => {
  e.preventDefault();
  const input = e.target.elements.text;
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  try {
    await post(`/api/messages/${chatWith.id}`, { text });
    await loadMessages(true);
  } catch (err) {
    input.value = text;
  }
});

// ---------- start ----------
async function start() {
  try {
    me = await api("/api/me");
  } catch (e) {
    return showAuth();
  }
  $("#nav").hidden = false;
  openDiscover();
}
start();
