const $ = (selector, root = document) => root.querySelector(selector);
const setupPanel = $("#setup-panel");

const DAY = 86400000;
// Mock context budget in turns. Compaction is offered at 75% and keeps a raw tail.
const BUDGET_TURNS = 12;
const COMPACT_AT = 0.75;

const DEFAULT_PENDING = {
  title: "",
  role: "assistant",
  cwd: "~/Projects",
  depth: "0",
  context: "dynamic",
  draft: "",
};

/* Branches are local: a turn knows its parent and its order among siblings.
   The line is a projection root → tip; nothing numbers lines globally. */
const state = {
  mode: "agent",
  setup: false,
  currentId: "c1",
  summaryMode: false,
  selected: new Set(),
  ratio: 0.3,
  typingChat: null,
  expanded: new Set(),
  approval: null,
  editing: null,
  pending: { ...DEFAULT_PENDING },
  summaries: [
    {
      id: "sum_seed",
      title: "Выжимка «ветка»",
      text: "Ветка — вариант продолжения с того же места. Старый вариант остаётся в истории, новый становится текущей линией; turn-ы не переписываются.",
      sourceChatId: "c3",
      sourceTitle: "Разговор 3",
      turns: ["u1", "a1"],
      ratio: 0.4,
      createdAt: Date.now() - 2 * DAY,
      author: "you",
    },
  ],
  chats: [
    {
      id: "c1",
      title: "Разговор 1",
      role: "assistant",
      model: "echo",
      cwd: "~/Projects",
      depth: 1,
      budget: 12,
      rawTail: 4,
      contextMode: "dynamic",
      createdAt: Date.now() - 30 * 60000,
      draft: "",
      attachments: [],
      roots: [],
      compaction: null,
      consentDismissed: false,
      tipId: "a2",
      turns: [
        { id: "u1", parentId: null, branch: 0, childId: "a1", author: "you", text: "Проверь, как сейчас устроен runtime продукта", time: "12:20" },
        {
          id: "a1",
          parentId: "u1",
          branch: 0,
          childId: "u2",
          author: "agent",
          text: "Сейчас runtime — sidecar, который поднимает agent, Agora и UI на loopback. Пользователь видит одно окно и один разговор.",
          time: "12:20",
        },
        {
          id: "a1b",
          parentId: "u1",
          branch: 1,
          author: "agent",
          text: "Runtime — это композиция: agent, Agora и UI живут в одном sidecar-процессе, а shell получает только URL.",
          time: "12:21",
        },
        {
          id: "a1c",
          parentId: "u1",
          branch: 2,
          author: "agent",
          text: "Под капотом — agent + Agora + UI. Для пользователя это просто Hellen и его разговор.",
          time: "12:21",
        },
        { id: "u2", parentId: "a1", branch: 0, childId: "a2", author: "you", text: "Сожми первые сообщения в выжимку", time: "12:22" },
        {
          id: "a2",
          parentId: "u2",
          branch: 0,
          author: "agent",
          text: "Выбери непрерывный диапазон и процент сжатия — выжимка уйдёт в архив, сообщения останутся в ленте.",
          time: "12:22",
        },
      ],
    },
    {
      id: "c2",
      title: "Разговор 2",
      role: "assistant",
      model: "echo",
      cwd: "~/Projects/Hellenic",
      depth: 0,
      budget: 6,
      rawTail: 4,
      contextMode: "static",
      createdAt: Date.now() - DAY,
      draft: "Неотправленный черновик второго разговора",
      attachments: [],
      roots: [{ path: "~/Videos/book-notes", mode: "read" }],
      compaction: null,
      consentDismissed: false,
      tipId: "a1",
      turns: [
        { id: "u1", parentId: null, branch: 0, childId: "a1", author: "you", text: "Как устроен архив?", time: "18:10" },
        {
          id: "a1",
          parentId: "u1",
          branch: 0,
          author: "agent",
          text: "Архив — это поиск по прошлым разговорам, сообщениям и артефактам. Разговор можно открыть, остальные объекты смотреть в деталях.",
          time: "18:10",
        },
      ],
    },
    {
      id: "c3",
      title: "Разговор 3",
      role: "assistant",
      model: "echo",
      cwd: "~/Projects",
      depth: 2,
      budget: 12,
      rawTail: 4,
      contextMode: "dynamic",
      createdAt: Date.now() - 3 * DAY,
      draft: "",
      attachments: [],
      roots: [],
      compaction: null,
      consentDismissed: false,
      tipId: "a1",
      turns: [
        { id: "u1", parentId: null, branch: 0, childId: "a1", author: "you", text: "Что такое ветка?", time: "09:00" },
        {
          id: "a1",
          parentId: "u1",
          branch: 0,
          author: "agent",
          text: "Ветка — вариант продолжения с того же места. Старый вариант не исчезает, новый становится текущей линией.",
          time: "09:00",
        },
        {
          id: "a2",
          parentId: "u1",
          branch: 1,
          author: "agent",
          text: "Ветка позволяет попробовать другой ответ, не теряя предыдущий. Это как версия разговора.",
          time: "09:01",
        },
      ],
    },
  ],
};

