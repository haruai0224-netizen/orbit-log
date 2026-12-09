import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Exercise the shipped script without adding any test API to the browser app.
const source = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
function launch({ saved = '[]', tab = 'todo', failStorage = false, width = 390 } = {}) {
  const nodes = new Map();
  const store = new Map([['orbitlog.items.v1', saved], ['orbitlog.tab', tab]]);
  let editor = null, editorVersion = 0;
  function node(key) {
    if (!nodes.has(key)) {
      const classes = new Set();
      nodes.set(key, {
        value: '', textContent: '', innerHTML: '', hidden: false,
        scrollHeight: 50, scrollTop: 0, clientHeight: 300, dataset: {},
        style: { setProperty() {} }, listeners: {},
        classList: { add: x => classes.add(x), remove: x => classes.delete(x), contains: x => classes.has(x), toggle: (x, on) => on ? classes.add(x) : classes.delete(x) },
        setAttribute(key, value) { this[key] = value; },
        addEventListener(key, callback) { this.listeners[key] = callback; },
        focus() { context.document.activeElement = this; }, matches() { return false; }, close() { this.closed = true; }, showModal() { this.closed = false; },
        setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }, getBoundingClientRect() { return { left: 10, top: 100, bottom: 144 }; }
      });
      if (key === '#feed') {
        let html = '';
        Object.defineProperty(nodes.get(key), 'innerHTML', { get: () => html, set(value) {
          html = value;
          const match = value.match(/<textarea class="edit" data-edit="([^"]+)">([\s\S]*?)<\/textarea>/);
          editor = match ? node('edit-' + ++editorVersion) : null;
          if (editor) { editor.dataset.edit = match[1]; editor.value = match[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'); }
        } });
      }
    }
    return nodes.get(key);
  }
  const kindButtons = ['memo', 'todo'].map(kind => { const n = node(kind); n.dataset.kind = kind; return n; });
  node('#rpPer').value = 'all';
  const context = {
    document: {
      querySelector: key => key.startsWith('[data-edit') ? editor && (key === '[data-edit]' || key.includes('"' + editor.dataset.edit + '"')) ? editor : null : key.startsWith('.msg-menu') ? null : node(key),
      querySelectorAll: key => key === '[data-kind]' ? kindButtons : [],
      body: node('body'), documentElement: node('html'), activeElement: null,
      addEventListener() {}, getElementById() { return null; }
    },
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => { if (typeof failStorage === 'function' ? failStorage(key) : failStorage) throw new Error('Quota exceeded'); store.set(key, value); }, removeItem: key => store.delete(key) },
    navigator: {}, location: { protocol: 'http:', hostname: 'localhost' },
    innerWidth: width, innerHeight: 844, matchMedia: () => ({ matches: width < 900 }),
    setTimeout() { return 1; }, clearTimeout() {}, setInterval() {}, addEventListener() {},
    CSS: { escape: text => text }, console, Blob, URL, TextDecoder
  };
  context.document.body.dataset.view = 'stream';
  context.window = context;
  vm.createContext(context);
  vm.runInContext(source.replace(/}\s*$/, `globalThis.app = {parse,parseLine,classify,hash,plain,send,setView,setDue,saveLocal,bulkAdd,render,patch,saveEdit,renderReport,rpRange,st,get items(){return items}};\n}`), context);
  return { app: context.app, nodes, store, node, context };
}

const base = new Date(2025, 3, 10, 10).getTime();
const a = launch();
assert.equal(a.app.parse('!! - 資料を送る @明日 #仕事', base).due, '2025-04-11');
assert.equal(a.app.parse('!! - 資料を送る @明日 #仕事', base).t, '資料を送る #仕事');
assert.equal(a.app.parse('!! - 資料を送る @明日 #仕事', base).kind, 'todo');
assert.equal(a.app.parse('!! - 資料を送る @明日 #仕事', base).u, true);
assert.equal(a.app.parse('!! - 資料を送る @明日 #仕事', base).i, true);
assert.equal(a.app.classify('- 資料を送る @明日', base).due, '2025-04-11', 'Historical LINE syntax uses the message date');
const transcript = '[LINE] テストとのトーク履歴\n2025/04/10(木)\n09:00\t花子\t明日までに資料を送る\n09:05\t太郎\t"1行目\n2行目"\n09:10\t花子\t[写真]';
const line = a.app.parseLine(transcript);
assert.equal(line.msgs.length, 2);
assert.equal(line.msgs[0].who, '花子');
assert.equal(line.msgs[1].text, '1行目\n2行目');
assert.equal(new Date(line.msgs[0].at).getDate(), 10);
assert.equal(a.app.classify(line.msgs[0].text, line.msgs[0].at).due, '2025-04-11');

