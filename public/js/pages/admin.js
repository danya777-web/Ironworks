// Admin: platform stats, wger import with log, user management (block/unblock).
import { $, api, busy, confirmDialog, config, errorState, fmtDate, fmtN, h, icon, relTime, toast } from '../lib.js';

const statsEl = $('[data-admin-stats]');
const logEl = $('[data-sync-log]');
const usersEl = $('[data-users]');
const search = $('[data-user-search]');
let page = 1;

const stat = (iconName, label, value, sub) => h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, icon(iconName), label), h('div', { class: 'stat-value' }, fmtN(value)), sub ? h('div', { class: 'muted small' }, sub) : null);

async function loadStats() {
  try {
    const s = await api('/admin/stats');
    statsEl.replaceChildren(stat('users', 'Users', s.users, `${s.new_users} new this week`), stat('history', 'Finished workouts', s.workouts), stat('list-checks', 'Logged sets', s.sets), stat('book-open', 'Library exercises', s.exercises, `${s.public_routines} shared routines`));
  } catch (err) {
    statsEl.replaceChildren(errorState(err.message, loadStats));
  }
}

async function loadLog() {
  try {
    const { log } = await api('/admin/sync-log');
    if (!log.length) return logEl.replaceChildren(h('p', { class: 'muted small' }, 'No imports have run yet.'));
    const badge = (s) => h('span', { class: `badge ${s === 'success' ? 'badge-success' : s === 'failed' ? 'badge-danger' : 'badge-blue'}` }, s);
    logEl.replaceChildren(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Started', 'Status', 'Exercises', 'Trigger', 'Message'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, log.map((r) => h('tr', {}, h('td', { title: new Date(r.startedAt).toLocaleString('en-GB') }, relTime(r.startedAt)), h('td', {}, badge(r.status)), h('td', { class: 'num' }, r.exercises ?? '–'), h('td', {}, r.triggeredBy ? 'Admin' : 'Deploy'), h('td', { class: 'small' }, r.message || '')))))));
  } catch (err) {
    logEl.replaceChildren(errorState(err.message, loadLog));
  }
}

async function loadUsers() {
  const q = new FormData(search).get('q') || '';
  try {
    const d = await api(`/admin/users?${new URLSearchParams({ q, page })}`);
    if (!d.users.length) return usersEl.replaceChildren(h('p', { class: 'muted' }, 'No users match.'));
    usersEl.replaceChildren(
      h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, ['User', 'Role', 'Workouts', 'Joined', 'Last login', 'Status', ''].map((t) => h('th', { scope: 'col' }, t || h('span', { class: 'visually-hidden' }, 'Actions'))))),
        h('tbody', {}, d.users.map((u) => h('tr', {},
          h('td', {}, h('strong', {}, u.displayName), h('div', { class: 'muted small' }, u.email)),
          h('td', {}, u.role === 'admin' ? h('span', { class: 'badge badge-blue' }, 'admin') : 'user'),
          h('td', { class: 'num' }, u.workouts),
          h('td', {}, fmtDate(u.createdAt)),
          h('td', {}, u.lastLoginAt ? relTime(u.lastLoginAt) : '–'),
          h('td', {}, u.isBlocked ? h('span', { class: 'badge badge-danger' }, 'Blocked') : h('span', { class: 'badge badge-success' }, 'Active')),
          h('td', {}, u.role === 'admin' || u.id === config.userId ? null : h('button', { class: `btn btn-sm ${u.isBlocked ? 'btn-secondary' : 'btn-danger'}`, type: 'button', onclick: (e) => toggle(e.currentTarget, u) }, u.isBlocked ? 'Unblock' : 'Block'))))))),
      d.pages > 1 ? h('nav', { class: 'pagination', 'aria-label': 'User pages' },
        h('button', { class: 'btn btn-secondary btn-sm', type: 'button', disabled: page <= 1, onclick: () => { page -= 1; loadUsers(); } }, icon('chevron-left'), 'Previous'),
        h('span', { class: 'muted small' }, `Page ${d.page} of ${d.pages}`),
        h('button', { class: 'btn btn-secondary btn-sm', type: 'button', disabled: page >= d.pages, onclick: () => { page += 1; loadUsers(); } }, 'Next', icon('chevron-right'))) : null);
  } catch (err) {
    usersEl.replaceChildren(errorState(err.message, loadUsers));
  }
}

async function toggle(btn, u) {
  if (!u.isBlocked && !(await confirmDialog(`${u.displayName} will be logged out and cannot log in until unblocked.`, { title: 'Block this user?', confirmText: 'Block', danger: true }))) return;
  try {
    await busy(btn, () => api(`/admin/users/${u.id}`, { method: 'PATCH', body: { isBlocked: !u.isBlocked } }));
    toast(u.isBlocked ? 'User unblocked.' : 'User blocked.');
    loadUsers();
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

$('[data-sync]').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  try {
    const r = await busy(btn, () => api('/admin/sync', { method: 'POST' }));
    toast(`Import finished: ${fmtN(r.exercises)} exercises.`);
  } catch (err) {
    toast(err.message, { type: 'error', timeout: 7000 });
  }
  loadLog();
  loadStats();
});

let t = null;
search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { page = 1; loadUsers(); }, 300); });
search.addEventListener('submit', (e) => e.preventDefault());
loadStats();
loadLog();
loadUsers();
