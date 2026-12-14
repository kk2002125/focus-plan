'use strict';

const chapters = window.longFormBank;
const byId = id => document.getElementById(id);
const questionGrid = byId('question-grid');
const feedback = byId('feedback');
const modes = document.querySelectorAll('[data-mode]');
const ratings = document.querySelectorAll('[data-rating]');
const descriptions = {
  browse: '按原题号顺序浏览，可直接跳题或标记待复习。',
  review: '按第 1、3、7、15、30、60 天复习。答对进入下一节点，答错从第 1 天重来。',
  practice: '本章逐题演算，可随机出题。笔记自动保存，自评后可继续下一题。'
};
const storageKey = 'electronics-long-form-v1';
const reviewDays = [1, 3, 7, 15, 30, 60];
const dayMs = 86_400_000;
const shanghaiOffset = 8 * 3_600_000;
const dateLabel = new Intl.DateTimeFormat('zh-CN', {timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric'});

function studyDay(time = Date.now()) {
  return Math.floor((time + shanghaiOffset) / dayMs);
}

function isDue(record) {
  return !!record && (record.manual || (record.stage < reviewDays.length && record.due <= studyDay()));
}

function reviewDate(day) {
  return dateLabel.format(day * dayMs - shanghaiOffset);
}

function updateReview(record, rating) {
  const today = studyDay();
  if (rating === 'manual') {
    record.manual = true;
    return '已加入本章待复习';
  }
  record.manual = false;
  record.lastResult = rating;
  if (rating === 'wrong' || !Number.isInteger(record.stage)) {
    record.start = today;
    record.stage = 0;
  } else if (record.stage < reviewDays.length) {
    record.stage++;
  }
  if (record.stage === reviewDays.length) {
    delete record.due;
    return '已完成 60 天复习';
  }
  record.due = Math.max(today + 1, record.start + reviewDays[record.stage]);
  const next = `下次复习 ${reviewDate(record.due)}（第 ${reviewDays[record.stage]} 天）`;
  return rating === 'wrong' ? `已重回第 1 天 · ${next}` : next;
}

function loadState() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey));
    if (data && data.records && data.chapter) return data;
  } catch {
    byId('storage-warning').hidden = false;
  }
  return {chapter: chapters[0].id, mode: 'browse', question: null, records: {}};
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    byId('storage-warning').hidden = false;
  }
}

const state = loadState();
for (const record of Object.values(state.records)) {
  if (record.rating === 'review') record.manual = true;
  if (record.rating === 'done') updateReview(record, 'correct');
  delete record.rating;
}
let chapter = chapters.find(item => item.id === state.chapter) ?? chapters[0];
let mode = Object.hasOwn(descriptions, state.mode) ? state.mode : 'browse';
let queue = [];
let current = null;

function updateSummary() {
  const questions = chapters.flatMap(item => item.questions);
  const mastered = items => items.filter(item => state.records[item.id]?.stage === reviewDays.length).length;
  const due = items => items.filter(item => isDue(state.records[item.id])).length;
  byId('summary').textContent = [
    `${questions.length} 道 · ${chapters.length} 章`,
    `待复习 ${due(questions)}`,
    `已完成复习 ${mastered(questions)}`
  ].join('　');
  byId('chapter-progress').textContent = `本章待复习 ${due(chapter.questions)} 道`;
}

function chapterQueue() {
  return mode === 'review'
    ? chapter.questions.filter(item => isDue(state.records[item.id]))
    : [...chapter.questions];
}

