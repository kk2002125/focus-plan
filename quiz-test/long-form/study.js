'use strict';

const chapters = window.longFormBank;
const byId = id => document.getElementById(id);
const chapterSelect = byId('chapter');
const questionSelect = byId('question');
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

  chapterSelect.value = chapter.id;
  for (const button of modes) button.setAttribute('aria-pressed', button.dataset.mode === mode);
  byId('mode-description').textContent = descriptions[mode];
  questionSelect.replaceChildren(...queue.map(q => new Option(`第 ${q.number} 题`, q.id)));
  questionSelect.disabled = !current;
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
  questionSelect.value = current.id;
  byId('question-title').textContent = `第 ${current.number} 题`;
  byId('position').textContent = `${index + 1} / ${queue.length}`;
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
  queue = chapterQueue();
  feedback.textContent = '';
  showQuestion(id);
}

for (const item of chapters) chapterSelect.add(new Option(item.name, item.id));
chapterSelect.addEventListener('change', () => {
  chapter = chapters.find(item => item.id === chapterSelect.value);
  queue = chapterQueue();
  feedback.textContent = '';
  showQuestion();
});
questionSelect.addEventListener('change', () => {
  feedback.textContent = '';
  showQuestion(questionSelect.value);
});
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
queue = chapterQueue();
showQuestion(state.question);