const archiveEntities = [
  {
    id: "s_c1",
    kind: "session",
    title: "Разговор 1",
    text: "runtime продукта, память, ветки",
    meta: "agent · сегодня · 4 сообщения",
    chatId: "c1",
    role: "assistant",
    created: "сегодня, 12:20",
  },
  {
    id: "t_a1",
    kind: "turn",
    title: "runtime",
    text: "Сейчас runtime — sidecar, который поднимает agent, Agora и UI…",
    meta: "agent · сегодня, 12:20",
    role: "agent",
    created: "сегодня, 12:20",
  },
  {
    id: "a_1",
    kind: "artifact",
    title: "План релиза",
    text: "pdf · 2 КБ · создан агентом",
    meta: "artifact · сегодня",
    role: "agent",
    created: "сегодня, 12:25",
  },
  {
    id: "s_c2",
    kind: "session",
    title: "Разговор 2",
    text: "как устроен архив",
    meta: "agent · вчера · 2 сообщения",
    chatId: "c2",
    role: "assistant",
    created: "вчера, 18:10",
  },
];

function currentChat() {
  return state.chats.find((chat) => chat.id === state.currentId);
}

function summaryById(id) {
  return state.summaries.find((summary) => summary.id === id);
}

function toast(message, kind = "ok") {
  const node = $("#toast");
  node.textContent = message;
  node.classList.toggle("bad", kind === "bad");
  node.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    node.hidden = true;
  }, 3500);
}

function messageCount(count) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} сообщение`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} сообщения`;
  return `${count} сообщений`;
}

function timeLabel(createdAt) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (createdAt >= start) return "сегодня";
  if (createdAt >= start - DAY) return "вчера";
  return new Date(createdAt).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

/* ---------- line / branches ---------- */

function turnById(chat, id) {
  return chat.turns.find((turn) => turn.id === id);
}

function lineTurns(chat) {
  const byId = new Map(chat.turns.map((turn) => [turn.id, turn]));
  const line = [];
  let cursor = byId.get(chat.tipId);
  while (cursor) {
    line.unshift(cursor);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : null;
  }
  return line;
}

function subtreeTip(chat, turn) {
  let current = turn;
  while (current.childId) {
    const child = turnById(chat, current.childId);
    if (!child) break;
    current = child;
  }
  return current;
}

function setTip(chat, turn) {
  chat.tipId = turn.id;
  const parent = turn.parentId ? turnById(chat, turn.parentId) : null;
  if (parent) parent.childId = turn.id;
  const invalidated = dropInvalidCompaction(chat);
  renderThread(true);
  syncChrome();
  return invalidated;
}

function siblings(chat, turn) {
  return chat.turns.filter((other) => other.parentId === turn.parentId).sort((a, b) => a.branch - b.branch);
}

function nextBranch(chat, parentId) {
  const children = chat.turns.filter((turn) => turn.parentId === parentId);
  return children.length ? Math.max(...children.map((turn) => turn.branch)) + 1 : 0;
}

function addTurn(chat, { parentId, author, text, time = "сейчас" }) {
  const turn = {
    id: `${author[0]}${Date.now()}${Math.floor(Math.random() * 1000)}`,
    parentId,
    branch: nextBranch(chat, parentId),
    author,
    text,
    time,
  };
  chat.turns.push(turn);
  const parent = parentId ? turnById(chat, parentId) : null;
  if (parent) parent.childId = turn.id;
  return turn;
}

function dropInvalidCompaction(chat) {
  if (chat.compaction && !compactionValid(chat)) {
    chat.compaction = null;
    state.expanded.delete(chat.id);
    return true;
  }
  return false;
}

function compactionValid(chat) {
  if (!chat.compaction) return false;
  const line = lineTurns(chat);
  if (line.length < chat.compaction.total) return false;
  return chat.compaction.covered.every((id, index) => line[index] && line[index].id === id);
}

function promptSize(chat) {
  const line = lineTurns(chat);
  const covered = chat.compaction && compactionValid(chat) ? chat.compaction.total : 0;
  const compacted = covered ? chat.compaction.text.length : 0;
  const tail = line.slice(covered).reduce((sum, turn) => sum + turn.text.length, 0);
  return compacted + tail;
}

function needsCompaction(chat) {
  if (chat.compaction && compactionValid(chat)) return false;
  if (chat.consentDismissed) return false;
  return lineTurns(chat).length >= Math.ceil(chat.budget * COMPACT_AT);
}

function digest(turns, ratio) {
  const joined = turns.map((turn) => turn.text).join(" ");
  const limit = Math.max(80, Math.round(joined.length * (1 - ratio)));
  return joined.slice(0, limit) + (joined.length > limit ? "…" : "");
}

/* ---------- shell: modes, rail, chat head ---------- */

function setRail(mode) {
  $("#rail-agent").hidden = mode !== "agent";
  $("#rail-archive").hidden = mode !== "archive";
  $("#rail-editor").hidden = mode !== "editor";
}

function setMode(mode) {
  state.mode = mode;
  const screens = {
    agent: "chat-screen",
    archive: "archive-screen",
    editor: "editor-screen",
    settings: "settings-screen",
  };
  for (const name of ["chat-screen", "archive-screen", "editor-screen", "settings-screen"]) {
    const node = document.getElementById(name);
    if (node) node.hidden = name !== screens[mode];
  }
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.classList.toggle("active", button.dataset.mode === mode);
  }
  document.body.classList.toggle("agent-mode", mode === "agent");
  setRail(mode);
  if (mode === "agent") {
    syncChrome();
    renderSession();
  }
}