function showQuestion(id, focus = false) {
  current = queue.find(item => item.id === id) ?? queue[0] ?? null;
  state.chapter = chapter.id;
  state.mode = mode;
  state.question = current?.id ?? null;
  save();
  updateSummary();
  updateNavLinks();


  for (const button of modes) button.setAttribute('aria-pressed', button.dataset.mode === mode);
  byId('mode-description').textContent = descriptions[mode];
  for (const [id, active] of [['resume-practice', mode !== 'review'], ['open-review', mode === 'review']]) {
    if (active) byId(id).setAttribute('aria-current', 'page');
    else byId(id).removeAttribute('aria-current');
  }
  renderQuestionGrid();
  byId('shuffle').hidden = mode !== 'practice' || queue.length < 2;
  byId('problem').hidden = !current;
  byId('empty').hidden = !!current;
  const index = queue.indexOf(current);
  byId('previous').disabled = index <= 0;
  byId('next').disabled = !current || index === queue.length - 1;

  if (!current) {
    byId('empty').textContent = '本章目前没有到期或手动标记的大题。';
    return;
  }
  byId('question-title').textContent = `第 ${current.number} 题`;
  byId('position').textContent = `${index + 1} / ${queue.length}`;
  byId('position-progress').max = queue.length;
  byId('position-progress').value = index + 1;
  const body = byId('parts');
  body.replaceChildren();
  for (const part of current.parts) {
    if (part.image) {
      const link = document.createElement('a');
      link.href = `./figures/${part.image}`;
      link.target = '_blank';
      link.rel = 'noopener';
      const img = document.createElement('img');
      img.src = link.href;
      img.alt = `第 ${current.number} 题原书图，点击查看原尺寸`;
      link.append(img);
      body.append(link);
    } else {
      const p = document.createElement('p');
      // Imported text is escaped before formatting markup is added.
      p.innerHTML = part.text;
      body.append(p);
    }
  }
  const note = byId('source-note');
  note.hidden = !current.sourceNote;
  note.textContent = current.sourceNote ?? '';
  const record = state.records[current.id];
  byId('draft-area').hidden = mode === 'browse';
  byId('draft').value = record?.draft ?? '';
  const reviewStatus = byId('review-status');
  reviewStatus.hidden = !record?.manual && !Number.isInteger(record?.stage);
  if (record?.manual) reviewStatus.textContent = '已手动加入待复习';
  else if (record?.stage === reviewDays.length) reviewStatus.textContent = '已完成 60 天复习';
  else if (Number.isInteger(record?.due)) {
    const date = isDue(record) ? '已到期' : reviewDate(record.due);
    reviewStatus.textContent = `复习节点 第 ${reviewDays[record.stage]} 天 · ${date}`;
  }
  for (const button of ratings) {
    const rating = button.dataset.rating;
    button.hidden = rating === 'manual'
      ? mode === 'review'
      : rating ? mode === 'browse' : !record?.manual;
    if (rating === 'manual') button.setAttribute('aria-pressed', !!record?.manual);
  }
  if (focus) byId('question-title').focus();
}

function changeMode(nextMode) {
  const id = current?.id;
  mode = nextMode;
  history.replaceState(null, '', `#${chapter.id}/${mode}`);
  queue = chapterQueue();
  feedback.textContent = '';
  showQuestion(id);
}

function renderQuestionGrid() {
  const scroll = questionGrid.scrollTop;
  const buttons = queue.map(question => {
    const record = state.records[question.id];
    const button = document.createElement('button');
    const number = document.createElement('b');
    const label = document.createElement('small');
    number.textContent = question.number;
    if (isDue(record)) {
      label.textContent = '待复习';
      button.className = 'due';
    } else if (record?.stage === reviewDays.length) {
      label.textContent = '已完成';
      button.className = 'complete';
    } else if (record?.lastResult === 'wrong') {
      label.textContent = '答错';
      button.className = 'wrong';
    } else if (Number.isInteger(record?.stage)) {
      label.textContent = '复习中';
      button.className = 'learning';
    } else {
      label.textContent = '未练习';
    }
    button.append(number, label);
    button.setAttribute('aria-label', `第 ${question.number} 题，${label.textContent}`);
    if (question === current) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', () => {
      feedback.textContent = '';
      showQuestion(question.id, true);
    });
    return button;
  });
  questionGrid.replaceChildren(...buttons);
  questionGrid.scrollTop = scroll;
}