const legacy = { id: 'legacy-1', text: '旧データ #記録', kind: 'todo', u: true, i: false, due: '2025-04-11', done: false, doneAt: 0, createdAt: base, updatedAt: base, src: 'line' };
const b = launch({ saved: JSON.stringify([legacy]), tab: 'bad-tab' });
assert.equal(b.app.st.tab, 'todo');
assert.equal(JSON.stringify(b.app.plain(b.app.items[0])), JSON.stringify(legacy), 'Existing records remain compatible');
b.app.bulkAdd([{ ...legacy, text: '古い復元', updatedAt: base - 1 }, { ...legacy, id: 'new-2' }]);
b.app.bulkAdd([{ ...legacy, id: 'new-2' }]);
assert.equal(b.app.items.length, 2, 'Duplicate imports/restores do not duplicate records');
assert.equal(b.app.items[0].text, legacy.text, 'An older backup does not replace a newer record');
b.app.setView('todo');
b.node('#in').value = '次にやること';
b.app.send();
assert.equal(b.app.items.at(-1).kind, 'todo');
assert.equal(b.context.document.body.dataset.view, 'board', 'Adding on a board preserves the current view');
assert.equal(b.node('#in').value, '');
b.app.setView('memo');
assert.equal(b.app.st.kind, 'memo');
b.app.renderReport();
assert.match(b.node('#paper').innerHTML, /旧データ/);
assert.match(b.node('#paper').innerHTML, /現在の未完了/);

const mobile = launch();
let prevented = false;
mobile.node('#in').value = '1行目';
mobile.node('#in').listeners.keydown({ key: 'Enter', preventDefault() { prevented = true; } });
assert.equal(prevented, false, 'Phone Enter permits a newline');
assert.equal(mobile.app.items.length, 0);
const desktop = launch({ width: 1200 });
desktop.node('#in').value = 'デスクトップ入力';
desktop.node('#in').listeners.keydown({ key: 'Enter', preventDefault() { prevented = true; } });
assert.equal(prevented, true);
assert.equal(desktop.app.items.length, 1);
const quota = launch({ failStorage: true });
quota.node('#in').value = '消してはいけない入力';
quota.app.send();
assert.equal(quota.node('#in').value, '消してはいけない入力');
assert.equal(quota.app.items.length, 0);
assert.match(quota.node('#sync').textContent, /保存できません/);
const malformed = launch({ saved: '{broken' });
malformed.node('#in').value = '新しい入力';
malformed.app.send();
assert.equal(malformed.store.get('orbitlog.items.v1'), '{broken', 'Unreadable saved data is not overwritten');