function syncChrome() {
  const label = $("#agent-mode-label");
  const chat = currentChat();
  if (state.setup) {
    label.textContent = "Агент: Новый разговор";
    $("#info-chars").textContent = "≈0 симв.";
    $("#info-tokens").textContent = "≈0 токенов";
    $("#memory-btn").disabled = true;
    $("#send").disabled = false;
    $("#input").placeholder = "Напиши первое сообщение…";
    return;
  }
  if (!chat) return;
  label.textContent = `Агент: ${chat.title}`;
  const size = promptSize(chat);
  $("#info-chars").textContent = `≈${size.toLocaleString("ru-RU")} симв.`;
  $("#info-tokens").textContent = `≈${Math.round(size / 4).toLocaleString("ru-RU")} токенов`;
  $("#memory-btn").disabled = false;
  $("#input").placeholder = "Сообщение агенту…";
  $("#send").disabled = state.typingChat === chat.id;
}

function saveDraft() {
  const input = $("#input");
  if (!input) return;
  if (state.setup) state.pending.draft = input.value;
  else {
    const chat = currentChat();
    if (chat) chat.draft = input.value;
  }
}

function setupField(selector) {
  return setupPanel.querySelector(selector);
}

function syncPending() {
  state.pending = {
    title: setupField("#new-title").value,
    role: setupField("#new-role").value,
    cwd: setupField("#new-cwd").value,
    depth: setupField("#new-depth").value,
    context: setupField("#new-context").value,
    draft: $("#input").value,
  };
}

function fillPending() {
  setupField("#new-title").value = state.pending.title;
  setupField("#new-role").value = state.pending.role;
  setupField("#new-cwd").value = state.pending.cwd;
  setupField("#new-depth").value = state.pending.depth;
  setupField("#new-context").value = state.pending.context;
}

function openSetup() {
  saveDraft();
  state.setup = true;
  state.summaryMode = false;
  state.selected.clear();
  state.editing = null;
  setMode("agent");
  $("#thread").hidden = false;
  renderChatList();
  renderThread();
  fillPending();
  $("#input").value = state.pending.draft || "";
  $("#memory-toolbar").hidden = true;
  $("#memory-btn").classList.remove("active");
  $("#memory-btn").textContent = "Выжимка";
  syncChrome();
  renderSession();
  $("#input").focus();
}

function openChat(id) {
  saveDraft();
  state.setup = false;
  state.summaryMode = false;
  state.selected.clear();
  state.editing = null;
  state.currentId = id;
  const chat = currentChat();
  if (!chat) return;
  renderChatList();
  renderThread();
  setMode("agent");
  syncChrome();
  $("#memory-toolbar").hidden = true;
  $("#memory-btn").classList.remove("active");
  $("#memory-btn").textContent = "Выжимка";
  $("#input").value = chat.draft || "";
  renderSession();
  $("#input").focus();
}

function renderChatList() {
  const list = $("#chat-list");
  list.replaceChildren();
  const chats = [...state.chats].sort((a, b) => b.createdAt - a.createdAt);
  for (const chat of chats) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `chat-item${chat.id === state.currentId && !state.setup ? " active" : ""}`;
    const title = document.createElement("strong");
    title.textContent = chat.title;
    const meta = document.createElement("span");
    meta.textContent = `${chat.role} · ${timeLabel(chat.createdAt)}`;
    button.append(title, meta);
    button.addEventListener("click", () => openChat(chat.id));
    list.append(button);
  }
}

/* ---------- thread ---------- */

function forkControl(chat, turn) {
  const list = siblings(chat, turn);
  if (list.length < 2) return null;
  const index = list.findIndex((item) => item.id === turn.id);
  const wrapper = document.createElement("span");
  wrapper.className = "fork";
  const prev = document.createElement("button");
  prev.type = "button";
  prev.className = "icon";
  prev.textContent = "‹";
  prev.setAttribute("aria-label", "Предыдущий вариант");
  prev.disabled = index === 0 || state.summaryMode;
  prev.addEventListener("click", (event) => {
    event.stopPropagation();
    selectSibling(chat, turn, -1);
  });
  const count = document.createElement("span");
  count.className = "fork-count";
  count.textContent = `${index + 1}/${list.length}`;
  const next = document.createElement("button");
  next.type = "button";
  next.className = "icon";
  next.textContent = "›";
  next.setAttribute("aria-label", "Следующий вариант");
  next.disabled = index === list.length - 1 || state.summaryMode;
  next.addEventListener("click", (event) => {
    event.stopPropagation();
    selectSibling(chat, turn, 1);
  });
  wrapper.append(prev, count, next);
  return wrapper;
}

function selectSibling(chat, turn, delta) {
  const list = siblings(chat, turn);
  const index = list.findIndex((item) => item.id === turn.id);
  const target = list[index + delta];
  if (!target) return;
  const parent = target.parentId ? turnById(chat, target.parentId) : null;
  if (parent) parent.childId = target.id;
  const tip = subtreeTip(chat, target);
  const invalidated = setTip(chat, tip);
  revealTurn(tip.id);
  toast(
    invalidated
      ? "Вариант внутри сжатого префикса — компакция недействительна"
      : `Вариант ${target.branch + 1}/${list.length}`,
    invalidated ? "bad" : "ok",
  );
}

function regenerate(chat, turn) {
  const variants = [
    "Другой вариант ответа: разложу задачу на шаги и начну с проверки границ.",
    "Могу пойти иначе: сначала собрать факты, потом предложить минимальное изменение.",
    "Альтернатива: покажу два подхода и их цену, выберешь направление.",
  ];
  const text = variants[turn.branch % variants.length];
  const sibling = addTurn(chat, { parentId: turn.parentId, author: turn.author, text });
  chat.tipId = sibling.id;
  const invalidated = dropInvalidCompaction(chat);
  renderThread(true);
  syncChrome();
  toast(invalidated ? "Компакция недействительна: изменена ветка" : "Создан ещё один вариант", invalidated ? "bad" : "ok");
}