function renderCatalog() {
  updateSummary();
  const groups = [['analog-', '模拟电子技术'], ['digital-', '数字电子技术']];
  byId('chapters').replaceChildren(...groups.map(([prefix, title]) => {
    const section = document.createElement('section');
    section.className = 'chapter-group';
    const heading = document.createElement('h2');
    heading.textContent = title;
    section.append(heading);
    for (const item of chapters.filter(entry => entry.id.startsWith(prefix))) {
      const [chapterName, topic] = item.name.split('　');
      const article = document.createElement('article');
      article.className = 'chapter-card';
      const number = document.createElement('span');
      number.className = 'chapter-number';
      number.textContent = item.id.split('-')[1].padStart(2, '0');
      number.setAttribute('aria-hidden', 'true');
      const content = document.createElement('div');
      const name = document.createElement('h3');
      name.textContent = topic || chapterName;
      const detail = document.createElement('p');
      const due = item.questions.filter(q => isDue(state.records[q.id])).length;
      const practiced = item.questions.filter(q => Number.isInteger(state.records[q.id]?.stage)).length;
      detail.textContent = `${item.questions.length} 题 · 已练 ${practiced}${due ? ` · 待复习 ${due}` : ''}`;
      const progress = document.createElement('progress');
      progress.setAttribute('aria-label', `${name.textContent}练习进度`);
      progress.max = item.questions.length;
      progress.value = practiced;
      content.append(name, detail, progress);
      const action = document.createElement('a');
      action.className = 'chapter-action';
      action.textContent = '本章练习';
      action.setAttribute('aria-label', `${chapterName} ${name.textContent} 本章练习`);
      action.href = `#${item.id}/practice`;
      article.append(number, content, action);
      section.append(article);
    }
    return section;
  }));
}

function renderRoute(focus = false) {
  const [id, requestedMode] = location.hash.slice(1).split('/');
  const target = chapters.find(item => item.id === id);
  byId('catalog').hidden = !!target;
  byId('study').hidden = !target;
  if (target) byId('open-catalog').removeAttribute('aria-current');
  else byId('open-catalog').setAttribute('aria-current', 'page');
  if (!target) {
    updateNavLinks();
    byId('resume-practice').removeAttribute('aria-current');
    byId('open-review').removeAttribute('aria-current');
    renderCatalog();
    if (focus) byId('catalog-title').focus();
    return;
  }
  const resume = state.chapter === target.id ? state.question : null;
  chapter = target;
  mode = Object.hasOwn(descriptions, requestedMode) ? requestedMode : 'practice';
  byId('chapter-title').textContent = chapter.name;
  questionGrid.scrollTop = 0;
  queue = chapterQueue();
  feedback.textContent = '';
  showQuestion(resume);
  if (focus) byId('chapter-title').focus();
}

function updateNavLinks() {
  byId('resume-practice').href = `#${chapter.id}/practice`;
  const dueChapter = chapter.questions.some(q => isDue(state.records[q.id])) ? chapter :
    chapters.find(item => item.questions.some(q => isDue(state.records[q.id]))) ?? chapter;
  byId('open-review').href = `#${dueChapter.id}/review`;
}

window.addEventListener('hashchange', () => renderRoute(true));
for (const button of modes) button.addEventListener('click', () => changeMode(button.dataset.mode));
for (const [id, delta] of [['previous', -1], ['next', 1]]) {
  byId(id).addEventListener('click', () => {
    feedback.textContent = '';
    showQuestion(queue[queue.indexOf(current) + delta].id, true);
  });
}
byId('shuffle').addEventListener('click', () => {
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }
  feedback.textContent = '已打乱本章出题顺序';
  showQuestion(queue[0].id, true);
});
byId('draft').addEventListener('input', event => {
  const record = state.records[current.id] ??= {};
  record.draft = event.target.value;
  save();
});
for (const button of ratings) {
  button.addEventListener('click', () => {
    const index = queue.indexOf(current);
    const id = current.id;
    const record = state.records[id] ??= {};
    const rating = button.dataset.rating;
    if (rating) feedback.textContent = updateReview(record, rating);
    else {
      record.manual = false;
      feedback.textContent = '已清除手动标记';
    }
    if (mode === 'review') queue = chapterQueue();
    showQuestion(queue.some(item => item.id === id) ? id : queue[Math.min(index, queue.length - 1)]?.id);
  });
}
renderRoute();
