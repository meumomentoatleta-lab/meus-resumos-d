/* =========================================
   DADOS
========================================= */

let subjects = [];

let mindmaps = [];

let flashcards = [];

let summaryDocuments = [];

let selectedSummaryPath = "";

let topicRelevance = {};

let contestEntries = [];

const PERFORMANCE_STORAGE_KEY = "meus_estudos_topic_performance";
let performanceSubjects = [];

function mergePerformanceSubjects(defaultSubjects, savedSubjects) {
  const mergedSubjects = JSON.parse(JSON.stringify(defaultSubjects));

  savedSubjects.forEach((savedSubject) => {
    let subject = mergedSubjects.find((entry) => entry.id === savedSubject.id);

    if (!subject) {
      mergedSubjects.push(JSON.parse(JSON.stringify(savedSubject)));
      return;
    }

    subject.name = savedSubject.name || subject.name;
    (savedSubject.topics || []).forEach((savedTopic) => {
      let topic = subject.topics.find((entry) => entry.id === savedTopic.id);

      if (!topic) {
        subject.topics.push(JSON.parse(JSON.stringify(savedTopic)));
        return;
      }

      topic.name = savedTopic.name || topic.name;
      const recordsByDate = new Map(
        [...(topic.records || []), ...(savedTopic.records || [])].map(
          (record) => [record.date, record],
        ),
      );
      topic.records = [...recordsByDate.values()].sort((left, right) =>
        left.date.localeCompare(right.date),
      );
    });
  });

  return mergedSubjects;
}

async function loadPerformanceData() {
  const response = await fetch("data/study-performance.json");

  if (!response.ok) {
    throw new Error("Não foi possível carregar data/study-performance.json.");
  }

  const data = await response.json();

  if (!Array.isArray(data.subjects)) {
    throw new Error("Os dados de desempenho precisam conter uma lista de matérias.");
  }

  performanceSubjects = data.subjects;

  try {
    const saved = localStorage.getItem(PERFORMANCE_STORAGE_KEY);

    if (saved) {
      const storedSubjects = JSON.parse(saved);

      if (!Array.isArray(storedSubjects)) {
        throw new Error("Os registros de desempenho salvos estão inválidos.");
      }

      performanceSubjects = mergePerformanceSubjects(
        data.subjects,
        storedSubjects,
      );
    }
  } catch (error) {
    console.error(error);
    const status = document.getElementById("performanceStatus");
    if (status) {
      status.textContent =
        "Não foi possível ler os registros locais. Os dados iniciais continuam disponíveis.";
      status.classList.add("is-error");
    }
  }
}

function createSvgElement(name, attributes = {}, text = "") {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);

  Object.entries(attributes).forEach(([key, value]) => {
    element.setAttribute(key, value);
  });

  if (text) {
    element.textContent = text;
  }

  return element;
}