function startEdit(chat, turn) {
  state.editing = turn.id;
  renderThread(true);
  const editor = document.querySelector(`.message[data-id="${turn.id}"] .inline-edit`);
  if (editor) {
    editor.focus();
    editor.setSelectionRange(editor.value.length, editor.value.length);
  }
}

function saveEdit(chat, turn, text) {
  const trimmed = text.trim();
  if (!trimmed) {
    toast("Промпт не может быть пустым", "bad");
    return;
  }
  const sibling = addTurn(chat, { parentId: turn.parentId, author: "you", text: trimmed });
  chat.tipId = sibling.id;
  state.editing = null;
  const invalidated = dropInvalidCompaction(chat);
  renderThread(true);
  syncChrome();
  toast(
    invalidated
      ? "Промпт изменён: новый вариант, компакция недействительна"
      : "Промпт изменён: создан sibling, старые ответы сохранены",
    invalidated ? "bad" : "ok",
  );
}

function revealTurn(id) {
  const row = document.querySelector(`.message[data-id="${id}"]`);
  if (row) row.scrollIntoView({ block: "nearest" });
}

function messageElement(chat, turn, ordinal, options = {}) {
  const { selectable = true, history = false } = options;
  const row = document.createElement("article");
  row.className = `message ${turn.author === "you" ? "user" : turn.author}`;
  if (state.summaryMode && state.selected.has(turn.id)) row.classList.add("selected");
  if (history) row.classList.add("history");
  row.dataset.id = turn.id;

  const meta = document.createElement("div");
  meta.className = "meta";
  const left = document.createElement("span");
  left.textContent = `${ordinal} · ${turn.author === "you" ? "вы" : "agent"} · ${turn.time}`;
  meta.append(left);
  if (state.summaryMode && selectable) {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "select-box";
    box.checked = state.selected.has(turn.id);
    box.addEventListener("click", (event) => event.stopPropagation());
    box.addEventListener("change", () => toggleSelection(turn.id, box.checked));
    left.prepend(box);
  }
  row.append(meta);

  if (state.editing === turn.id) {
    const editor = document.createElement("textarea");
    editor.className = "inline-edit";
    editor.value = turn.text;
    editor.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        saveEdit(chat, turn, editor.value);
      } else if (event.key === "Escape") {
        event.preventDefault();
        state.editing = null;
        renderThread(true);
      }
    });
    const actions = document.createElement("div");
    actions.className = "branch-row";
    const save = document.createElement("button");
    save.type = "button";
    save.className = "primary";
    save.textContent = "Сохранить вариант";
    save.addEventListener("click", () => saveEdit(chat, turn, editor.value));
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "ghost";
    cancel.textContent = "Отмена";
    cancel.addEventListener("click", () => {
      state.editing = null;
      renderThread(true);
    });
    actions.append(save, cancel);
    row.append(editor, actions);
    return row;
  }

  const text = document.createElement("div");
  text.className = "text";
  text.textContent = turn.text;
  row.append(text);

  const controls = document.createElement("div");
  controls.className = "branch-row";
  const fork = forkControl(chat, turn);
  if (fork) controls.append(fork);
  if (!history) {
    if (!state.summaryMode) {
      const action = document.createElement("button");
      action.type = "button";
      action.className = "chip";
      if (turn.author === "agent") {
        action.textContent = "ещё вариант";
        action.addEventListener("click", (event) => {
          event.stopPropagation();
          regenerate(chat, turn);
        });
      } else {
        action.textContent = "изменить";
        action.addEventListener("click", (event) => {
          event.stopPropagation();
          startEdit(chat, turn);
        });
      }
      controls.append(action);
    }
    if (turn.id !== chat.tipId && !state.summaryMode) {
      const tipHere = document.createElement("button");
      tipHere.type = "button";
      tipHere.className = "chip tip-action";
      tipHere.textContent = "конец здесь";
      tipHere.title = "Сделать этот turn концом линии";
      tipHere.addEventListener("click", (event) => {
        event.stopPropagation();
        const invalidated = setTip(chat, turn);
        toast(
          invalidated ? "Конец линии сдвинут — компакция недействительна" : "Конец линии сдвинут",
          invalidated ? "bad" : "ok",
        );
      });
      controls.append(tipHere);
    }
  }
  if (controls.children.length) row.append(controls);

  if (state.summaryMode && selectable) {
    row.addEventListener("click", () => toggleSelection(turn.id, !state.selected.has(turn.id)));
  }
  return row;
}

function compactionElement(chat, expanded) {
  const block = document.createElement("section");
  block.className = "compaction";
  const head = document.createElement("div");
  head.className = "compaction-head";
  const title = document.createElement("strong");
  title.textContent = `История сжата · 1–${chat.compaction.total}`;
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "chip";
  toggle.textContent = expanded ? "Скрыть сообщения" : "Показать сообщения";
  toggle.addEventListener("click", () => {
    if (expanded) state.expanded.delete(chat.id);
    else state.expanded.add(chat.id);
    renderThread(true);
  });
  head.append(title, toggle);
  const text = document.createElement("p");
  text.className = "compaction-text";
  text.textContent = chat.compaction.text;
  const meta = document.createElement("span");
  meta.className = "muted";
  meta.textContent = `в prompt уходит выжимка · покрыто ${messageCount(chat.compaction.total)} · хвост ${messageCount(
    lineTurns(chat).length - chat.compaction.total,
  )} без сжатия`;
  block.append(head, text, meta);
  return block;
}

