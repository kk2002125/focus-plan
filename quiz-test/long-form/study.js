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
  review: '显示本章标记为待复习的题。',
  practice: '本章逐题演算，可随机出题。笔记自动保存，自评后可继续下一题。'
};
const storageKey = 'electronics-long-form-v1';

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
let chapter = chapters.find(item => item.id === state.chapter) ?? chapters[0];
let mode = Object.hasOwn(descriptions, state.mode) ? state.mode : 'browse';
let queue = [];
let current = null;

function updateSummary() {
  const questions = chapters.flatMap(item => item.questions);
  const count = (items, rating) => items.filter(item => state.records[item.id]?.rating === rating).length;
  byId('summary').textContent = [
    `${questions.length} 道 · ${chapters.length} 章`,
    `已掌握 ${count(questions, 'done')}`,
    `待复习 ${count(questions, 'review')}`
  ].join('　');
  byId('chapter-progress').textContent = `本章已掌握 ${count(chapter.questions, 'done')} / ${chapter.questions.length} 道`;
}

function chapterQueue() {
  return mode === 'review'
    ? chapter.questions.filter(item => state.records[item.id]?.rating === 'review')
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
    byId('empty').textContent = '本章没有待复习的大题。你可以在刷题或练习时标记待复习。';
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
  for (const button of ratings) {
    const rating = button.dataset.rating;
    button.setAttribute('aria-pressed', !!rating && record?.rating === rating);
    button.hidden = !rating && !record?.rating;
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
    record.rating = button.dataset.rating;
    feedback.textContent = record.rating ? `已标记第 ${current.number} 题${button.textContent}` : '已清除标记';
    if (mode === 'review') queue = chapterQueue();
    showQuestion(queue.some(item => item.id === id) ? id : queue[Math.min(index, queue.length - 1)]?.id);
  });
}
queue = chapterQueue();
showQuestion(state.question);