function createPerformanceChart(topic) {
  const card = document.createElement("article");
  card.className = "performance-topic-card";

  const header = document.createElement("header");
  const title = document.createElement("h3");
  title.textContent = topic.name;
  header.appendChild(title);

  const records = [...topic.records].sort((left, right) =>
    left.date.localeCompare(right.date),
  );
  const latest = records[records.length - 1];
  const latestValue = document.createElement("span");
  latestValue.className = "performance-latest";
  latestValue.textContent = latest
    ? `Último: ${formatPercentage(latest.percentage)}`
    : "Sem registros";
  header.appendChild(latestValue);
  card.appendChild(header);

  if (records.length === 0) {
    const empty = document.createElement("p");
    empty.className = "performance-chart-empty";
    empty.textContent = "Adicione um registro para começar o gráfico.";
    card.appendChild(empty);
    return card;
  }

  const width = 500;
  const height = 230;
  const plot = { left: 48, right: 486, top: 18, bottom: 177 };
  const chart = createSvgElement("svg", {
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": `Percentual de acertos em ${topic.name} ao longo do tempo`,
    class: "performance-chart",
  });
  const firstTime = new Date(`${records[0].date}T00:00:00`).getTime();
  const lastTime = new Date(`${records[records.length - 1].date}T00:00:00`).getTime();
  const dateRange = lastTime - firstTime;
  const points = records.map((record, index) => ({
    x:
      records.length === 1 || dateRange === 0
        ? (plot.left + plot.right) / 2
        : plot.left +
          ((new Date(`${record.date}T00:00:00`).getTime() - firstTime) /
            dateRange) *
            (plot.right - plot.left),
    y: plot.bottom - (record.percentage / 100) * (plot.bottom - plot.top),
    record,
  }));

  [0, 25, 50, 75, 100].forEach((value) => {
    const y = plot.bottom - (value / 100) * (plot.bottom - plot.top);
    chart.appendChild(
      createSvgElement("line", {
        x1: plot.left,
        x2: plot.right,
        y1: y,
        y2: y,
        class: "performance-gridline",
      }),
    );
    chart.appendChild(
      createSvgElement(
        "text",
        { x: plot.left - 8, y: y + 4, "text-anchor": "end", class: "performance-axis-label" },
        `${value}%`,
      ),
    );
  });

  chart.appendChild(
    createSvgElement("line", {
      x1: plot.left,
      x2: plot.left,
      y1: plot.top,
      y2: plot.bottom,
      class: "performance-axis",
    }),
  );
  chart.appendChild(
    createSvgElement("line", {
      x1: plot.left,
      x2: plot.right,
      y1: plot.bottom,
      y2: plot.bottom,
      class: "performance-axis",
    }),
  );

  if (points.length > 1) {
    const path = points
      .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`)
      .join(" ");
    chart.appendChild(
      createSvgElement("path", { d: path, class: "performance-line" }),
    );
  }

  points.forEach(({ x, y, record }) => {
    const point = createSvgElement("circle", {
      cx: x,
      cy: y,
      r: 5,
      class:
        record.percentage < 70
          ? "performance-point performance-point-below-target"
          : "performance-point",
    });
    point.appendChild(
      createSvgElement(
        "title",
        {},
        `${new Intl.DateTimeFormat("pt-BR").format(
          new Date(`${record.date}T00:00:00`),
        )}: ${formatPercentage(record.percentage)}`,
      ),
    );
    chart.appendChild(point);
  });

  const firstLabel = new Intl.DateTimeFormat("pt-BR").format(
    new Date(`${records[0].date}T00:00:00`),
  );
  const lastLabel = new Intl.DateTimeFormat("pt-BR").format(
    new Date(`${records[records.length - 1].date}T00:00:00`),
  );
  chart.appendChild(
    createSvgElement(
      "text",
      { x: plot.left, y: 207, class: "performance-axis-label" },
      firstLabel,
    ),
  );
  if (records.length > 1) {
    chart.appendChild(
      createSvgElement(
        "text",
        {
          x: plot.right,
          y: 207,
          "text-anchor": "end",
          class: "performance-axis-label",
        },
        lastLabel,
      ),
    );
  }

  card.appendChild(chart);
  return card;
}

function renderPerformanceDashboard() {
  const subjectSelect = document.getElementById("performanceSubject");
  const subjectFilter = document.getElementById("performanceSubjectFilter");
  const topicSubjectSelect = document.getElementById("performanceTopicSubject");
  const topicSelect = document.getElementById("performanceTopic");
  const chartContainer = document.getElementById("performanceTopicCharts");
  const summaryTableBody = document.getElementById(
    "performanceSummaryTableBody",
  );
  const emptyState = document.getElementById("performanceEmptyState");

  if (
    !subjectSelect ||
    !subjectFilter ||
    !topicSubjectSelect ||
    !topicSelect ||
    !chartContainer ||
    !summaryTableBody ||
    !emptyState
  ) {
    return;
  }

  [subjectSelect, subjectFilter, topicSubjectSelect].forEach((select) => {
    const previousValue = select.value;
    select.replaceChildren();

    performanceSubjects.forEach((subject) => {
      const option = document.createElement("option");
      option.value = subject.id;
      option.textContent = subject.name;
      select.appendChild(option);
    });

    if (performanceSubjects.some((subject) => subject.id === previousValue)) {
      select.value = previousValue;
    } else if (performanceSubjects.some((subject) => subject.id === "cienciaDados")) {
      select.value = "cienciaDados";
    }
  });

  const entrySubject = performanceSubjects.find(
    (subject) => subject.id === subjectSelect.value,
  );
  const availableTopics = entrySubject?.topics || [];
  const previousTopic = topicSelect.value;
  topicSelect.replaceChildren();
  availableTopics.forEach((topic) => {
    const option = document.createElement("option");
    option.value = topic.id;
    option.textContent = topic.name;
    topicSelect.appendChild(option);
  });
  if (availableTopics.some((topic) => topic.id === previousTopic)) {
    topicSelect.value = previousTopic;
  }

  const visibleSubject = performanceSubjects.find(
    (subject) => subject.id === subjectFilter.value,
  );
  const topics = visibleSubject?.topics || [];
  summaryTableBody.replaceChildren(
    ...topics.map((topic) => {
      const row = document.createElement("tr");
      const nameCell = document.createElement("td");
      const percentageCell = document.createElement("td");
      const latestRecord = [...topic.records].sort((left, right) =>
        left.date.localeCompare(right.date),
      )[topic.records.length - 1];

      nameCell.textContent = topic.name;
      percentageCell.textContent = latestRecord
        ? formatPercentage(latestRecord.percentage)
        : "Sem registro";
      if (!latestRecord) {
        percentageCell.className = "relevance-unset";
      }

      row.append(nameCell, percentageCell);
      return row;
    }),
  );
  chartContainer.replaceChildren(
    ...topics.map((topic) => createPerformanceChart(topic)),
  );
  emptyState.hidden = topics.length > 0;
}

function setPerformanceStatus(message, isError = false) {
  const status = document.getElementById("performanceStatus");
  status.textContent = message;
  status.classList.toggle("is-error", isError);
}

function persistPerformanceSubjects(updatedSubjects, successMessage) {
  try {
    localStorage.setItem(
      PERFORMANCE_STORAGE_KEY,
      JSON.stringify(updatedSubjects),
    );
  } catch (error) {
    console.error(error);
    setPerformanceStatus(
      "Não foi possível salvar. Verifique o espaço disponível no navegador.",
      true,
    );
    return false;
  }

  performanceSubjects = updatedSubjects;
  setPerformanceStatus(successMessage);
  return true;
}

function createPerformanceId(name, usedIds) {
  const baseId =
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "novo";
  let id = baseId;
  let suffix = 2;

  while (usedIds.has(id)) {
    id = `${baseId}-${suffix}`;
    suffix += 1;
  }

  return id;
}

function savePerformanceSubject(event) {
  event.preventDefault();

  const input = document.getElementById("newPerformanceSubjectName");
  const name = input.value.trim();
  const normalizedName = name.toLocaleLowerCase("pt-BR");

  if (!name) {
    setPerformanceStatus("Informe o nome da matéria.", true);
    return;
  }

  if (
    performanceSubjects.some(
      (subject) => subject.name.toLocaleLowerCase("pt-BR") === normalizedName,
    )
  ) {
    setPerformanceStatus("Essa matéria já está cadastrada.", true);
    return;
  }

  const updatedSubjects = JSON.parse(JSON.stringify(performanceSubjects));
  const newSubject = {
    id: createPerformanceId(
      name,
      new Set(updatedSubjects.map((subject) => subject.id)),
    ),
    name,
    topics: [],
  };
  updatedSubjects.push(newSubject);

  if (!persistPerformanceSubjects(updatedSubjects, "Matéria cadastrada.")) {
    return;
  }

  input.value = "";
  renderPerformanceDashboard();
  document.getElementById("performanceSubject").value = newSubject.id;
  document.getElementById("performanceSubjectFilter").value = newSubject.id;
  renderPerformanceDashboard();
}

function savePerformanceTopic(event) {
  event.preventDefault();

  const subjectId = document.getElementById("performanceTopicSubject").value;
  const input = document.getElementById("newPerformanceTopicName");
  const name = input.value.trim();
  const normalizedName = name.toLocaleLowerCase("pt-BR");

  if (!name) {
    setPerformanceStatus("Informe o nome do assunto.", true);
    return;
  }

  const updatedSubjects = JSON.parse(JSON.stringify(performanceSubjects));
  const subject = updatedSubjects.find((entry) => entry.id === subjectId);

  if (!subject) {
    setPerformanceStatus("Selecione uma matéria válida.", true);
    return;
  }

  if (
    subject.topics.some(
      (topic) => topic.name.toLocaleLowerCase("pt-BR") === normalizedName,
    )
  ) {
    setPerformanceStatus("Esse assunto já está cadastrado nessa matéria.", true);
    return;
  }

  const topic = {
    id: createPerformanceId(
      name,
      new Set(subject.topics.map((entry) => entry.id)),
    ),
    name,
    records: [],
  };
  subject.topics.push(topic);

  if (!persistPerformanceSubjects(updatedSubjects, "Assunto cadastrado.")) {
    return;
  }

  input.value = "";
  document.getElementById("performanceSubject").value = subjectId;
  document.getElementById("performanceSubjectFilter").value = subjectId;
  renderPerformanceDashboard();
  document.getElementById("performanceTopic").value = topic.id;
}

function savePerformanceEntry(event) {
  event.preventDefault();

  const subjectId = document.getElementById("performanceSubject").value;
  const topicId = document.getElementById("performanceTopic").value;
  const date = document.getElementById("performanceDate").value;
  const percentage = Number(
    document.getElementById("performancePercentage").value,
  );

  if (!date || !Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
    setPerformanceStatus("Informe uma data e um percentual entre 0 e 100.", true);
    return;
  }

  const updatedSubjects = JSON.parse(JSON.stringify(performanceSubjects));
  const subject = updatedSubjects.find((entry) => entry.id === subjectId);
  const topic = subject?.topics.find((entry) => entry.id === topicId);

  if (!topic) {
    setPerformanceStatus(
      "Não foi possível localizar o assunto selecionado.",
      true,
    );
    return;
  }

  const existingRecord = topic.records.find((record) => record.date === date);

  if (existingRecord) {
    existingRecord.percentage = percentage;
  } else {
    topic.records.push({ date, percentage });
  }
  topic.records.sort((left, right) => left.date.localeCompare(right.date));

  if (!persistPerformanceSubjects(updatedSubjects, "Registro salvo.")) {
    return;
  }

  document.getElementById("performanceSubjectFilter").value = subjectId;
  document.getElementById("performancePercentage").value = "";
  renderPerformanceDashboard();
}

async function loadConcursos() {
  const response = await fetch("data/concursos/concursos.json");

  if (!response.ok) {
    throw new Error("Não foi possível carregar data/concursos/concursos.json.");
  }

  const data = await response.json();
  contestEntries = Array.isArray(data.concursos) ? data.concursos : [];
}

async function loadSubjectCollection(subject, pathKey, dataKey) {
  const response = await fetch(subject[pathKey]);

  if (!response.ok) {
    throw new Error(`Não foi possível carregar ${subject[pathKey]}.`);
  }

  const data = await response.json();
  const items = Array.isArray(data[dataKey]) ? data[dataKey] : [];

  return items.map((item) => ({
    ...item,
    subjectId: subject.id,
    subject: item.subject || data.subject || subject.name,
  }));
}

async function loadTopicRelevance() {
  try {
    const response = await fetch("data/relevancia.json");

    if (!response.ok) {
      throw new Error("Não foi possível carregar data/relevancia.json.");
    }

    const data = await response.json();
    topicRelevance = data.subjects || {};
  } catch (error) {
    console.error(error);
    topicRelevance = {};
  }
}

function formatTopicRelevance(subjectId, topicId) {
  const entries = getTopicBancaEntries(subjectId, topicId);

  if (entries.length === 0) {
    return "Relevância não cadastrada";
  }

  return entries
    .map(([banca, percentage]) => `${banca}: ${formatPercentage(percentage)}`)
    .join(" | ");
}

function getTopicBancaEntries(subjectId, topicId) {
  const bancas = topicRelevance[subjectId]?.[topicId]?.bancas;

  if (!bancas || typeof bancas !== "object" || Array.isArray(bancas)) {
    return [];
  }

  return Object.entries(bancas).filter(
    ([banca, percentage]) =>
      banca.trim() !== "" &&
      ((typeof percentage === "number" &&
        Number.isFinite(percentage) &&
        percentage >= 0 &&
        percentage <= 100) ||
        percentage === "<1%"),
  );
}

function formatPercentage(percentage) {
  if (typeof percentage === "string") {
    return percentage;
  }

  return `${new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits: 2,
  }).format(percentage)}%`;
}

function getRelevanceTopics() {
  const topicsById = new Map();

  function addTopic(item) {
    if (!item.id) {
      return;
    }

    const key = `${item.subjectId}:${item.id}`;
    let topic = topicsById.get(key);

    if (!topic) {
      topic = {
        id: item.id,
        subjectId: item.subjectId,
        subject:
          item.subject ||
          subjects.find((entry) => entry.id === item.subjectId)?.name ||
          item.subjectId,
        title: item.title || item.topic || item.id,
      };
      topicsById.set(key, topic);
    }
  }

  mindmaps.forEach(addTopic);
  summaryDocuments.forEach(addTopic);

  Object.entries(topicRelevance).forEach(([subjectId, subjectTopics]) => {
    Object.entries(subjectTopics).forEach(([id, relevance]) => {
      const key = `${subjectId}:${id}`;

      if (!topicsById.has(key)) {
        const subject = subjects.find((entry) => entry.id === subjectId);
        topicsById.set(key, {
          id,
          subjectId,
          subject: subject?.name || subjectId,
          title: relevance.title || id,
        });
      }
    });
  });

  return [...topicsById.values()]
    .filter(
      (topic) => getTopicBancaEntries(topic.subjectId, topic.id).length > 0,
    )
    .sort(
      (left, right) =>
        left.subject.localeCompare(right.subject, "pt-BR") ||
        left.title.localeCompare(right.title, "pt-BR"),
    );
}

function renderRelevanceDashboard() {
  const select = document.getElementById("relevanceSubject");
  const bancaSelect = document.getElementById("relevanceBanca");
  const sortSelect = document.getElementById("relevanceSort");
  const searchInput = document.getElementById("relevanceSearch");
  const tableBody = document.getElementById("relevanceTableBody");
  const emptyState = document.getElementById("relevanceEmptyState");

  if (
    !select ||
    !bancaSelect ||
    !sortSelect ||
    !searchInput ||
    !tableBody ||
    !emptyState
  ) {
    return;
  }

  const selectedSubject = select.value || "all";
  const selectedBanca = bancaSelect.value || "all";
  const topics = getRelevanceTopics();
  const availableSubjects = new Map(
    topics.map((topic) => [topic.subjectId, topic.subject]),
  );

  select.replaceChildren(new Option("Todas as matérias", "all"));
  availableSubjects.forEach((name, id) => {
    select.add(new Option(name, id));
  });
  select.value = availableSubjects.has(selectedSubject)
    ? selectedSubject
    : "all";

  const availableBancas = [
    ...new Set(
      topics.flatMap((topic) =>
        getTopicBancaEntries(topic.subjectId, topic.id).map(([banca]) => banca),
      ),
    ),
  ].sort((left, right) => left.localeCompare(right, "pt-BR"));

  bancaSelect.replaceChildren(new Option("Todas as bancas", "all"));
  [...new Set(availableBancas)].forEach((banca) => {
    bancaSelect.add(new Option(banca, banca));
  });
  bancaSelect.value = availableBancas.includes(selectedBanca)
    ? selectedBanca
    : "all";

  const relevanceCount = topics.reduce(
    (count, topic) =>
      count + getTopicBancaEntries(topic.subjectId, topic.id).length,
    0,
  );

  document.getElementById("relevanceTopicCount").textContent = topics.length;
  document.getElementById("relevanceTrackedCount").textContent = relevanceCount;
  document.getElementById("relevanceBancaCount").textContent = new Set(
    availableBancas,
  ).size;

  const query = searchInput.value.trim().toLocaleLowerCase("pt-BR");
  const filteredTopics = topics.filter((topic) => {
    const matchesSubject =
      select.value === "all" || topic.subjectId === select.value;
    const relevanceEntries = getTopicBancaEntries(topic.subjectId, topic.id);
    const matchesBanca =
      bancaSelect.value === "all" ||
      relevanceEntries.some(([banca]) => banca === bancaSelect.value);
    const searchableText = [
      topic.subject,
      topic.title,
      ...(bancaSelect.value === "all" ? [] : [bancaSelect.value]),
      ...relevanceEntries.map(
        ([banca, percentage]) => `${banca} ${formatPercentage(percentage)}`,
      ),
    ]
      .join(" ")
      .toLocaleLowerCase("pt-BR");

    return matchesSubject && matchesBanca && searchableText.includes(query);
  });

  const rows = filteredTopics.flatMap((topic) => {
    const entries = getTopicBancaEntries(topic.subjectId, topic.id);

    if (bancaSelect.value !== "all") {
      const selectedEntry = entries.find(
        ([banca]) => banca === bancaSelect.value,
      );

      if (!selectedEntry) {
        return [];
      }

      return [
        {
          topic,
          banca: bancaSelect.value,
          percentage: selectedEntry[1],
        },
      ];
    }

    return entries.length > 0
      ? entries.map(([banca, percentage]) => ({
          topic,
          banca,
          percentage,
        }))
      : [];
  });

  if (sortSelect.value !== "none") {
    const direction = sortSelect.value === "ascending" ? 1 : -1;
    rows.sort((left, right) => {
      const leftPercentage =
        typeof left.percentage === "number" ? left.percentage : 0;
      const rightPercentage =
        typeof right.percentage === "number" ? right.percentage : 0;

      return (
        direction * (leftPercentage - rightPercentage) ||
        left.topic.subject.localeCompare(right.topic.subject, "pt-BR") ||
        left.topic.title.localeCompare(right.topic.title, "pt-BR") ||
        left.banca.localeCompare(right.banca, "pt-BR")
      );
    });
  }

  tableBody.replaceChildren();
  rows.forEach(({ topic, banca, percentage }) => {
    const row = document.createElement("tr");
    const subjectCell = document.createElement("td");
    const titleCell = document.createElement("td");
    const bancaCell = document.createElement("td");
    const relevanceCell = document.createElement("td");

    subjectCell.textContent = topic.subject;
    titleCell.textContent = topic.title;
    bancaCell.textContent = banca;

    const badge = document.createElement("span");
    badge.className = "relevance-value";
    badge.textContent = formatPercentage(percentage);
    badge.dataset.percent = String(percentage);
    relevanceCell.appendChild(badge);

    row.append(subjectCell, titleCell, bancaCell, relevanceCell);
    tableBody.appendChild(row);
  });

  emptyState.hidden = rows.length > 0;
}

async function loadStudyData() {
  const response = await fetch("data/subjects.json");

  if (!response.ok) {
    throw new Error("Não foi possível carregar data/subjects.json.");
  }

  const data = await response.json();

  subjects = Array.isArray(data.subjects) ? data.subjects : [];
  await loadTopicRelevance();

  const [mindmapsBySubject, flashcardsBySubject] = await Promise.all([
    Promise.all(
      subjects.map((subject) =>
        loadSubjectCollection(subject, "mindmaps", "mindmaps"),
      ),
    ),
    Promise.all(
      subjects.map((subject) =>
        loadSubjectCollection(subject, "flashcards", "cards"),
      ),
    ),
  ]);

  mindmaps = mindmapsBySubject.flat();

  flashcards = flashcardsBySubject.flat();
}

async function loadSummaries() {
  const summariesBySubject = await Promise.all(
    subjects.map(async (subject) => {
      try {
        if (!subject.summaries) {
          return [];
        }

        const catalogUrl = new URL(subject.summaries, window.location.href);
        const catalogRoot = new URL("data/summaries/", window.location.href);

        if (
          catalogUrl.origin !== window.location.origin ||
          !catalogUrl.pathname.startsWith(catalogRoot.pathname)
        ) {
          throw new Error(
            "Os índices de resumo devem estar em data/summaries/.",
          );
        }

        const catalogResponse = await fetch(catalogUrl);

        if (!catalogResponse.ok) {
          throw new Error(`Não foi possível carregar ${subject.summaries}.`);
        }

        const catalog = await catalogResponse.json();
        const entries = Array.isArray(catalog.summaries)
          ? catalog.summaries
          : [];
        const summariesRoot = new URL("resumos/", window.location.href);

        return await Promise.all(
          entries
            .filter(
              (entry) =>
                typeof entry.title === "string" &&
                typeof entry.path === "string" &&
                entry.path.trim(),
            )
            .map(async (entry) => {
              try {
                const summaryUrl = new URL(entry.path, window.location.href);

                if (
                  summaryUrl.origin !== window.location.origin ||
                  !summaryUrl.pathname.startsWith(summariesRoot.pathname)
                ) {
                  throw new Error("Os resumos devem estar na pasta resumos/.");
                }

                const response = await fetch(summaryUrl);

                if (!response.ok) {
                  throw new Error(`Não foi possível carregar ${entry.path}.`);
                }

                return {
                  subjectId: subject.id,
                  id: entry.id,
                  concurso: entry.concurso,
                  subject: subject.name,
                  path: entry.path,
                  title: entry.title,
                  markdown: await response.text(),
                };
              } catch (error) {
                console.error(error);
                return null;
              }
            }),
        ).then((entries) => entries.filter(Boolean));
      } catch (error) {
        console.error(error);
        return [];
      }
    }),
  );

  summaryDocuments = summariesBySubject.flat();
}

function getCardProgressKey(card) {
  return JSON.stringify([card.subject, card.id]);
}

function getCardProgress(card, progress) {
  const progressKey = getCardProgressKey(card);

  if (progress[progressKey]) {
    return progress[progressKey];
  }

  const legacyKeys = [card.id, card.legacyId].filter((key) => key != null);

  for (const legacyKey of legacyKeys) {
    const matchingCards = flashcards.filter(
      (candidate) =>
        candidate.id === legacyKey || candidate.legacyId === legacyKey,
    );

    if (matchingCards.length === 1 && progress[legacyKey]) {
      return progress[legacyKey];
    }
  }
}

/* =========================================
   ESTADO
========================================= */

let currentCards = [];

let currentCardIndex = 0;

let isFlipped = false;

/* =========================================
   PROGRESSO DIÁRIO
========================================= */

const STORAGE_KEY = "meus_estudos_progress";

function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getProgress() {
  const saved = sessionStorage.getItem(STORAGE_KEY);

  if (!saved) {
    return {};
  }

  try {
    const stored = JSON.parse(saved);

    if (
      stored.date !== getLocalDateKey() ||
      typeof stored.progress !== "object" ||
      stored.progress === null
    ) {
      sessionStorage.removeItem(STORAGE_KEY);
      return {};
    }

    return stored.progress;
  } catch {
    sessionStorage.removeItem(STORAGE_KEY);
    return {};
  }
}

function saveProgress(progress) {
  sessionStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      date: getLocalDateKey(),
      progress,
    }),
  );
}

function scheduleDailyProgressReset() {
  const now = new Date();
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
  );

  window.setTimeout(
    () => {
      sessionStorage.removeItem(STORAGE_KEY);
      updateDashboard();
      scheduleDailyProgressReset();
    },
    nextMidnight.getTime() - now.getTime() + 50,
  );
}

/* =========================================
   NAVEGAÇÃO
========================================= */

function showPage(pageId) {
  document.querySelectorAll(".page").forEach((page) => {
    page.classList.remove("active");
  });

  const page = document.getElementById(pageId);

  if (page) {
    page.classList.add("active");
  }

  if (pageId === "dashboard") {
    updateDashboard();
  }

  if (pageId === "mindmaps") {
    renderMindmaps();
  }

  if (pageId === "flashcards") {
    startFlashcards();
  }

  if (pageId === "summaries") {
    renderSummary();
  }

  if (pageId === "relevance") {
    renderRelevanceDashboard();
  }

  if (pageId === "performance") {
    renderPerformanceDashboard();
  }

  if (pageId === "concursos") {
    renderConcursos();
  }

  window.scrollTo({
    top: 0,

    behavior: "smooth",
  });
}

/* =========================================
   DASHBOARD
========================================= */

function updateDashboard() {
  const progress = getProgress();

  const totalCards = flashcards.length;

  const knownCards = flashcards.filter(
    (card) => getCardProgress(card, progress)?.status === "known",
  ).length;

  const percentage =
    totalCards === 0 ? 0 : Math.round((knownCards / totalCards) * 100);

  document.getElementById("totalMindmaps").textContent = mindmaps.length;

  document.getElementById("totalFlashcards").textContent = totalCards;

  document.getElementById("cardsKnown").textContent = knownCards;

  document.getElementById("studyProgress").textContent = percentage + "%";

  renderSubjects();
}

/* =========================================
   MATÉRIAS
========================================= */

function getSubjects() {
  const subjectNames = new Set(subjects.map((subject) => subject.name));

  mindmaps.forEach((map) => {
    subjectNames.add(map.subject);
  });

  flashcards.forEach((card) => {
    subjectNames.add(card.subject);
  });

  return [...subjectNames];
}

function renderSubjects() {
  const container = document.getElementById("subjectsDashboard");

  container.innerHTML = "";

  const progress = getProgress();

  getSubjects().forEach((subject) => {
    const subjectCards = flashcards.filter((card) => card.subject === subject);

    const known = subjectCards.filter(
      (card) => getCardProgress(card, progress)?.status === "known",
    ).length;

    const percentage =
      subjectCards.length === 0
        ? 0
        : Math.round((known / subjectCards.length) * 100);

    const mapCount = mindmaps.filter((map) => map.subject === subject).length;

    const card = document.createElement("div");

    card.className = "subject-card";

    card.innerHTML = `

            <h3>${subject}</h3>

            <div class="subject-info">

                ${mapCount} mind map(s)
                •
                ${subjectCards.length} flashcard(s)

            </div>

            <div class="subject-progress">

                <div
                    style="width:${percentage}%">
                </div>

            </div>

            <div class="subject-info">

                ${percentage}% dominado

            </div>

        `;

    container.appendChild(card);
  });
}

/* =========================================
   MIND MAPS
========================================= */

function renderMindmaps() {
  const container = document.getElementById("mindmapsContainer");

  const search = document.getElementById("mindmapSearch").value.toLowerCase();

  const filtered = mindmaps.filter(
    (map) =>
      map.title.toLowerCase().includes(search) ||
      map.subject.toLowerCase().includes(search),
  );

  container.innerHTML = "";

  if (filtered.length === 0) {
    container.innerHTML = `

            <div class="empty-state">

                Nenhum mind map encontrado.

            </div>

        `;

    return;
  }

  const mapsBySubject = new Map();

  filtered.forEach((map) => {
    if (!mapsBySubject.has(map.subject)) {
      mapsBySubject.set(map.subject, []);
    }

    mapsBySubject.get(map.subject).push(map);
  });

  mapsBySubject.forEach((subjectMindmaps, subject) => {
    const group = document.createElement("section");

    group.className = "mindmap-group";

    const heading = document.createElement("h2");

    heading.textContent = subject;

    group.appendChild(heading);

    const grid = document.createElement("div");

    grid.className = "content-grid";

    subjectMindmaps.forEach((map) => {
      const card = document.createElement(map.available ? "a" : "div");

      card.className = "mindmap-card";

      if (map.available) {
        card.href = map.path;
      }

      card.innerHTML = `

            <div class="mindmap-icon">

                ${map.icon || "🧠"}

            </div>

            <h3>

                ${map.title}

            </h3>

            <p>

                ${map.description || ""}

            </p>

            <span class="tag">

                ${map.subject}

            </span>

        `;

      const relevance = document.createElement("p");
      relevance.className = "topic-relevance";
      relevance.textContent = formatTopicRelevance(map.subjectId, map.id);
      card.appendChild(relevance);

      grid.appendChild(card);
    });

    group.appendChild(grid);

    container.appendChild(group);
  });
}

function populateSummarySubjects() {
  const select = document.getElementById("summarySubject");
  const availableSubjects = new Map();

  select.replaceChildren();

  summaryDocuments.forEach((summary) => {
    if (!availableSubjects.has(summary.subjectId)) {
      availableSubjects.set(summary.subjectId, summary.subject);
    }
  });

  availableSubjects.forEach((subjectName, subjectId) => {
    const option = document.createElement("option");

    option.value = subjectId;
    option.textContent = subjectName;

    select.appendChild(option);
  });

  select.disabled = summaryDocuments.length === 0;

  renderSummary();
}

function renderSummary() {
  const select = document.getElementById("summarySubject");
  const summaryCards = document.getElementById("summaryCards");
  const viewer = document.getElementById("summaryContent");
  const selectedSubjectDocuments = summaryDocuments.filter(
    (item) => item.subjectId === select.value,
  );

  summaryCards.replaceChildren();
  viewer.replaceChildren();
  selectedSummaryPath = "";

  if (selectedSubjectDocuments.length === 0) {
    summaryCards.textContent = "Nenhum resumo Markdown está cadastrado.";
    return;
  }

  selectedSubjectDocuments.forEach((summary) => {
    const card = document.createElement("button");
    const heading = document.createElement("h3");
    const preview = document.createElement("p");

    card.type = "button";
    card.className = "summary-card";
    card.dataset.summaryPath = summary.path;
    card.setAttribute("aria-pressed", "false");

    heading.textContent = summary.title;
    preview.textContent = summary.markdown
      .replace(/```[\s\S]*?```/g, "Bloco de código")
      .replace(/[#>*_`|]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 150);

    const relevance = document.createElement("p");
    relevance.className = "topic-relevance";
    relevance.textContent = formatTopicRelevance(summary.subjectId, summary.id);

    card.append(heading, preview, relevance);
    card.addEventListener("click", () => showSummaryDocument(summary.path));
    summaryCards.appendChild(card);
  });

  viewer.textContent = "Selecione um resumo para abrir.";
}