function attachmentElement(chat, summary) {
  const block = document.createElement("section");
  block.className = "attachment";
  const head = document.createElement("div");
  head.className = "attachment-head";
  const badge = document.createElement("span");
  badge.className = "badge";
  badge.textContent = "внешняя выжимка";
  const title = document.createElement("strong");
  title.textContent = summary.title;
  const detach = document.createElement("button");
  detach.type = "button";
  detach.className = "icon";
  detach.textContent = "×";
  detach.setAttribute("aria-label", "Открепить выжимку");
  detach.addEventListener("click", () => {
    chat.attachments = chat.attachments.filter((id) => id !== summary.id);
    renderThread(true);
    toast("Выжимка откреплена");
  });
  head.append(badge, title, detach);
  const text = document.createElement("p");
  text.textContent = summary.text;
  const meta = document.createElement("span");
  meta.className = "muted";
  meta.textContent = `источник: ${summary.sourceTitle} · ${messageCount(summary.turns.length)} · прикреплено явно`;
  block.append(head, text, meta);
  return block;
}

function consentElement(chat) {
  const block = document.createElement("section");
  block.className = "consent";
  const title = document.createElement("strong");
  title.textContent = "Контекст растёт";
  const text = document.createElement("p");
  text.textContent = `Занято ${Math.round((lineTurns(chat).length / chat.budget) * 100)}% бюджета (${messageCount(
    lineTurns(chat).length,
  )} из ${chat.budget}). Сжать историю в выжимку и оставить последние ${chat.rawTail} сообщения?`;
  const actions = document.createElement("div");
  actions.className = "consent-actions";
  const compact = document.createElement("button");
  compact.type = "button";
  compact.className = "primary";
  compact.textContent = "Сжать историю";
  compact.addEventListener("click", () => compactChat(chat));
  const later = document.createElement("button");
  later.type = "button";
  later.className = "ghost";
  later.textContent = "Позже";
  later.addEventListener("click", () => {
    chat.consentDismissed = true;
    renderThread(true);
  });
  actions.append(compact, later);
  block.append(title, text, actions);
  return block;
}

function renderThread(keepScroll = false) {
  const chat = currentChat();
  const thread = $("#thread");
  const previousScroll = thread.scrollTop;
  if (state.setup) {
    setupPanel.hidden = false;
    thread.replaceChildren(setupPanel);
    $("#send").disabled = false;
    return;
  }
  setupPanel.hidden = true;
  thread.replaceChildren();
  if (!chat) return;

  for (const summaryId of chat.attachments) {
    const summary = summaryById(summaryId);
    if (summary) thread.append(attachmentElement(chat, summary));
  }

  const line = lineTurns(chat);
  const compaction = chat.compaction && compactionValid(chat) ? chat.compaction : null;
  if (chat.compaction && !compaction) {
    chat.compaction = null;
    state.expanded.delete(chat.id);
  }
  const covered = compaction ? compaction.total : 0;
  const expanded = state.expanded.has(chat.id);
  if (compaction) {
    thread.append(compactionElement(chat, expanded));
    if (expanded) {
      for (let index = 0; index < covered; index += 1) {
        thread.append(messageElement(chat, line[index], index + 1, { selectable: false, history: true }));
      }
    }
  }

  for (let index = covered; index < line.length; index += 1) {
    thread.append(messageElement(chat, line[index], index - covered + 1));
  }

  if (line.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "С чего начнём? Опиши задачу или выбери подсказку.";
    thread.append(empty);
  }

  if (needsCompaction(chat)) thread.append(consentElement(chat));

  const typingHere = state.typingChat === chat.id;
  if (typingHere) {
    const typing = document.createElement("div");
    typing.className = "typing";
    typing.textContent = "agent печатает…";
    thread.append(typing);
  }
  syncChrome();
  thread.scrollTop = keepScroll ? previousScroll : thread.scrollHeight;
}

function toggleSelection(id, checked) {
  if (checked) state.selected.add(id);
  else state.selected.delete(id);
  const row = document.querySelector(`.message[data-id="${id}"]`);
  if (row) {
    row.classList.toggle("selected", checked);
    const box = row.querySelector(".select-box");
    if (box) box.checked = checked;
  }
  updateSelectionState();
}

function selectedIndices() {
  const chat = currentChat();
  if (!chat) return [];
  const line = lineTurns(chat);
  const covered = chat.compaction && compactionValid(chat) ? chat.compaction.total : 0;
  return line
    .map((turn, index) => (index >= covered && state.selected.has(turn.id) ? index : -1))
    .filter((index) => index >= 0);
}

function updateSelectionState() {
  const indices = selectedIndices();
  const label = $("#selection-label");
  const button = $("#make-memory");
  if (indices.length === 0) {
    label.textContent = "Выбери непрерывный диапазон";
    button.disabled = true;
    return;
  }
  const start = Math.min(...indices);
  const end = Math.max(...indices);
  const contiguous = indices.length === end - start + 1;
  label.textContent = `${indices.length} сообщ. · ${contiguous ? "непрерывно" : "разрыв: выбери подряд"}`;
  button.disabled = !contiguous;
}

function setSummaryMode(enabled) {
  state.summaryMode = enabled;
  state.selected.clear();
  state.editing = null;
  $("#memory-toolbar").hidden = !enabled;
  $("#memory-btn").classList.toggle("active", enabled);
  $("#memory-btn").textContent = enabled ? "Выбор" : "Выжимка";
  renderThread(true);
  updateSelectionState();
}

