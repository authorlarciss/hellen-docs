const $ = (selector, root = document) => root.querySelector(selector);

const state = {
  view: "welcome",
  currentId: "c1",
  memoryMode: false,
  selected: new Set(),
  ratio: 0.3,
  typing: false,
  chats: [
    {
      id: "c1",
      title: "Разговор 1",
      role: "role-assistant",
      model: "echo",
      time: "сегодня",
      messages: [
        {
          id: "m1",
          author: "you",
          text: "Проверь, как сейчас устроен runtime продукта",
          time: "12:20",
        },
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
        {
          id: "m3",
          author: "you",
          text: "Сожми первые сообщения в память",
          time: "12:22",
        },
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
      role: "role-assistant",
      model: "echo",
      time: "вчера",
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
      role: "role-assistant",
      model: "echo",
      time: "3 дня",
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
    role: "role-assistant",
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
    role: "role-assistant",
    created: "вчера, 18:10",
  },
];

function currentChat() {
  return state.chats.find((chat) => chat.id === state.currentId);
}

function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    node.hidden = true;
  }, 3500);
}

function setView(view) {
  state.view = view;
  for (const name of ["welcome", "chat-screen", "archive-screen", "settings-screen"]) {
    const node = document.getElementById(name);
    if (node) node.hidden = name !== view;
  }
  $("#crumb").textContent =
    view === "welcome" ? "Hellen" : view === "chat-screen" ? "Чаты" : view === "archive-screen" ? "Архив" : "Настройки";
  $("#archive-top").hidden = view === "archive-screen";
}

function renderChatList() {
  const list = $("#chat-list");
  list.replaceChildren();
  for (const chat of state.chats) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `chat-item${chat.id === state.currentId ? " active" : ""}`;
    const title = document.createElement("strong");
    title.textContent = chat.title;
    const meta = document.createElement("span");
    meta.textContent = `${chat.role} · ${chat.time}`;
    button.append(title, meta);
    button.addEventListener("click", () => openChat(chat.id));
    list.append(button);
  }
}

function openChat(id) {
  state.currentId = id;
  state.memoryMode = false;
  state.selected.clear();
  renderChatList();
  renderThread();
  setView("chat-screen");
  $("#memory-toolbar").hidden = true;
  $("#memory-btn").classList.remove("active");
  $("#memory-btn").textContent = "Память";
  const chat = currentChat();
  $("#chat-title").textContent = chat.title;
  $("#chat-subtitle").textContent = `${chat.role} · ${chat.model}`;
  const branchable = chat.messages.find((message) => message.variants);
  $("#branch-btn").disabled = !branchable;
  $("#branch-btn").textContent = branchable ? `Ветка ${branchable.branchIndex + 1}` : "Ветка —";
}

function messageElement(message) {
  if (message.kind === "memory") {
    const card = document.createElement("div");
    card.className = "memory-card";
    const title = document.createElement("strong");
    title.textContent = `Память · ${message.count} сообщения`;
    const text = document.createElement("p");
    text.textContent = message.text;
    const meta = document.createElement("span");
    meta.textContent = "сжато отдельно, не сообщение";
    card.append(title, text, meta);
    return card;
  }

  const row = document.createElement("article");
  row.className = `message ${message.author}`;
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
      renderThread();
      toast(`Переключено на ветку ${message.branchIndex + 1}`);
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

function renderThread() {
  const chat = currentChat();
  const thread = $("#thread");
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
  if (state.typing) {
    const typing = document.createElement("div");
    typing.className = "typing";
    typing.textContent = "agent печатает…";
    thread.append(typing);
  }
  $("#context-pill").textContent = `контекст · ${Math.ceil(thread.textContent.length / 1000)}k`;
  thread.scrollTop = thread.scrollHeight;
}

function toggleSelection(id, checked) {
  if (checked) state.selected.add(id);
  else state.selected.delete(id);
  renderThread();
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
  renderThread();
  updateSelectionState();
}

function sendMessage() {
  const input = $("#input");
  const text = input.value.trim();
  if (!text || state.typing) return;
  const chat = currentChat();
  chat.messages.push({ id: `m${Date.now()}`, author: "you", text, time: "сейчас" });
  input.value = "";
  state.typing = true;
  renderThread();
  setTimeout(() => {
    chat.messages.push({
      id: `m${Date.now() + 1}`,
      author: "agent",
      text: "Понял. В прототипе это заглушка ответа — реальный агент подключён в приложении.",
      time: "сейчас",
    });
    state.typing = false;
    renderThread();
  }, 700);
}

function summarizeSelection() {
  const indices = selectedIndices();
  if (indices.length === 0) return;
  const start = Math.min(...indices);
  const end = Math.max(...indices);
  if (indices.length !== end - start + 1) {
    toast("Диапазон должен быть непрерывным");
    return;
  }
  const chat = currentChat();
  const selected = chat.messages.slice(start, end + 1);
  const memory = {
    kind: "memory",
    id: `memory-${Date.now()}`,
    count: selected.length,
    text: selected.map((message) => message.text).join(" ").slice(0, 180) + (selected.map((m) => m.text).join(" ").length > 180 ? "…" : ""),
  };
  chat.messages.splice(start, selected.length, memory);
  state.memoryMode = false;
  state.selected.clear();
  $("#memory-toolbar").hidden = true;
  $("#memory-btn").classList.remove("active");
  $("#memory-btn").textContent = "Память";
  renderThread();
  toast(`Создана память из ${selected.length} сообщений`);
}

function openArchive() {
  setView("archive-screen");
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

function newChat() {
  const id = `c${Date.now()}`;
  state.chats.unshift({
    id,
    title: "Новый разговор",
    role: "role-assistant",
    model: "echo",
    time: "сейчас",
    messages: [],
  });
  openChat(id);
}

function startApp() {
  setView("chat-screen");
  openChat("c1");
}

function bind() {
  $("#start").addEventListener("click", startApp);
  $("#new-chat").addEventListener("click", newChat);
  $("#archive-link").addEventListener("click", openArchive);
  $("#archive-top").addEventListener("click", openArchive);
  $("#settings-link").addEventListener("click", () => setView("settings-screen"));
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
  $("#input").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  });
  $("#branch-btn").addEventListener("click", () => {
    const chat = currentChat();
    const branchable = chat.messages.find((message) => message.variants);
    if (!branchable) return;
    branchable.branchIndex = (branchable.branchIndex + 1) % branchable.variants.length;
    renderThread();
    toast(`Ветка ${branchable.branchIndex + 1}`);
    $("#branch-btn").textContent = `Ветка ${branchable.branchIndex + 1}`;
  });
  $("#archive-search").addEventListener("input", renderArchive);
  $("#archive-kind").addEventListener("change", renderArchive);
}

for (const button of document.querySelectorAll("[data-window-action]")) {
  button.addEventListener("click", () => {
    const action = button.dataset.windowAction;
    if (window.hellen?.windowControl) {
      window.hellen.windowControl(action);
      return;
    }
    toast(
      action === "close"
        ? "В приложении Hellen эта кнопка закроет окно"
        : "Управление окном доступно в приложении Hellen",
    );
  });
}

bind();
renderChatList();
const preview = new URLSearchParams(window.location.search).get("screen");
if (preview === "chat") {
  startApp();
} else if (preview === "archive") {
  setView("welcome");
  openArchive();
} else {
  setView("welcome");
}