function showSummaryDocument(path) {
  const viewer = document.getElementById("summaryContent");
  const summary = summaryDocuments.find((item) => item.path === path);

  if (!summary) {
    return;
  }

  selectedSummaryPath = path;

  document.querySelectorAll(".summary-card").forEach((card) => {
    card.setAttribute(
      "aria-pressed",
      String(card.dataset.summaryPath === path),
    );
  });

  if (!window.marked || !window.DOMPurify) {
    viewer.textContent = summary.markdown;
    return;
  }

  viewer.innerHTML = window.DOMPurify.sanitize(
    window.marked.parse(summary.markdown),
  );
}

function formatContestDate(dateValue) {
  if (Array.isArray(dateValue)) {
    const dates = dateValue
      .map((value) => formatContestDate(value))
      .filter((value) => value !== "Não informado");

    return dates.length > 0 ? dates.join(" · ") : "Não informado";
  }

  if (!dateValue || !/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
    return "Não informado";
  }

  const date = new Date(`${dateValue}T00:00:00`);

  if (Number.isNaN(date.getTime())) {
    return "Não informado";
  }

  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "long" }).format(date);
}

function createContestMeta(label, value) {
  const item = document.createElement("div");
  const term = document.createElement("dt");
  const description = document.createElement("dd");

  term.textContent = label;
  description.textContent = value || "Não informado";
  item.append(term, description);

  return item;
}