function createFromSetup() {
  const text = $("#input").value.trim();
  if (!text) {
    toast("Напиши первое сообщение, чтобы начать разговор", "bad");
    return;
  }
  syncPending();
  const chat = {
    id: `c${Date.now()}`,
    title: state.pending.title.trim() || "Новый разговор",
    role: state.pending.role,
    model: "echo",
    cwd: state.pending.cwd.trim() || "~/Projects",
    depth: Number(state.pending.depth),
    budget: 12,
    rawTail: 4,
    contextMode: state.pending.context,
    createdAt: Date.now(),
    draft: "",
    attachments: [],
    roots: [],
    compaction: null,
    consentDismissed: false,
    tipId: null,
    turns: [],
  };
  state.chats.push(chat);
  state.pending = { ...DEFAULT_PENDING };
  state.setup = false;
  state.currentId = chat.id;
  renderChatList();
  setMode("agent");
  syncChrome();
  renderSession();
  $("#input").value = text;
  sendMessage();
}

function sendMessage() {
  if (state.setup) {
    createFromSetup();
    return;
  }
  const input = $("#input");
  const text = input.value.trim();
  const chat = currentChat();
  if (!chat) return;
  if (state.typingChat === chat.id) {
    toast("Agent ещё отвечает — дождись ответа", "bad");
    return;
  }
  if (!text) return;
  const userTurn = addTurn(chat, { parentId: chat.tipId, author: "you", text });
  chat.tipId = userTurn.id;
  input.value = "";
  chat.draft = "";
  chat.consentDismissed = false;
  state.typingChat = chat.id;
  renderThread();
  setTimeout(() => {
    const reply = addTurn(chat, {
      parentId: userTurn.id,
      author: "agent",
      text: "Понял. В прототипе это заглушка ответа — реальный агент подключён в приложении.",
    });
    if (chat.tipId === userTurn.id) chat.tipId = reply.id;
    if (state.typingChat === chat.id) state.typingChat = null;
    renderThread();
  }, 700);
}

function compactChat(chat) {
  const line = lineTurns(chat);
  const keep = Math.min(chat.rawTail, Math.max(0, line.length - 1));
  const covered = line.slice(0, line.length - keep);
  if (covered.length === 0) {
    toast("Пока нечего сжимать", "bad");
    return;
  }
  chat.compaction = {
    id: `comp-${Date.now()}`,
    text: digest(covered, 0.35),
    total: covered.length,
    covered: covered.map((turn) => turn.id),
    ratio: 0.35,
    createdAt: Date.now(),
  };
  chat.consentDismissed = false;
  state.expanded.delete(chat.id);
  renderThread();
  syncChrome();
  toast(`История сжата · 1–${covered.length} · хвост ${messageCount(keep)}`);
}

function createSummary() {
  const indices = selectedIndices();
  if (indices.length === 0) return;
  const start = Math.min(...indices);
  const end = Math.max(...indices);
  if (indices.length !== end - start + 1) {
    toast("Диапазон должен быть непрерывным", "bad");
    return;
  }
  const chat = currentChat();
  const line = lineTurns(chat);
  const selected = line.slice(start, end + 1);
  const summary = {
    id: `sum-${Date.now()}`,
    title: `Выжимка ${start + 1}–${end + 1}`,
    text: digest(selected, state.ratio),
    sourceChatId: chat.id,
    sourceTitle: chat.title,
    turns: selected.map((turn) => turn.id),
    ratio: state.ratio,
    createdAt: Date.now(),
    author: "you",
  };
  state.summaries.push(summary);
  state.summaryMode = false;
  state.selected.clear();
  $("#memory-toolbar").hidden = true;
  $("#memory-btn").classList.remove("active");
  $("#memory-btn").textContent = "Выжимка";
  renderThread(true);
  toast(`Выжимка сохранена в архив · ${messageCount(selected.length)} · сжато на ${Math.round(state.ratio * 100)}%`);
}

/* ---------- session settings ---------- */

function sessionRow(label, value, hint) {
  const row = document.createElement("div");
  row.className = "session-row";
  const name = document.createElement("span");
  name.textContent = label;
  const strong = document.createElement("b");
  strong.textContent = value;
  row.append(name, strong);
  if (hint) {
    const note = document.createElement("span");
    note.className = "session-note";
    note.textContent = hint;
    row.append(note);
  }
  return row;
}

function sessionField(label, control, hint) {
  const wrapper = document.createElement("label");
  wrapper.textContent = label;
  wrapper.append(control);
  if (hint) {
    const note = document.createElement("span");
    note.className = "session-note";
    note.textContent = hint;
    wrapper.append(note);
  }
  return wrapper;
}

function selectControl(options, value, onChange) {
  const select = document.createElement("select");
  for (const [key, label] of options) {
    const option = document.createElement("option");
    option.value = key;
    option.textContent = label;
    select.append(option);
  }
  select.value = value;
  select.addEventListener("change", () => onChange(select.value));
  return select;
}

function requestApproval(label, apply) {
  state.approval = { label, apply };
  renderSession();
}

