const $ = (selector, root = document) => root.querySelector(selector);
const setupPanel = $("#setup-panel");

const DAY = 86400000;
const DEFAULT_PENDING = {
  title: "",
  role: "assistant",
  cwd: "~/Projects",
  depth: "0",
  context: "dynamic",
  draft: "",
};

const state = {
  mode: "agent",
  setup: false,
  currentId: "c1",
  memoryMode: false,
  selected: new Set(),
  ratio: 0.3,
  typingChat: null,
  pending: { ...DEFAULT_PENDING },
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
      messages: [
        { id: "m1", author: "you", text: "Проверь, как сейчас устроен runtime продукта", time: "12:20" },
        {
          id: "m2",
          author: "agent",
          text: "Сейчас runtime — sidecar, который поднимает agent, Agora и UI на loopback. Пользователь видит одно окно и один разговор.",
          time: "12:20",
          variants: [
            "Сейчас runtime — sidecar, который поднимает agent, Agora и UI на loopback. Пользователь видит одно окно и один разговор.",
            "Runtime — это композиция: agent, Agora и UI живут в одном sidecar-процессе, а shell получает только URL.",
            "Под капотом — agent + Agora + UI. Для пользователя это просто Hellen и его разговор.",
          ],
          branchIndex: 0,
        },
        { id: "m3", author: "you", text: "Сожми первые сообщения в память", time: "12:22" },
        {
          id: "m4",
          author: "agent",
          text: "Выбери непрерывный диапазон и процент сжатия — я сохраню выжимку отдельно, без служебного сообщения.",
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
      messages: [
        { id: "m5", author: "you", text: "Как устроен архив?", time: "18:10" },
        {
          id: "m6",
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
      messages: [
        { id: "m7", author: "you", text: "Что такое ветка?", time: "09:00" },
        {
          id: "m8",
          author: "agent",
          text: "Ветка — вариант продолжения с того же места. Старый вариант не исчезает, новый становится текущей линией.",
          time: "09:00",
          variants: [
            "Ветка — вариант продолжения с того же места. Старый вариант не исчезает, новый становится текущей линией.",
            "Ветка позволяет попробовать другой ответ, не теряя предыдущий. Это как версия разговора.",
          ],
          branchIndex: 0,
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
    id: "t_m2",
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
  setRail(mode);
  if (mode === "agent") renderChatHead();
}

function renderChatHead() {
  if (state.setup) {
    $("#chat-title").textContent = "Новый разговор";
    $("#chat-subtitle").textContent = "Параметры старта · ещё не отправлено";
    $("#chat-context-wrap").hidden = true;
    $("#branch-btn").hidden = true;
    $("#memory-btn").hidden = true;
    $("#context-pill").hidden = true;
    $("#thread").hidden = false;
    $("#send").disabled = false;
    $("#input").placeholder = "Напиши первое сообщение…";
    return;
  }
  const chat = currentChat();
  if (!chat) return;
  $("#chat-title").textContent = chat.title;
  $("#chat-subtitle").textContent =
    `${chat.role} · глубина ${chat.depth} · ${chat.contextMode === "dynamic" ? "динамика" : "статика"}`;
  $("#chat-context").value = chat.contextMode;
  $("#chat-context-wrap").hidden = false;
  $("#branch-btn").hidden = false;
  $("#memory-btn").hidden = false;
  $("#context-pill").hidden = false;
  $("#thread").hidden = false;
  $("#input").placeholder = "Сообщение агенту…";
  $("#send").disabled = state.typingChat === chat.id;
  syncBranchButton();
}

function syncBranchButton() {
  const chat = currentChat();
  const button = $("#branch-btn");
  if (!chat) return;
  const branchable = chat.messages.find((message) => message.variants);
  button.disabled = !branchable;
  button.textContent = branchable
    ? `Ветка ${branchable.branchIndex + 1}/${branchable.variants.length}`
    : "Ветка —";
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
  state.memoryMode = false;
  state.selected.clear();
  setMode("agent");
  $("#thread").hidden = false;
  renderChatList();
  renderThread();
  fillPending();
  $("#input").value = state.pending.draft || "";
  $("#memory-toolbar").hidden = true;
  $("#memory-btn").classList.remove("active");
  $("#memory-btn").textContent = "Память";
  renderChatHead();
  $("#input").focus();
}

function openChat(id) {
  saveDraft();
  state.setup = false;
  state.currentId = id;
  state.memoryMode = false;
  state.selected.clear();
  const chat = currentChat();
  if (!chat) return;
  renderChatList();
  renderThread();
  setMode("agent");
  renderChatHead();
  $("#memory-toolbar").hidden = true;
  $("#memory-btn").classList.remove("active");
  $("#memory-btn").textContent = "Память";
  $("#input").value = chat.draft || "";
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

function messageElement(message) {
  if (message.kind === "memory") {
    const card = document.createElement("div");
    card.className = "memory-card";
    const title = document.createElement("strong");
    title.textContent = `Память · ${messageCount(message.count)}`;
    const text = document.createElement("p");
    text.textContent = message.text;
    const meta = document.createElement("span");
    meta.textContent = `сжато на ${Math.round(message.ratio * 100)}% · не сообщение`;
    card.append(title, text, meta);
    return card;
  }
  const row = document.createElement("article");
  row.className = `message ${message.author === "you" ? "user" : message.author}`;
  if (state.memoryMode && state.selected.has(message.id)) row.classList.add("selected");
  row.dataset.id = message.id;
  const meta = document.createElement("div");
  meta.className = "meta";
  const left = document.createElement("span");
  left.textContent = `${message.author === "you" ? "вы" : "agent"} · ${message.time}`;
  meta.append(left);
  if (state.memoryMode) {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "select-box";
    box.checked = state.selected.has(message.id);
    box.addEventListener("click", (event) => event.stopPropagation());
    box.addEventListener("change", () => toggleSelection(message.id, box.checked));
    left.prepend(box);
  }
  row.append(meta);
  const text = document.createElement("div");
  text.className = "text";
  text.textContent = message.variants ? message.variants[message.branchIndex] : message.text;
  row.append(text);
  if (message.variants) {
    const branches = document.createElement("div");
    branches.className = "branch-row";
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = `Ветка ${message.branchIndex + 1}/${message.variants.length} · ещё вариант`;
    chip.addEventListener("click", (event) => {
      event.stopPropagation();
      message.branchIndex = (message.branchIndex + 1) % message.variants.length;
      renderThread(true);
      syncBranchButton();
      revealMessage(message.id);
      toast(`Переключено на ветку ${message.branchIndex + 1}/${message.variants.length}`);
    });
    branches.append(chip);
    row.append(branches);
  }
  row.addEventListener("click", () => {
    if (!state.memoryMode) return;
    toggleSelection(message.id, !state.selected.has(message.id));
  });
  return row;
}

function revealMessage(id) {
  const row = document.querySelector(`.message[data-id="${id}"]`);
  if (row) row.scrollIntoView({ block: "nearest" });
}

function contextSize(chat) {
  return chat.messages.reduce((sum, message) => {
    const text = message.variants ? message.variants[message.branchIndex] : message.text;
    return sum + (text ? text.length : 0);
  }, 0);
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
  if (chat.messages.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "С чего начнём? Опиши задачу или выбери подсказку.";
    thread.append(empty);
    for (const prompt of ["Объясни проект", "Найди в архиве", "Спланируй изменение"]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chip";
      button.textContent = prompt;
      button.style.margin = "0 6px";
      button.addEventListener("click", () => {
        $("#input").value = prompt;
        $("#input").focus();
      });
      thread.append(button);
    }
  } else {
    for (const message of chat.messages) thread.append(messageElement(message));
  }
  const typingHere = state.typingChat === chat.id;
  if (typingHere) {
    const typing = document.createElement("div");
    typing.className = "typing";
    typing.textContent = "agent печатает…";
    thread.append(typing);
  }
  const size = contextSize(chat);
  const pill = $("#context-pill");
  pill.textContent = `≈${size >= 1000 ? `${(size / 1000).toFixed(1)}k` : size} симв.`;
  pill.title = "Оценка объёма контекста разговора";
  $("#send").disabled = typingHere;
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
  return chat.messages
    .map((message, index) => (message.kind !== "memory" && state.selected.has(message.id) ? index : -1))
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

function setMemoryMode(enabled) {
  state.memoryMode = enabled;
  state.selected.clear();
  $("#memory-toolbar").hidden = !enabled;
  $("#memory-btn").classList.toggle("active", enabled);
  $("#memory-btn").textContent = enabled ? "Выбор" : "Память";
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
    contextMode: state.pending.context,
    createdAt: Date.now(),
    draft: "",
    messages: [],
  };
  state.chats.push(chat);
  state.pending = { ...DEFAULT_PENDING };
  state.setup = false;
  state.currentId = chat.id;
  renderChatList();
  setMode("agent");
  renderChatHead();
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
  chat.messages.push({ id: `m${Date.now()}`, author: "you", text, time: "сейчас" });
  input.value = "";
  chat.draft = "";
  state.typingChat = chat.id;
  renderThread();
  setTimeout(() => {
    chat.messages.push({
      id: `m${Date.now() + 1}`,
      author: "agent",
      text: "Понял. В прототипе это заглушка ответа — реальный агент подключён в приложении.",
      time: "сейчас",
    });
    if (state.typingChat === chat.id) state.typingChat = null;
    renderThread();
  }, 700);
}

function summarizeSelection() {
  const indices = selectedIndices();
  if (indices.length === 0) return;
  const start = Math.min(...indices);
  const end = Math.max(...indices);
  if (indices.length !== end - start + 1) {
    toast("Диапазон должен быть непрерывным", "bad");
    return;
  }
  const chat = currentChat();
  const selected = chat.messages.slice(start, end + 1);
  const joined = selected.map((message) => message.text).join(" ");
  const limit = Math.max(60, Math.round(320 * (1 - state.ratio)));
  const memory = {
    kind: "memory",
    id: `memory-${Date.now()}`,
    count: selected.length,
    ratio: state.ratio,
    text: joined.slice(0, limit) + (joined.length > limit ? "…" : ""),
  };
  chat.messages.splice(start, selected.length, memory);
  state.memoryMode = false;
  state.selected.clear();
  $("#memory-toolbar").hidden = true;
  $("#memory-btn").classList.remove("active");
  $("#memory-btn").textContent = "Память";
  renderThread();
  toast(`Память создана: ${messageCount(selected.length)} · сжато на ${Math.round(state.ratio * 100)}%`);
}

function openArchive() {
  saveDraft();
  setMode("archive");
  renderArchive();
}

function renderArchive() {
  const query = $("#archive-search").value.trim().toLowerCase();
  const kind = $("#archive-kind").value;
  const list = $("#archive-list");
  list.replaceChildren();
  const filtered = archiveEntities.filter((entity) => {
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
  for (const [key, value] of [
    ["kind", entity.kind],
    ["role", entity.role],
    ["created", entity.created],
    ["id", entity.id],
    ["text", entity.text],
  ]) {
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
}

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

function bind() {
  $("#new-chat").addEventListener("click", openSetup);
  $("#settings-link").addEventListener("click", () => {
    saveDraft();
    setMode("settings");
  });
  $("#close-inspector").addEventListener("click", () => {
    $("#inspector").hidden = true;
  });
  $("#memory-btn").addEventListener("click", () => setMemoryMode(!state.memoryMode));
  $("#cancel-memory").addEventListener("click", () => setMemoryMode(false));
  $("#make-memory").addEventListener("click", summarizeSelection);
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
  $("#chat-context").addEventListener("change", () => {
    const chat = currentChat();
    if (!chat) return;
    chat.contextMode = $("#chat-context").value;
    renderChatHead();
    toast("Настройка контекста сохранена для этого разговора");
  });
  $("#branch-btn").addEventListener("click", () => {
    const chat = currentChat();
    const branchable = chat.messages.find((message) => message.variants);
    if (!branchable) return;
    branchable.branchIndex = (branchable.branchIndex + 1) % branchable.variants.length;
    renderThread(true);
    syncBranchButton();
    revealMessage(branchable.id);
    toast(`Ветка ${branchable.branchIndex + 1}/${branchable.variants.length}`);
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
const preview = new URLSearchParams(window.location.search).get("screen");
if (preview === "new") openSetup();
else if (preview === "archive") openArchive();
else if (preview === "editor") {
  saveDraft();
  setMode("editor");
} else openChat("c1");