function createContestCard(contest) {
  const card = document.createElement("article");
  const header = document.createElement("div");
  const title = document.createElement("h3");
  const status = document.createElement("span");
  const details = document.createElement("dl");

  card.className = "contest-card";
  header.className = "contest-card-header";
  title.textContent = contest.nome || "Concurso sem nome";
  status.className = `contest-status contest-status-${contest.status === "inscrito" ? "inscrito" : "no-radar"}`;
  status.textContent = contest.status === "inscrito" ? "Inscrito" : "No radar";

  details.className = "contest-details";
  details.append(
    createContestMeta("Cargo", contest.cargo),
    createContestMeta("Banca", contest.banca),
    createContestMeta(
      "Local",
      [contest.cidade, contest.estado].filter(Boolean).join(" / "),
    ),
    createContestMeta(
      "Inscrições até",
      formatContestDate(contest.inscricoesAte),
    ),
    createContestMeta("Prova", formatContestDate(contest.provaEm)),
  );

  header.append(title, status);
  card.append(header, details);

  if (contest.observacoes) {
    const notes = document.createElement("p");
    notes.className = "contest-notes";
    notes.textContent = contest.observacoes;
    card.appendChild(notes);
  }

  if (typeof contest.link === "string") {
    try {
      const url = new URL(contest.link);

      if (url.protocol === "https:") {
        const link = document.createElement("a");
        link.className = "contest-link";
        link.href = url.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Abrir edital ou página oficial ↗";
        card.appendChild(link);
      }
    } catch {}
  }

  return card;
}

