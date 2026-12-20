// Notifications list: open marks as read; "mark all as read".
import { $, api, emptyState, errorState, h, icon, relTime, toast } from '../lib.js';

const root = $('[data-notifications]');
const readAll = $('[data-read-all]');
const ICON = { pr: 'trophy', goal: 'target', welcome: 'dumbbell', system: 'info' };

function updateBadges(unread) {
  document.querySelectorAll('[data-unread]').forEach((b) => { if (unread) b.firstChild.textContent = unread; else b.remove(); });
  readAll.hidden = !unread;
}

async function load() {
  try {
    const { notifications, unread } = await api('/notifications');
    updateBadges(unread);
    if (!notifications.length) {
      root.replaceChildren(emptyState({ iconName: 'bell', title: 'No notifications', text: 'New personal records and reached goals will show up here.' }));
      return;
    }
    root.replaceChildren(h('ul', { class: 'card list', style: { padding: '0', overflow: 'hidden' } }, notifications.map((n) => h('li', { class: `notif ${n.readAt ? '' : 'unread'}` },
      h('span', { class: `notif-icon ${n.kind}` }, icon(ICON[n.kind] || 'bell')),
      h('div', { style: { minWidth: '0' } },
        h('div', { class: 'notif-title' }, n.link ? h('a', { href: n.link, style: { color: 'inherit' }, onclick: (e) => open(e, n) }, n.title) : n.title, n.readAt ? null : h('span', { class: 'visually-hidden' }, ' (unread)')),
        n.body ? h('p', { class: 'notif-body' }, n.body) : null),
      h('div', { style: { textAlign: 'right' } }, h('div', { class: 'notif-time' }, relTime(n.createdAt)),
        n.readAt ? null : h('button', { class: 'btn btn-ghost btn-sm', type: 'button', style: { marginTop: '.25rem' }, onclick: async () => { await mark(n); load(); } }, 'Mark read'))))));
  } catch (err) {
    root.replaceChildren(errorState(err.message, load));
  }
}

const mark = (n) => (n.readAt ? null : api(`/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {}));
async function open(e, n) {
  e.preventDefault();
  await mark(n);
  location.href = n.link;
}

readAll.addEventListener('click', async () => {
  try {
    await api('/notifications/read-all', { method: 'POST' });
    toast('All notifications marked as read.');
    load();
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
});
load();