const editing = launch({ saved: JSON.stringify([legacy, { ...legacy, id: 'other', text: '別のToDo' }]) });
editing.app.st.editing = legacy.id;
editing.app.st.editingText = legacy.text;
editing.app.st.editNeedsFocus = true;
editing.app.render();
let edit = editing.context.document.querySelector('[data-edit]');
assert.equal(editing.context.document.activeElement, edit, 'Entering edit focuses the editor');
edit.value = '書きかけの内容 <保持>';
edit.setSelectionRange(3, 6);
editing.app.render();
edit = editing.context.document.querySelector('[data-edit]');
assert.equal(edit.value, '書きかけの内容 <保持>');
assert.equal(edit.selectionStart, 3, 'A focused editor retains its selection during render');
const search = editing.node('#q');
search.focus();
search.value = '旧データ';
search.listeners.input({ target: search });
assert.equal(editing.context.document.activeElement, search, 'Searching does not steal focus into the editor');
assert.equal(editing.context.document.querySelector('[data-edit]').value, '書きかけの内容 <保持>');
editing.app.patch('other', { done: true });
assert.equal(editing.context.document.querySelector('[data-edit]').value, '書きかけの内容 <保持>', 'Updating another record preserves unsaved text');
search.value = '見つからない検索';
search.listeners.input({ target: search });
assert.equal(editing.context.document.querySelector('[data-edit]'), null);
assert.equal(editing.app.st.editingText, '書きかけの内容 <保持>', 'Filtering out an editor preserves its buffer');
search.value = '';
search.listeners.input({ target: search });
assert.equal(editing.context.document.querySelector('[data-edit]').value, '書きかけの内容 <保持>');
assert.equal(editing.context.document.activeElement, search);
search.value = '再び非表示';
search.listeners.input({ target: search });
editing.app.saveEdit(legacy.id);
assert.equal(editing.app.items[0].text, '書きかけの内容 <保持>', 'A filtered-out editor can still save its buffer');

async function restore(run, json) {
  run.node('#imp').closed = false;
  await run.node('#bkIn').listeners.change({ target: { value: 'backup.json', files: [{ text: async () => JSON.stringify(json) }] } });
}
const recovered = launch({ saved: '{broken' });
await restore(recovered, { app: 'orbit-log', v: 1, items: [legacy] });
const recoveryKeys = [...recovered.store.keys()].filter(key => key.startsWith('orbitlog.items.v1.recovery.'));
assert.equal(recoveryKeys.length, 1);
assert.equal(recovered.store.get(recoveryKeys[0]), '{broken', 'Recovery preserves the exact corrupt raw data separately');
assert.equal(JSON.parse(recovered.store.get('orbitlog.items.v1'))[0].id, legacy.id);
assert.equal(recovered.node('#imp').closed, true);
recovered.node('#in').value = '復元後の記録';
recovered.app.send();
assert.equal(recovered.app.items.length, 2, 'A valid restore recovers normal saving');

for (const invalid of [{}, { items: {} }, { items: [null] }]) {
  const run = launch({ saved: JSON.stringify([legacy]) });
  await restore(run, invalid);
  assert.equal(run.node('#imp').closed, false);
  assert.equal(run.store.get('orbitlog.items.v1'), JSON.stringify([legacy]));
  assert.match(run.node('#tmsg').textContent, /復元できません/);
}
for (const reject of [() => true, key => key.includes('.recovery.'), key => key === 'orbitlog.items.v1']) {
  const run = launch({ saved: '{broken', failStorage: reject });
  await restore(run, [legacy]);
  assert.equal(run.store.get('orbitlog.items.v1'), '{broken', 'A failed recovery or restore never overwrites the corrupt original');
  assert.equal(run.node('#imp').closed, false, 'A failed restore keeps the dialog open');
  assert.equal(run.app.items.length, 0, 'A failed restore does not apply unpersisted records');
  assert.match(run.node('#tmsg').textContent, /復元できません/);
}
const failedMerge = launch({ saved: JSON.stringify([legacy]), failStorage: true });
await restore(failedMerge, [{ ...legacy, id: 'unpersisted' }]);
assert.equal(failedMerge.app.items.length, 1);
assert.equal(failedMerge.node('#imp').closed, false);

const kinds = launch();
kinds.app.setDue('2026-12-20');
assert.equal(kinds.app.st.kind, 'todo', 'Choosing a due date displays ToDo mode');
kinds.node('memo').onclick();
assert.equal(kinds.app.st.due, '', 'Explicitly choosing memo clears the due date');
kinds.app.setDue('2026-12-20');
kinds.app.setView('memo');
assert.equal(kinds.app.st.due, '', 'The memo tab clears a previously selected ToDo date');
kinds.node('#in').value = 'メモとして追加';
kinds.app.send();
assert.equal(kinds.app.items.at(-1).kind, 'memo');
console.log('PASS: parser/LINE, legacy data/backup merge, phone/desktop input, report, editor buffers/focus, recovery copies/restore failures, memo/due consistency.');