function getContestExamEvents(contests) {
  return contests
    .flatMap((contest) => {
      const examDates = Array.isArray(contest.provaEm)
        ? contest.provaEm
        : [contest.provaEm];

      return examDates
        .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date || ""))
        .map((date) => ({ contest, date }));
    })
    .sort((first, second) => first.date.localeCompare(second.date));
}

function createContestTimelineEvent(contest, date) {
  const event = document.createElement("article");
  const marker = document.createElement("span");
  const content = document.createElement("div");
  const dateLabel = document.createElement("time");
  const title = document.createElement("h3");
  const details = document.createElement("p");
  const location = [contest.cidade, contest.estado].filter(Boolean).join(" / ");

  event.className = "contest-timeline-event";
  marker.className = "contest-timeline-marker";
  content.className = "contest-timeline-content";
  dateLabel.dateTime = date;
  dateLabel.textContent = formatContestDate(date);
  title.textContent = contest.nome || "Concurso sem nome";
  details.textContent = [
    location || "Local não informado",
    contest.cargo,
    contest.status === "inscrito" ? "Inscrito" : "No radar",
  ]
    .filter(Boolean)
    .join(" · ");

  content.append(dateLabel, title, details);
  event.append(marker, content);

  return event;
}

function renderContestTimeline(contests) {
  const timeline = document.getElementById("contestTimeline");
  const unscheduled = document.getElementById("contestTimelineUnscheduled");
  const events = getContestExamEvents(contests);
  const contestsWithoutDates = contests.filter(
    (contest) => getContestExamEvents([contest]).length === 0,
  );

  timeline.replaceChildren();
  unscheduled.replaceChildren();

  if (events.length === 0) {
    const emptyState = document.createElement("p");
    emptyState.className = "contest-timeline-empty";
    emptyState.textContent = "Nenhuma prova com data definida.";
    timeline.appendChild(emptyState);
  } else {
    events.forEach(({ contest, date }) => {
      timeline.appendChild(createContestTimelineEvent(contest, date));
    });
  }

  if (contestsWithoutDates.length > 0) {
    const heading = document.createElement("h3");
    const list = document.createElement("div");

    heading.className = "contest-timeline-unscheduled-title";
    heading.textContent = "Data a definir";
    list.className = "contest-timeline-unscheduled-list";

    contestsWithoutDates.forEach((contest) => {
      const item = document.createElement("div");
      const title = document.createElement("strong");
      const location = document.createElement("span");

      item.className = "contest-unscheduled-item";
      title.textContent = contest.nome || "Concurso sem nome";
      location.textContent =
        [contest.cidade, contest.estado].filter(Boolean).join(" / ") ||
        "Local não informado";

      item.append(title, location);
      list.appendChild(item);
    });

    unscheduled.append(heading, list);
  }
}