function renderSession() {
  const body = $("#session-body");
  body.replaceChildren();
  const chat = currentChat();
  if (state.setup || !chat) {
    const note = document.createElement("p");
    note.className = "session-note";
    note.textContent = "Параметры появятся после первого сообщения.";
    body.append(note);
    return;
  }

  if (state.approval) {
    const approval = document.createElement("div");
    approval.className = "approval";
    const text = document.createElement("p");
    text.textContent = `Расширение прав: ${state.approval.label}`;
    const actions = document.createElement("div");
    actions.className = "approval-actions";
    const allow = document.createElement("button");
    allow.type = "button";
    allow.className = "primary";
    allow.textContent = "Разрешить";
    allow.addEventListener("click", () => {
      const apply = state.approval.apply;
      state.approval = null;
      apply();
      renderSession();
      syncChrome();
      toast("Права расширены (mock)");
    });
    const deny = document.createElement("button");
    deny.type = "button";
    deny.className = "ghost";
    deny.textContent = "Отмена";
    deny.addEventListener("click", () => {
      state.approval = null;
      renderSession();
    });
    actions.append(allow, deny);
    approval.append(text, actions);
    body.append(approval);
  }

  const titleInput = document.createElement("input");
  titleInput.value = chat.title;
  titleInput.addEventListener("input", () => {
    chat.title = titleInput.value;
    renderChatList();
    syncChrome();
  });
  body.append(sessionField("Название", titleInput, "Меняется свободно, применяется сразу."));

  body.append(sessionRow("Роль", chat.role, "identity: новый разговор"));
  body.append(sessionRow("Workspace", chat.cwd, "граница доступа: новый разговор"));

  body.append(
    sessionField(
      "Тип контекста",
      selectControl(
        [
          ["dynamic", "динамика — выжимки"],
          ["static", "статика — как есть"],
        ],
        chat.contextMode,
        (value) => {
          chat.contextMode = value;
          syncChrome();
          renderSession();
          toast("Применяется к будущим ходам");
        },
      ),
      "Только будущие ходы, не ретроактивно.",
    ),
  );

  body.append(
    sessionField(
      "Глубина субагентов",
      selectControl(
        ["0", "1", "2", "3"].map((value) => [value, value]),
        String(chat.depth),
        (value) => {
          const next = Number(value);
          if (next > chat.depth) {
            requestApproval(`глубина ${chat.depth} → ${next}`, () => {
              chat.depth = next;
            });
            return;
          }
          chat.depth = next;
          syncChrome();
          renderSession();
        },
      ),
      "Вверх — approval, вниз — сразу.",
    ),
  );

  body.append(
    sessionField(
      "Бюджет ходов",
      selectControl(
        ["3", "6", "12", "24"].map((value) => [value, value]),
        String(chat.budget),
        (value) => {
          const next = Number(value);
          if (next > chat.budget) {
            requestApproval(`бюджет ${chat.budget} → ${next}`, () => {
              chat.budget = next;
            });
            return;
          }
          chat.budget = next;
          renderSession();
        },
      ),
      "Вверх — approval, вниз — сразу.",
    ),
  );

  body.append(
    sessionField(
      "Сырой хвост",
      selectControl(
        ["2", "4", "6", "8"].map((value) => [value, value]),
        String(chat.rawTail),
        (value) => {
          chat.rawTail = Number(value);
          renderSession();
          toast("Применяется к следующей компакции");
        },
      ),
      "Сколько последних turn-ов не сжимать.",
    ),
  );

  const files = document.createElement("div");
  files.className = "session-files";
  const heading = document.createElement("h4");
  heading.textContent = "Доступ к файлам";
  files.append(heading);
  files.append(sessionRow("Workspace", `${chat.cwd} · read/write`));
  for (const [index, root] of chat.roots.entries()) {
    const row = document.createElement("div");
    row.className = "root-row";
    const path = document.createElement("span");
    path.textContent = root.path;
    const mode = selectControl(
      [
        ["read", "read"],
        ["write", "read/write"],
      ],
      root.mode,
      (value) => {
        if (value === "write" && root.mode === "read") {
          requestApproval(`выдать write на ${root.path}`, () => {
            root.mode = "write";
          });
          return;
        }
        root.mode = value;
        renderSession();
      },
    );
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "icon";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Убрать ${root.path}`);
    remove.addEventListener("click", () => {
      chat.roots.splice(index, 1);
      renderSession();
      toast("Доступ отозван сразу");
    });
    row.append(path, mode, remove);
    files.append(row);
  }
  const addRoot = document.createElement("button");
  addRoot.type = "button";
  addRoot.className = "ghost";
  addRoot.textContent = "+ Добавить папку";
  addRoot.addEventListener("click", () => {
    const candidate = "~/Downloads/export";
    if (chat.roots.some((root) => root.path === candidate)) {
      toast("Эта папка уже добавлена", "bad");
      return;
    }
    requestApproval(`добавить root ${candidate} (read/write)`, () => {
      chat.roots.push({ path: candidate, mode: "write" });
    });
  });
  files.append(addRoot);
  const filesHint = document.createElement("p");
  filesHint.className = "session-note";
  filesHint.textContent =
    "Вне workspace — deny by default. Root действует только в этой сессии; новая сессия его не наследует.";
  files.append(filesHint);
  body.append(files);

  const hint = document.createElement("p");
  hint.className = "session-note";
  hint.textContent = "История не переписывается: ветка — sibling turn, а не правка turn-а.";
  body.append(hint);
}

/* ---------- archive ---------- */

function openArchive() {
  saveDraft();
  setMode("archive");
  renderArchive();
}

function summaryEntities() {
  return state.summaries.map((summary) => ({
    id: summary.id,
    kind: "summary",
    title: summary.title,
    text: summary.text,
    meta: `summary · ${summary.sourceTitle} · ${messageCount(summary.turns.length)}`,
    role: summary.author,
    created: new Date(summary.createdAt).toLocaleDateString("ru-RU", { day: "numeric", month: "short" }),
    summary,
  }));
}

function renderArchive() {
  const query = $("#archive-search").value.trim().toLowerCase();
  const kind = $("#archive-kind").value;
  const list = $("#archive-list");
  list.replaceChildren();
  const entities = [...archiveEntities, ...summaryEntities()];
  const filtered = entities.filter((entity) => {
    const matchesKind = !kind || entity.kind === kind;
    const haystack = `${entity.title} ${entity.text} ${entity.meta}`.toLowerCase();
    return matchesKind && (!query || haystack.includes(query));
  });
  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "Ничего не найдено.";
    list.append(empty);
    return;
  }
  for (const entity of filtered) {
    const card = document.createElement("article");
    card.className = "archive-card";
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", `${entity.kind}: ${entity.title}`);
    const kindNode = document.createElement("div");
    kindNode.className = "kind";
    kindNode.textContent = entity.kind;
    const title = document.createElement("strong");
    title.textContent = entity.title;
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = entity.meta;
    card.append(kindNode, title, meta);
    card.addEventListener("click", () => openInspector(entity));
    card.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      openInspector(entity);
    });
    list.append(card);
  }
}

function openInspector(entity) {
  $("#inspector").hidden = false;
  $("#inspector-title").textContent = entity.title;
  const body = $("#inspector-body");
  body.replaceChildren();
  const dl = document.createElement("dl");
  const rows = [
    ["kind", entity.kind],
    ["role", entity.role],
    ["created", entity.created],
    ["id", entity.id],
    ["text", entity.text],
  ];
  if (entity.kind === "summary") {
    rows.splice(4, 0, ["source", entity.summary.sourceTitle], ["turns", entity.summary.turns.join(", ")]);
  }
  for (const [key, value] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = key;
    const dd = document.createElement("dd");
    dd.textContent = value;
    dl.append(dt, dd);
  }
  body.append(dl);

  if (entity.kind === "session") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "primary";
    button.textContent = "Открыть чат";
    button.addEventListener("click", () => openChat(entity.chatId));
    body.append(button);
  }
  if (entity.kind === "summary") {
    const chat = currentChat();
    const attach = document.createElement("button");
    attach.type = "button";
    attach.className = "primary";
    attach.textContent = chat ? `Прикрепить к «${chat.title}»` : "Прикрепить";
    attach.disabled = !chat;
    attach.addEventListener("click", () => {
      if (!chat) return;
      if (chat.attachments.includes(entity.summary.id)) {
        toast("Выжимка уже прикреплена к этому разговору", "bad");
        return;
      }
      chat.attachments.push(entity.summary.id);
      renderThread(true);
      toast(`Выжимка прикреплена к «${chat.title}»`);
    });
    body.append(attach);
  }
}

/* ---------- directory picker ---------- */

async function pickDirectory() {
  if (window.hellen?.pickDirectory) {
    const chosen = await window.hellen.pickDirectory();
    if (chosen) setupField("#new-cwd").value = chosen;
    return;
  }
  if (window.showDirectoryPicker) {
    try {
      const handle = await window.showDirectoryPicker();
      setupField("#new-cwd").value = handle.name;
      toast("Браузер отдаёт только имя папки; полный путь появится в приложении");
      return;
    } catch {
      return;
    }
  }
  toast("В приложении откроется нативный выбор папки");
}

/* ---------- wiring ---------- */

function bind() {
  $("#new-chat").addEventListener("click", openSetup);
  $("#settings-link").addEventListener("click", () => {
    saveDraft();
    setMode("settings");
  });
  $("#close-inspector").addEventListener("click", () => {
    $("#inspector").hidden = true;
  });
  $("#memory-btn").addEventListener("click", () => setSummaryMode(!state.summaryMode));
  $("#cancel-memory").addEventListener("click", () => setSummaryMode(false));
  $("#make-memory").addEventListener("click", createSummary);
  $("#ratio").addEventListener("input", () => {
    state.ratio = Number($("#ratio").value) / 100;
    $("#ratio-value").textContent = `${$("#ratio").value}%`;
  });
  $("#send").addEventListener("click", sendMessage);
  $("#input").addEventListener("input", saveDraft);
  $("#input").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  });
  $("#archive-search").addEventListener("input", renderArchive);
  $("#archive-kind").addEventListener("change", renderArchive);
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.addEventListener("click", () => {
      const mode = button.dataset.mode;
      if (mode === "archive") openArchive();
      else if (mode === "editor") {
        saveDraft();
        setMode("editor");
      } else if (mode === "agent") {
        setMode("agent");
        if (state.setup) openSetup();
        else if (currentChat()) openChat(currentChat().id);
      }
    });
  }
  for (const selector of ["#new-title", "#new-role", "#new-cwd", "#new-depth", "#new-context"]) {
    setupField(selector).addEventListener("input", syncPending);
    setupField(selector).addEventListener("change", syncPending);
  }
  setupField("#pick-dir").addEventListener("click", () => void pickDirectory());
}

bind();
renderChatList();
const params = new URLSearchParams(window.location.search);
const preview = params.get("screen");
const tipParam = params.get("tip");
if (preview === "new") openSetup();
else if (preview === "archive") openArchive();
else if (preview === "editor") {
  saveDraft();
  setMode("editor");
} else {
  openChat("c1");
  const chat = currentChat();
  if (chat && tipParam && turnById(chat, tipParam)) {
    chat.tipId = tipParam;
    renderThread();
    syncChrome();
  }
}
