const $ = (selector, root = document) => root.querySelector(selector);

const DAY = 86400000;
// Mock token economics. Real numbers come from the model; these are for the
// prototype. T1 — compaction line (prefix), T2 — trigger for the preview.
const CONTEXT_LIMIT = 400;
const T1 = 200;
const T2 = 300;
const TOKENS_PER_CHAR = 0.25;

const DEFAULT_PENDING = {
  title: "",
  draftAttachments: [],
  titleDraft: "",
  attachMenu: null,
  summaryMenu: false,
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
  titleDraft: "",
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
      contextMode: "dynamic",
      createdAt: Date.now() - 30 * 60000,
      draft: "",
      draftAttachments: [],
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
      contextMode: "dynamic",
      createdAt: Date.now() - 3 * DAY,
      draft: "",
      draftAttachments: [],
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

function siblings(chat, turn) {
  return chat.turns.filter((other) => other.parentId === turn.parentId).sort((a, b) => a.branch - b.branch);
}

function nextBranch(chat, parentId) {
  const children = chat.turns.filter((turn) => turn.parentId === parentId);
  return children.length ? Math.max(...children.map((turn) => turn.branch)) + 1 : 0;
}

function addTurn(chat, { parentId, author, text, time = "сейчас", attachments = [] }) {
  const turn = {
    id: `${author[0]}${Date.now()}${Math.floor(Math.random() * 1000)}`,
    parentId,
    branch: nextBranch(chat, parentId),
    author,
    text,
    time,
    attachments,
  };
  chat.turns.push(turn);
  const parent = parentId ? turnById(chat, parentId) : null;
  if (parent) parent.childId = turn.id;
  return turn;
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

function estimateTokens(text) {
  return Math.max(1, Math.round(text.length * TOKENS_PER_CHAR));
}

function promptTokens(chat) {
  return Math.round(promptSize(chat) * TOKENS_PER_CHAR);
}

function formatTokens(tokens) {
  return tokens >= 1000 ? `${(tokens / 1000).toFixed(1)}k` : String(tokens);
}

function atHardLimit(chat) {
  return promptTokens(chat) >= CONTEXT_LIMIT;
}

function compactionPlan(chat) {
  const line = lineTurns(chat);
  if (line.length < 2) return null;
  const previous = chat.compaction && compactionValid(chat) ? chat.compaction : null;
  const start = previous ? previous.total : 0;
  let acc = previous ? estimateTokens(previous.text) : 0;
  let covered = start;
  for (let index = start; index < line.length - 1; index += 1) {
    const turnTokens = estimateTokens(line[index].text);
    if (covered > start && acc + turnTokens > T1) break;
    acc += turnTokens;
    covered += 1;
    if (acc >= T1) break;
  }
  if (covered <= start) return null;
  const prefix = line.slice(0, covered);
  const tail = line.slice(covered);
  const tailTokens = tail.reduce((sum, turn) => sum + estimateTokens(turn.text), 0);
  const source = previous ? [{ text: previous.text }, ...line.slice(start, covered)] : prefix;
  const text = digest(source, 0.35);
  return {
    previous,
    covered,
    prefix,
    tail,
    coveredTokens: acc,
    tailTokens,
    text,
    afterTokens: estimateTokens(text) + tailTokens,
    percent: Math.round((promptTokens(chat) / CONTEXT_LIMIT) * 100),
    forks: prefix.filter((turn) => siblings(chat, turn).length > 1).length,
  };
}

function needsCompaction(chat) {
  if (chat.consentDismissed) return false;
  return promptTokens(chat) >= T2 && Boolean(compactionPlan(chat));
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
    label.textContent = `Агент: ${state.pending.title || "Новый разговор"}`;
    $("#composer-stats").textContent = `0 / ${CONTEXT_LIMIT} ток.`;
    $("#memory-btn").disabled = true;
    $("#send").disabled = false;
    $("#input").placeholder = "Напиши первое сообщение…";
    return;
  }
  if (!chat) return;
  label.textContent = `Агент: ${chat.title}`;
  $("#memory-btn").disabled = false;
  $("#input").placeholder = "Сообщение агенту…";
  const tokens = promptTokens(chat);
  const stats = $("#composer-stats");
  stats.textContent = `${tokens} / ${CONTEXT_LIMIT} ток.`;
  stats.title = "Токены / лимит (mock)";
  $("#send").disabled = state.typingChat === chat.id || atHardLimit(chat);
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
  state.titleDraft = state.pending.titleDraft || state.pending.title;
  $("#input").value = state.pending.draft || "";
  autosizeInput();
  renderComposerAttachments();
  closeAttachMenu();
  $("#memory-toolbar").hidden = true;
  $("#memory-btn").classList.remove("active");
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
  $("#input").value = chat.draft || "";
  autosizeInput();
  renderComposerAttachments();
  closeAttachMenu();
  state.titleDraft = chat.title;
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

function forkControl(chat, turn, sealed = false, badge = null) {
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
  prev.disabled = index === 0 || state.summaryMode || sealed;
  prev.addEventListener("click", (event) => {
    event.stopPropagation();
    selectSibling(chat, turn, -1);
  });
  const next = document.createElement("button");
  next.type = "button";
  next.className = "icon";
  next.textContent = "›";
  next.setAttribute("aria-label", "Следующий вариант");
  next.disabled = index === list.length - 1 || state.summaryMode || sealed;
  next.addEventListener("click", (event) => {
    event.stopPropagation();
    selectSibling(chat, turn, 1);
  });
  if (sealed) wrapper.title = "Сжатый префикс — только просмотр";
  wrapper.append(prev);
  if (badge) wrapper.append(badge);
  wrapper.append(next);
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
  chat.tipId = tip.id;
  renderThread(true);
  syncChrome();
  revealTurn(tip.id);
  toast(`Вариант ${target.branch + 1}/${list.length}`);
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
  chat.consentDismissed = false;
  renderThread(true);
  syncChrome();
  toast("Создан ещё один вариант");
}

async function copyTurn(turn) {
  const text = turn.text;
  try {
    await navigator.clipboard.writeText(text);
    toast("Текст скопирован");
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
    toast("Текст скопирован");
  }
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
  chat.consentDismissed = false;
  state.editing = null;
  renderThread(true);
  syncChrome();
  toast("Промпт изменён: создан sibling, старые ответы сохранены");
}

function revealTurn(id) {
  const row = document.querySelector(`.message[data-id="${id}"]`);
  if (row) row.scrollIntoView({ block: "nearest" });
}

function childBadge(chat, turn) {
  const list = siblings(chat, turn);
  if (list.length < 2) return null;
  const index = list.findIndex((item) => item.id === turn.id);
  const badge = document.createElement("span");
  badge.className = "msg-child fork-count";
  badge.textContent = `${index + 1}/${list.length}`;
  badge.title = `Номер ребёнка: ${index + 1} из ${list.length}`;
  return badge;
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
  if (turn.attachments && turn.attachments.length) {
    const files = document.createElement("div");
    files.className = "message-files";
    for (const item of turn.attachments) {
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.textContent = item.kind === "summary" ? `выжимка · ${item.label}` : item.path;
      chip.title = item.path || item.label;
      files.append(chip);
    }
    row.append(files);
  }

  const controls = document.createElement("div");
  controls.className = "branch-row";
  const leftGroup = document.createElement("div");
  leftGroup.className = "msg-left";
  if (!state.summaryMode) {
    if (!history) {
      const action = document.createElement("button");
      action.type = "button";
      action.className = "msg-action";
      if (turn.author === "agent") {
        action.dataset.action = "regenerate";
        action.textContent = "↻";
        action.title = "Ещё вариант";
        action.setAttribute("aria-label", "Ещё вариант");
        action.addEventListener("click", (event) => {
          event.stopPropagation();
          regenerate(chat, turn);
        });
      } else {
        action.dataset.action = "edit";
        action.textContent = "✎";
        action.title = "Изменить промпт";
        action.setAttribute("aria-label", "Изменить промпт");
        action.addEventListener("click", (event) => {
          event.stopPropagation();
          startEdit(chat, turn);
        });
      }
      leftGroup.append(action);
    }
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "msg-action";
    copy.dataset.action = "copy";
    copy.textContent = "⧉";
    copy.title = "Скопировать текст";
    copy.setAttribute("aria-label", "Скопировать текст");
    copy.addEventListener("click", (event) => {
      event.stopPropagation();
      void copyTurn(turn);
    });
    leftGroup.append(copy);
  }
  if (leftGroup.children.length) controls.append(leftGroup);
  const right = document.createElement("div");
  right.className = "msg-right";
  const badge = childBadge(chat, turn);
  const fork = forkControl(chat, turn, history, badge);
  if (fork) right.append(fork);
  if (right.children.length) controls.append(right);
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
  const previous = chat.compaction.previous ? " · C2 ← C1" : "";
  meta.textContent = `в prompt уходит выжимка · покрыто ${messageCount(chat.compaction.total)} · хвост ${messageCount(
    lineTurns(chat).length - chat.compaction.total,
  )} без сжатия${previous}`;
  block.append(head, text, meta);
  return block;
}

function chooseBranch(chat, plan) {
  const fork = plan.prefix.find((turn) => siblings(chat, turn).length > 1);
  if (!fork) {
    toast("В сжимаемой части нет развилок");
    return;
  }
  chat.consentDismissed = true;
  renderThread(true);
  revealTurn(fork.id);
  toast("Переключите вариант в развилке — preview пересчитается");
}

function consentElement(chat) {
  const plan = compactionPlan(chat);
  if (!plan) return null;
  const block = document.createElement("section");
  block.className = "consent";

  const title = document.createElement("strong");
  title.textContent = `Контекст ${plan.percent}%. Сжать историю?`;

  const details = document.createElement("div");
  details.className = "consent-details";
  const rows = [
    `Будет сжато: сообщения 1–${plan.covered} (≈${formatTokens(plan.coveredTokens)} ток.)`,
    `Останется: ${plan.covered + 1}–${plan.covered + plan.tail.length} (≈${formatTokens(plan.tailTokens)} ток.)`,
    `Ожидаемо после: ≈${formatTokens(plan.afterTokens)} ток. (${Math.round((plan.afterTokens / CONTEXT_LIMIT) * 100)}%)`,
  ];
  for (const row of rows) {
    const line = document.createElement("p");
    line.textContent = row;
    details.append(line);
  }
  if (plan.forks > 0) {
    const forks = document.createElement("p");
    forks.className = "muted";
    const forkWord =
      plan.forks === 1
        ? "есть 1 развилка — она останется только для просмотра"
        : `есть ${plan.forks} развилки — они останутся только для просмотра`;
    forks.textContent = `Внутри 1–${plan.covered} ${forkWord}.`;
    details.append(forks);
  }
  const note = document.createElement("p");
  note.className = "session-note";
  note.textContent = "Оценка в токенах — mock; цель задаёт система.";
  details.append(note);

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
  later.textContent = "Не сейчас";
  later.addEventListener("click", () => {
    chat.consentDismissed = true;
    chat.forcePreview = false;
    renderThread(true);
  });
  const branch = document.createElement("button");
  branch.type = "button";
  branch.className = "ghost";
  branch.textContent = "Выбрать ветку";
  branch.addEventListener("click", () => chooseBranch(chat, plan));
  actions.append(compact, later, branch);

  block.append(title, details, actions);
  return block;
}

function limitElement(chat) {
  const block = document.createElement("section");
  block.className = "consent limit";
  const title = document.createElement("strong");
  title.textContent = "Лимит контекста: отправка заблокирована";
  const text = document.createElement("p");
  text.textContent = `≈${formatTokens(promptTokens(chat))} ток. из ${formatTokens(CONTEXT_LIMIT)}. Сожми историю, выбери другую ветку или начни новый чат.`;
  const actions = document.createElement("div");
  actions.className = "consent-actions";
  const compact = document.createElement("button");
  compact.type = "button";
  compact.className = "primary";
  compact.textContent = "Сжать историю";
  compact.addEventListener("click", () => compactChat(chat));
  const branch = document.createElement("button");
  branch.type = "button";
  branch.className = "ghost";
  branch.textContent = "Выбрать ветку";
  branch.addEventListener("click", () => {
    const plan = compactionPlan(chat);
    if (plan) chooseBranch(chat, plan);
    else toast("В сжимаемой части нет развилок");
  });
  const fresh = document.createElement("button");
  fresh.type = "button";
  fresh.className = "ghost";
  fresh.textContent = "Новый чат";
  fresh.addEventListener("click", openSetup);
  actions.append(compact, branch, fresh);
  block.append(title, text, actions);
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

function renderThread(keepScroll = false) {
  const chat = currentChat();
  const thread = $("#thread");
  const previousScroll = thread.scrollTop;
  if (state.setup) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "Параметры нового разговора — справа. Напиши первое сообщение, чтобы начать.";
    thread.replaceChildren(empty);
    $("#send").disabled = false;
    return;
  }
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
    thread.append(messageElement(chat, line[index], index + 1));
  }

  if (line.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "С чего начнём? Опиши задачу или выбери подсказку.";
    thread.append(empty);
  }

  if (atHardLimit(chat)) {
    thread.append(limitElement(chat));
  } else if (needsCompaction(chat) || chat.forcePreview) {
    const consent = consentElement(chat);
    if (consent) thread.append(consent);
  }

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

function closeSummaryMenu() {
  state.summaryMenu = false;
  $("#summary-menu").hidden = true;
}

function openCompactionPreview() {
  const chat = currentChat();
  if (state.setup || !chat) {
    toast("Сначала создай разговор", "bad");
    return;
  }
  const plan = compactionPlan(chat);
  if (!plan) {
    toast("Пока нечего сжимать", "bad");
    return;
  }
  chat.forcePreview = true;
  chat.consentDismissed = false;
  renderThread(true);
  toast("Подтверди компакцию в ленте");
}

function renderSummaryMenu() {
  const menu = $("#summary-menu");
  if (!state.summaryMenu) {
    menu.hidden = true;
    return;
  }
  menu.replaceChildren();
  const summary = document.createElement("button");
  summary.type = "button";
  summary.textContent = "Выжимка…";
  summary.addEventListener("click", () => {
    closeSummaryMenu();
    setSummaryMode(true);
  });
  const compaction = document.createElement("button");
  compaction.type = "button";
  compaction.textContent = "Компакция…";
  compaction.addEventListener("click", () => {
    closeSummaryMenu();
    openCompactionPreview();
  });
  menu.append(summary, compaction);
  menu.hidden = false;
}

function setSummaryMode(enabled) {
  state.summaryMode = enabled;
  state.selected.clear();
  state.editing = null;
  $("#memory-toolbar").hidden = !enabled;
  $("#memory-btn").classList.toggle("active", enabled);
  renderThread(true);
  updateSelectionState();
}

function createFromSetup() {
  const text = $("#input").value.trim();
  if (!text) {
    toast("Напиши первое сообщение, чтобы начать разговор", "bad");
    return;
  }
  const chat = {
    id: `c${Date.now()}`,
    title: (state.pending.titleDraft || state.pending.title).trim() || "Новый разговор",
    role: state.pending.role,
    model: "echo",
    cwd: state.pending.cwd.trim() || "~/Projects",
    depth: Number(state.pending.depth),
    contextMode: state.pending.context,
    createdAt: Date.now(),
    draft: "",
    draftAttachments: state.pending.draftAttachments.slice(),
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
  state.titleDraft = chat.title;
  syncChrome();
  renderSession();
  $("#input").value = text;
  sendMessage();
}

function draftAttachments() {
  if (state.setup) return state.pending.draftAttachments;
  const chat = currentChat();
  if (!chat) return [];
  if (!chat.draftAttachments) chat.draftAttachments = [];
  return chat.draftAttachments;
}

function renderComposerAttachments() {
  const box = $("#composer-attachments");
  const items = draftAttachments();
  box.replaceChildren();
  box.hidden = items.length === 0;
  items.forEach((item, index) => {
    const chip = document.createElement("span");
    chip.className = "attachment-chip";
    const label = document.createElement("span");
    label.textContent = item.kind === "summary" ? `выжимка · ${item.label}` : item.path;
    label.title = item.path || item.label;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "icon";
    remove.textContent = "×";
    remove.setAttribute("aria-label", "Убрать вложение");
    remove.addEventListener("click", () => {
      draftAttachments().splice(index, 1);
      renderComposerAttachments();
    });
    chip.append(label, remove);
    box.append(chip);
  });
}

function autosizeInput() {
  const input = $("#input");
  input.style.height = "auto";
  input.style.height = `${input.scrollHeight}px`;
}

function closeAttachMenu() {
  state.attachMenu = null;
  $("#attach-menu").hidden = true;
}

function renderAttachMenu() {
  const menu = $("#attach-menu");
  if (!state.attachMenu) {
    menu.hidden = true;
    return;
  }
  menu.replaceChildren();
  if (state.attachMenu === "root") {
    const file = document.createElement("button");
    file.type = "button";
    file.textContent = "Файл…";
    file.addEventListener("click", () => void attachFile());
    const summary = document.createElement("button");
    summary.type = "button";
    summary.textContent = "Выжимка…";
    summary.disabled = state.summaries.length === 0;
    summary.addEventListener("click", () => {
      state.attachMenu = "summary";
      renderAttachMenu();
    });
    menu.append(file, summary);
  } else {
    const back = document.createElement("button");
    back.type = "button";
    back.textContent = "← Назад";
    back.addEventListener("click", () => {
      state.attachMenu = "root";
      renderAttachMenu();
    });
    menu.append(back);
    for (const summary of state.summaries) {
      const item = document.createElement("button");
      item.type = "button";
      item.textContent = summary.title;
      item.disabled = draftAttachments().some((entry) => entry.kind === "summary" && entry.id === summary.id);
      item.addEventListener("click", () => {
        addDraftAttachment({ kind: "summary", id: summary.id, label: summary.title, path: null });
      });
      menu.append(item);
    }
  }
  menu.hidden = false;
}

function addDraftAttachment(item) {
  const items = draftAttachments();
  if (item.kind === "summary" && items.some((entry) => entry.kind === "summary" && entry.id === item.id)) {
    toast("Эта выжимка уже прикреплена", "bad");
    return;
  }
  items.push(item);
  closeAttachMenu();
  renderComposerAttachments();
}

async function attachFile() {
  closeAttachMenu();
  if (window.hellen?.pickFile) {
    const chosen = await window.hellen.pickFile();
    if (chosen) addDraftAttachment({ kind: "file", label: chosen.split("/").pop(), path: chosen });
    return;
  }
  if (window.showOpenFilePicker) {
    try {
      const [handle] = await window.showOpenFilePicker({ multiple: false });
      addDraftAttachment({ kind: "file", label: handle.name, path: `~/Projects/${handle.name}` });
      toast("Браузер отдаёт имя файла; путь подставлен как mock");
      return;
    } catch {
      return;
    }
  }
  addDraftAttachment({ kind: "file", label: "example.txt", path: "~/Projects/example.txt" });
  toast("Демо-файл: в приложении откроется нативный выбор");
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
  if (atHardLimit(chat)) {
    toast("Достигнут лимит контекста — сожми историю или начни новый чат", "bad");
    renderThread(true);
    return;
  }
  if (!text) return;
  const attachments = draftAttachments().slice();
  const userTurn = addTurn(chat, { parentId: chat.tipId, author: "you", text, attachments });
  chat.tipId = userTurn.id;
  draftAttachments().length = 0;
  renderComposerAttachments();
  input.value = "";
  autosizeInput();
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
  const plan = compactionPlan(chat);
  if (!plan) {
    toast("Пока нечего сжимать", "bad");
    return;
  }
  if (plan.previous) {
    state.summaries.push({
      id: `cmp-${Date.now()}`,
      kind: "compaction",
      title: `Компакция 1–${plan.previous.total}`,
      text: plan.previous.text,
      sourceChatId: chat.id,
      sourceTitle: chat.title,
      turns: plan.previous.covered.slice(),
      ratio: plan.previous.ratio,
      createdAt: plan.previous.createdAt,
      author: "agent",
    });
  }
  chat.compaction = {
    id: `comp-${Date.now()}`,
    text: plan.text,
    total: plan.covered,
    covered: plan.prefix.map((turn) => turn.id),
    previous: plan.previous ? plan.previous.id : null,
    ratio: 0.35,
    createdAt: Date.now(),
  };
  chat.consentDismissed = false;
  chat.forcePreview = false;
  state.expanded.delete(chat.id);
  renderThread();
  syncChrome();
  toast(`История сжата · 1–${plan.covered} · хвост ${messageCount(plan.tail.length)}`);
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
  renderThread(true);
  toast(`Выжимка сохранена в архив · ${messageCount(selected.length)} · сжато на ${Math.round(state.ratio * 100)}%`);
}

/* ---------- session settings ---------- */

function sectionHeading(text) {
  const heading = document.createElement("h4");
  heading.textContent = text;
  return heading;
}

function paramRow(label, content, options = {}) {
  const { readonly = false, hint = "" } = options;
  const row = document.createElement("div");
  row.className = "param-row";
  const name = document.createElement("span");
  name.className = "param-label";
  name.textContent = label;
  if (hint) name.title = hint;
  const value = document.createElement("div");
  value.className = readonly ? "param-value" : "param-control";
  if (typeof content === "string") value.textContent = content;
  else value.append(content);
  row.append(name, value);
  return row;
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
  const isSetup = state.setup;
  const chat = currentChat();
  if (!isSetup && !chat) {
    const note = document.createElement("p");
    note.className = "session-note";
    note.textContent = "Параметры появятся после первого сообщения.";
    body.append(note);
    return;
  }
  const appliedTitle = isSetup ? state.pending.title : chat.title;
  if (typeof state.titleDraft !== "string") state.titleDraft = appliedTitle;

  if (state.approval && !isSetup) {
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

  // Название
  const nameSection = document.createElement("section");
  nameSection.className = "param-section";
  nameSection.append(sectionHeading("Название"));
  const nameRow = document.createElement("div");
  nameRow.className = "panel-name";
  const titleInput = document.createElement("input");
  titleInput.id = "session-title";
  titleInput.placeholder = "Название разговора";
  titleInput.value = state.titleDraft;
  const applyButton = document.createElement("button");
  applyButton.type = "button";
  applyButton.id = "session-apply";
  applyButton.className = "chip";
  applyButton.textContent = "Применить";
  const syncApply = () => {
    const value = titleInput.value.trim();
    applyButton.disabled = value === "" || value === appliedTitle.trim();
  };
  const commitTitle = () => {
    const value = titleInput.value.trim();
    if (!value) {
      toast("Название не может быть пустым", "bad");
      return;
    }
    state.titleDraft = value;
    if (isSetup) {
      state.pending.title = value;
      state.pending.titleDraft = value;
      syncChrome();
    } else {
      chat.title = value;
      renderChatList();
      syncChrome();
    }
    toast("Название применено");
    renderSession();
  };
  titleInput.addEventListener("input", () => {
    state.titleDraft = titleInput.value;
    if (isSetup) state.pending.titleDraft = titleInput.value;
    syncApply();
  });
  titleInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    commitTitle();
  });
  applyButton.addEventListener("click", commitTitle);
  syncApply();
  nameRow.append(titleInput, applyButton);
  nameSection.append(nameRow);
  body.append(nameSection);

  // Неизменяемые параметры
  const fixedSection = document.createElement("section");
  fixedSection.className = "param-section";
  fixedSection.append(sectionHeading("Неизменяемые параметры"));
  if (isSetup) {
    const role = selectControl(
      [
        ["assistant", "assistant"],
        ["developer", "developer"],
        ["researcher", "researcher"],
      ],
      state.pending.role,
      (value) => {
        state.pending.role = value;
      },
    );
    role.id = "session-role";
    fixedSection.append(paramRow("Роль", role));

    const cwdRow = document.createElement("div");
    cwdRow.className = "dir-row";
    const cwd = document.createElement("input");
    cwd.id = "session-cwd";
    cwd.value = state.pending.cwd;
    cwd.addEventListener("input", () => {
      state.pending.cwd = cwd.value;
    });
    const pick = document.createElement("button");
    pick.type = "button";
    pick.id = "session-pick";
    pick.className = "icon";
    pick.textContent = "…";
    pick.title = "Выбрать каталог";
    pick.addEventListener("click", () => void pickDirectory());
    cwdRow.append(cwd, pick);
    fixedSection.append(paramRow("Каталог", cwdRow));
  } else {
    fixedSection.append(paramRow("Роль", chat.role, { readonly: true }));
    fixedSection.append(paramRow("Каталог", chat.cwd, { readonly: true }));
  }
  const fixedNote = document.createElement("p");
  fixedNote.className = "session-note";
  fixedNote.textContent = "Роль и каталог фиксируются после первого сообщения.";
  fixedSection.append(fixedNote);
  body.append(fixedSection);

  // Изменяемые параметры
  const mutableSection = document.createElement("section");
  mutableSection.className = "param-section";
  mutableSection.append(sectionHeading("Изменяемые параметры"));
  const context = selectControl(
    [
      ["dynamic", "динамика — выжимки"],
      ["static", "статика — как есть"],
    ],
    isSetup ? state.pending.context : chat.contextMode,
    (value) => {
      if (isSetup) {
        state.pending.context = value;
        return;
      }
      chat.contextMode = value;
      syncChrome();
    },
  );
  context.id = "session-context";
  context.title = "Применяется к будущим ходам";
  mutableSection.append(paramRow("Контекст", context));

  const depth = selectControl(
    ["0", "1", "2", "3"].map((value) => [value, value]),
    String(isSetup ? state.pending.depth : chat.depth),
    (value) => {
      if (isSetup) {
        state.pending.depth = value;
        return;
      }
      const next = Number(value);
      if (next > chat.depth) {
        requestApproval(`глубина ${chat.depth} → ${next}`, () => {
          chat.depth = next;
        });
        return;
      }
      chat.depth = next;
      renderSession();
      syncChrome();
    },
  );
  depth.id = "session-depth";
  depth.title = isSetup ? "Применяется к новому разговору" : "Вверх — approval, вниз — сразу";
  mutableSection.append(paramRow("Глубина", depth));

  if (!isSetup) {
    for (const [index, root] of chat.roots.entries()) {
      const wrap = document.createElement("div");
      wrap.className = "root-control";
      const path = document.createElement("span");
      path.textContent = root.path;
      path.title = root.path;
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
      wrap.append(path, mode, remove);
      mutableSection.append(paramRow("Root", wrap));
    }

    const addRoot = document.createElement("button");
    addRoot.type = "button";
    addRoot.className = "ghost add-root";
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
    mutableSection.append(addRoot);
  }

  const futureNote = document.createElement("p");
  futureNote.className = "session-note";
  futureNote.textContent = "Контекст и глубина применяются к будущим ходам; root действует только в этой сессии.";
  mutableSection.append(futureNote);
  body.append(mutableSection);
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
    kind: summary.kind || "summary",
    title: summary.title,
    text: summary.text,
    meta: `${summary.kind || "summary"} · ${summary.sourceTitle} · ${messageCount(summary.turns.length)}`,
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
  if (entity.summary) {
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
    if ((entity.summary.kind || "summary") === "summary") {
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
}

/* ---------- directory picker ---------- */

async function pickDirectory() {
  if (window.hellen?.pickDirectory) {
    const chosen = await window.hellen.pickDirectory();
    if (chosen) {
      state.pending.cwd = chosen;
      renderSession();
    }
    return;
  }
  if (window.showDirectoryPicker) {
    try {
      const handle = await window.showDirectoryPicker();
      state.pending.cwd = handle.name;
      renderSession();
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
  $("#attach-btn").addEventListener("click", (event) => {
    event.stopPropagation();
    if (state.attachMenu) {
      closeAttachMenu();
      return;
    }
    state.attachMenu = "root";
    renderAttachMenu();
  });
  document.addEventListener("click", (event) => {
    const path = event.composedPath();
    const inside = (...ids) => path.some((node) => node instanceof Element && ids.includes(node.id));
    if (state.attachMenu && !inside("attach-menu", "attach-btn")) closeAttachMenu();
    if (state.summaryMenu && !inside("summary-menu", "memory-btn")) closeSummaryMenu();
  });
  $("#memory-btn").addEventListener("click", (event) => {
    event.stopPropagation();
    if (state.summaryMode) {
      setSummaryMode(false);
      return;
    }
    if (state.summaryMenu) {
      closeSummaryMenu();
      return;
    }
    state.summaryMenu = true;
    renderSummaryMenu();
  });
  $("#cancel-memory").addEventListener("click", () => setSummaryMode(false));
  $("#make-memory").addEventListener("click", createSummary);
  $("#ratio").addEventListener("input", () => {
    state.ratio = Number($("#ratio").value) / 100;
    $("#ratio-value").textContent = `${$("#ratio").value}%`;
  });
  $("#send").addEventListener("click", sendMessage);
  $("#input").addEventListener("input", () => {
    saveDraft();
    autosizeInput();
  });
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
    const sealed = chat.compaction ? chat.compaction.covered : [];
    if (sealed.includes(tipParam)) {
      toast("Turn внутри сжатого префикса — только просмотр", "bad");
    } else {
      chat.tipId = tipParam;
      renderThread();
      syncChrome();
    }
  }
}