function renderConcursos() {
  const search = document
    .getElementById("contestSearch")
    .value.trim()
    .toLocaleLowerCase("pt-BR");
  const selectedStatus = document.getElementById("contestStatus").value;
  const counts = document.getElementById("contestCounts");
  const enrolledCount = contestEntries.filter(
    (contest) => contest.status === "inscrito",
  ).length;
  const radarCount = contestEntries.filter(
    (contest) => contest.status === "no-radar",
  ).length;

  counts.textContent = `${enrolledCount} inscritos · ${radarCount} no radar`;

  const filteredContests = contestEntries.filter((contest) => {
    const matchesStatus =
      selectedStatus === "todos" || contest.status === selectedStatus;
    const searchableText = [
      contest.nome,
      contest.cargo,
      contest.banca,
      contest.local,
      contest.cidade,
      contest.estado,
      contest.observacoes,
    ]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase("pt-BR");

    return matchesStatus && searchableText.includes(search);
  });

  renderContestTimeline(filteredContests);

  const lanes = [
    {
      status: "inscrito",
      section: document.querySelector(".contest-lane-inscrito"),
      list: document.getElementById("enrolledContestList"),
      count: document.getElementById("enrolledContestCount"),
    },
    {
      status: "no-radar",
      section: document.querySelector(".contest-lane-radar"),
      list: document.getElementById("radarContestList"),
      count: document.getElementById("radarContestCount"),
    },
  ];

  lanes.forEach((lane) => {
    const laneContests = filteredContests.filter(
      (contest) => contest.status === lane.status,
    );

    lane.section.hidden =
      selectedStatus !== "todos" && selectedStatus !== lane.status;
    lane.count.textContent = laneContests.length;
    lane.list.replaceChildren();

    if (laneContests.length === 0) {
      const emptyState = document.createElement("p");
      emptyState.className = "contest-lane-empty";
      emptyState.textContent =
        contestEntries.length === 0
          ? "Nenhum concurso cadastrado."
          : "Nenhum concurso neste grupo.";
      lane.list.appendChild(emptyState);
      return;
    }

    laneContests.forEach((contest) => {
      lane.list.appendChild(createContestCard(contest));
    });
  });
}

/* =========================================
   FLASHCARDS
========================================= */

function populateSubjects() {
  const select = document.getElementById("flashcardSubject");

  const subjectsWithCards = [
    ...new Set(flashcards.map((card) => card.subject)),
  ];

  subjectsWithCards.forEach((subject) => {
    const option = document.createElement("option");

    option.value = subject;

    option.textContent = subject;

    select.appendChild(option);
  });
}

function startFlashcards() {
  const select = document.getElementById("flashcardSubject");

  const subject = select.value;

  if (subject === "all") {
    currentCards = [...flashcards];
  } else {
    currentCards = flashcards.filter((card) => card.subject === subject);
  }

  currentCardIndex = 0;

  isFlipped = false;

  showCurrentCard();
}

function showCurrentCard() {
  const flashcard = document.getElementById("flashcard");

  if (currentCards.length === 0) {
    return;
  }

  flashcard.classList.remove("flipped");

  isFlipped = false;

  const card = currentCards[currentCardIndex];

  ["cardContestFront", "cardContestBack"].forEach((id) => {
    const contestLabel = document.getElementById(id);
    contestLabel.textContent = card.concurso
      ? `Concurso: ${card.concurso}`
      : "";
    contestLabel.hidden = !card.concurso;
  });

  document.getElementById("cardFront").textContent = card.front;

  document.getElementById("cardBack").textContent = card.back;

  document.getElementById("cardCounter").textContent =
    `Card ${currentCardIndex + 1}
         de ${currentCards.length}`;

  const percentage = Math.round((currentCardIndex / currentCards.length) * 100);

  document.getElementById("sessionProgress").textContent = percentage + "%";

  document.getElementById("sessionProgressBar").style.width = percentage + "%";
}

function flipCard() {
  const flashcard = document.getElementById("flashcard");

  isFlipped = !isFlipped;

  flashcard.classList.toggle("flipped", isFlipped);
}

function nextCard(event) {
  if (event) {
    event.stopPropagation();
  }

  if (currentCardIndex < currentCards.length - 1) {
    currentCardIndex++;
  } else {
    currentCardIndex = 0;
  }

  showCurrentCard();
}

function previousCard() {
  if (currentCards.length === 0) {
    return;
  }

  currentCardIndex =
    currentCardIndex > 0 ? currentCardIndex - 1 : currentCards.length - 1;

  showCurrentCard();
}

function markCard(known, event) {
  if (event) {
    event.stopPropagation();
  }

  if (currentCards.length === 0) {
    return;
  }

  const card = currentCards[currentCardIndex];

  const progress = getProgress();

  progress[getCardProgressKey(card)] = {
    status: known ? "known" : "unknown",

    date: new Date().toISOString(),
  };

  saveProgress(progress);

  nextCard();

  updateDashboard();
}

/* =========================================
   BUSCA GLOBAL
========================================= */

function globalSearch() {
  const input = document.getElementById("globalSearch");

  const query = input.value.trim().toLowerCase();

  if (!query) {
    return;
  }

  showPage("search");

  const results = document.getElementById("searchResults");

  results.innerHTML = "";

  const maps = mindmaps.filter((map) =>
    `${map.title}
             ${map.subject}
             ${map.description}`

      .toLowerCase()
      .includes(query),
  );

  const cards = flashcards.filter((card) =>
    `${card.front}
             ${card.back}
             ${card.subject}`

      .toLowerCase()
      .includes(query),
  );

  document.getElementById("searchDescription").textContent =
    `${maps.length} mind map(s)
         e ${cards.length} flashcard(s)
         encontrados.`;

  maps.forEach((map) => {
    const item = document.createElement("div");

    item.className = "mindmap-card";

    item.innerHTML = `

            <div class="mindmap-icon">

                ${map.icon || "🧠"}

            </div>

            <h3>

                ${map.title}

            </h3>

            <p>

                ${map.description || ""}

            </p>

            <span class="tag">

                ${map.subject}

            </span>

        `;

    results.appendChild(item);
  });

  cards.forEach((card) => {
    const item = document.createElement("div");

    item.className = "mindmap-card";

    item.innerHTML = `

            <div class="mindmap-icon">

                🃏

            </div>

            <h3>

                ${card.front}

            </h3>

            <p>

                ${card.back}

            </p>

            <span class="tag">

                ${card.subject}

            </span>

        `;

    results.appendChild(item);
  });
}

/* =========================================
   DARK MODE
========================================= */

function toggleDarkMode() {
  document.body.classList.toggle("dark");

  const dark = document.body.classList.contains("dark");

  localStorage.setItem("darkMode", dark);
}

function loadDarkMode() {
  const dark = localStorage.getItem("darkMode");

  if (dark === "true") {
    document.body.classList.add("dark");
  }
}

/* =========================================
   TECLADO
========================================= */

document.addEventListener("keydown", function (event) {
  if (!document.getElementById("flashcards").classList.contains("active")) {
    return;
  }

  if (event.code === "Space") {
    event.preventDefault();

    flipCard();
  }

  if (event.key === "ArrowLeft") {
    event.preventDefault();
    previousCard();
  }

  if (event.key === "ArrowRight") {
    event.preventDefault();
    markCard(true);
  }

  if (event.key.toLowerCase() === "n") {
    event.preventDefault();
    markCard(false);
  }
});

/* =========================================
   INICIALIZAÇÃO
========================================= */

document.addEventListener("DOMContentLoaded", async function () {
  scheduleDailyProgressReset();

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      updateDashboard();
    }
  });

  try {
    await loadStudyData();
    await loadSummaries();
  } catch (error) {
    console.error(error);
  }

  try {
    await loadPerformanceData();
  } catch (error) {
    console.error(error);
    const status = document.getElementById("performanceStatus");
    status.textContent = "Não foi possível carregar os dados de desempenho.";
    status.classList.add("is-error");
  }

  try {
    await loadConcursos();
  } catch (error) {
    console.error(error);
  }

  populateSubjects();
  populateSummarySubjects();
  document.getElementById("performanceDate").value = getLocalDateKey();

  updateDashboard();
  renderPerformanceDashboard();

  renderMindmaps();
  renderRelevanceDashboard();

  loadDarkMode();

  startFlashcards();
});
