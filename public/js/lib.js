// Shared browser helpers: API client, DOM builder, formatting, toasts and dialogs.
// All text is inserted with textContent (never innerHTML), so data from the API
// cannot inject markup.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const cfgEl = document.getElementById('client-config');
export const config = cfgEl ? JSON.parse(cfgEl.textContent) : { unit: 'kg', barKg: 20 };
const csrf = () => document.querySelector('meta[name="csrf-token"]')?.content || '';

// ---------- DOM ----------
const SVG_NS = 'http://www.w3.org/2000/svg';

/** h('a', { href: '/x', class: 'btn', onclick }, 'Text', child) */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k in el && typeof v !== 'string' && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function icon(name, cls = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `icon ${cls}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `/img/icons.svg#${name}`);
  svg.append(use);
  return svg;
}

export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, String(v));
  for (const c of children.flat()) if (c) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

export const initials = (n) => String(n || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

export function thumb(name, imageUrl) {
  return h('span', { class: 'thumb', 'aria-hidden': 'true' }, imageUrl ? h('img', { src: imageUrl, alt: '', loading: 'lazy' }) : initials(name));
}

// ---------- API ----------
export class ApiError extends Error {
  constructor(message, status, fields = null, data = null) {
    super(message);
    this.status = status;
    this.fields = fields;
    this.data = data;
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' ? { 'X-CSRF-Token': csrf() } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('No connection. Check your internet and try again.', 0);
  }
  if (res.status === 401) {
    location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
    throw new ApiError('Please log in again.', 401);
  }
  if (res.status === 204) return null;
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* not JSON */
  }
  if (!res.ok) throw new ApiError(data?.error || `Request failed (${res.status}).`, res.status, data?.fields || null, data);
  return data;
}

// ---------- Units & formatting ----------
export const KG_PER_LB = 0.45359237;
export const unit = config.unit === 'lb' ? 'lb' : 'kg';
export const toUnit = (kg) => (unit === 'lb' ? Number(kg) / KG_PER_LB : Number(kg));
export const toKg = (v) => (unit === 'lb' ? Number(v) * KG_PER_LB : Number(v));
export const weightStep = unit === 'lb' ? 5 : 2.5;
const nf1 = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
const nfW = new Intl.NumberFormat('en-GB', { maximumFractionDigits: unit === 'lb' ? 1 : 2 });
export const round1 = (n) => Math.round(n * 10) / 10;
/** Format kilograms in the user's unit. */
export const fmtW = (kg, withUnit = true) => (kg === null || kg === undefined ? '–' : `${nfW.format(toUnit(kg))}${withUnit ? ` ${unit}` : ''}`);
/** Volume (weight × reps) in the user's unit, without decimals. */
export const fmtVol = (kg) => `${nf0.format(toUnit(kg))} ${unit}`;
export const fmtN = (n) => nf0.format(Number(n) || 0);
export const fmtDate = (d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => (d ? new Date(d).toLocaleDateString('en-GB', opts) : '');
export function fmtDuration(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}
export function relTime(d) {
  const diff = (Date.now() - new Date(d).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} d ago`;
  return fmtDate(d);
}
export const e1rm = (kg, reps) => (reps === 1 ? Number(kg) : Number(kg) * (1 + reps / 30));
export const repRange = (a, b) => (a === b ? String(a) : `${a}–${b}`);
export const fmtRest = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// ---------- Feedback ----------
export function toast(message, { type = 'info', iconName = null, timeout = 4000, action = null } = {}) {
  const box = $('[data-toasts]');
  if (!box) return;
  const t = h('div', { class: `toast ${type}` }, iconName || type === 'error' ? icon(iconName || 'triangle-alert') : icon('circle-check'), h('span', { style: { flex: '1' } }, message));
  if (action) t.append(h('a', { href: action.href, style: { color: 'inherit', fontWeight: '700' } }, action.label));
  box.append(t);
  setTimeout(() => t.remove(), timeout);
}

export async function busy(btn, fn) {
  if (!btn) return fn();
  btn.setAttribute('aria-busy', 'true');
  btn.disabled = true;
  try {
    return await fn();
  } finally {
    btn.removeAttribute('aria-busy');
    btn.disabled = false;
  }
}

export function showFieldErrors(form, fields = {}) {
  $$('[data-err]', form).forEach((el) => {
    el.textContent = fields?.[el.dataset.err] || '';
  });
}

export const emptyState = ({ iconName = 'info', title, text, action = null }) =>
  h('div', { class: 'empty' }, icon(iconName), h('h2', {}, title), text ? h('p', {}, text) : null, action);

export function errorState(message, retry) {
  return h('div', { class: 'error-state', role: 'alert' }, icon('triangle-alert'), h('span', { style: { flex: '1' } }, message), retry ? h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: retry }, icon('refresh-cw'), 'Try again') : null);
}

// ---------- Dialogs ----------
function modal({ title, body, actions, labelId = `m-${Math.random().toString(36).slice(2)}` }) {
  const d = h('dialog', { class: 'modal', 'aria-labelledby': labelId },
    h('div', { class: 'modal-head' }, h('h2', { id: labelId }, title), h('span', { class: 'spacer' }), h('button', { class: 'btn btn-ghost btn-icon btn-sm', type: 'button', onclick: () => d.close(''), 'aria-label': 'Close' }, icon('x'))),
    h('div', { class: 'modal-body' }, body),
    actions ? h('div', { class: 'modal-foot' }, actions) : null);
  d.addEventListener('close', () => setTimeout(() => d.remove(), 250));
  document.body.append(d);
  d.showModal();
  return d;
}

export function confirmDialog(message, { title = 'Are you sure?', confirmText = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    const ok = h('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, type: 'button', onclick: () => d.close('ok') }, confirmText);
    const d = modal({ title, body: h('p', { style: { margin: '0' } }, message), actions: [h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => d.close('') }, 'Cancel'), ok] });
    ok.focus();
    d.addEventListener('close', () => resolve(d.returnValue === 'ok'));
  });
}

/** A small form dialog. fields: [{ name, label, type, value, ...attrs }]. Resolves to values or null. */
export function formDialog({ title, fields, submitText = 'Save', onSubmit }) {
  return new Promise((resolve) => {
    const form = h('form', { novalidate: true });
    for (const f of fields) {
      const { name, label, type = 'text', value = '', hint, options, ...rest } = f;
      const id = `fd-${name}`;
      let input;
      if (type === 'select') input = h('select', { class: 'select', id, name }, options.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value) }, o.label)));
      else if (type === 'checkbox') input = h('input', { type: 'checkbox', id, name, checked: !!value });
      else if (type === 'textarea') input = h('textarea', { class: 'textarea', id, name, ...rest }, value);
      else input = h('input', { class: 'input', id, name, type, value, ...rest });
      form.append(type === 'checkbox'
        ? h('label', { class: 'check', style: { marginBottom: '1rem' } }, input, label)
        : h('div', { class: 'field' }, h('label', { for: id }, label), input, hint ? h('span', { class: 'hint' }, hint) : null, h('span', { class: 'field-error', 'data-err': name })));
    }
    const submit = h('button', { class: 'btn btn-primary', type: 'submit' }, submitText);
    const d = modal({ title, body: form, actions: [h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => d.close() }, 'Cancel'), submit] });
    submit.setAttribute('form', (form.id = `f-${Math.random().toString(36).slice(2)}`));
    let result = null;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const values = Object.fromEntries(fields.map((f) => [f.name, f.type === 'checkbox' ? form.elements[f.name].checked : form.elements[f.name].value]));
      try {
        await busy(submit, () => onSubmit?.(values));
        result = values;
        d.close();
      } catch (err) {
        showFieldErrors(form, err.fields || {});
        if (!err.fields) toast(err.message, { type: 'error' });
      }
    });
    d.addEventListener('close', () => resolve(result));
    form.querySelector('input,select,textarea')?.focus();
  });
}

/** Search the exercise library in a dialog. Resolves to the chosen exercise or null. */
export function exercisePicker({ title = 'Add an exercise' } = {}) {
  return new Promise((resolve) => {
    let chosen = null;
    let timer = null;
    let seq = 0;
    const q = h('input', { class: 'input', type: 'search', placeholder: 'Search exercises', 'aria-label': 'Search exercises', maxlength: 60 });
    const cat = h('select', { class: 'select', 'aria-label': 'Body area' }, h('option', { value: '' }, 'All areas'));
    const list = h('ul', { class: 'picker-list', 'aria-live': 'polite' });
    const status = h('p', { class: 'muted small', style: { margin: '.75rem 0 0' } });
    const d = modal({ title, body: [h('div', { class: 'picker-filters' }, h('div', { class: 'input-with-icon' }, icon('search'), q), cat), status, list] });
    d.style.height = 'min(86vh, 680px)';
    api('/exercises/filters').then((f) => f.categories.forEach((c) => cat.append(h('option', { value: c }, c)))).catch(() => {});

    async function load() {
      const my = ++seq;
      status.textContent = 'Searching…';
      try {
        const params = new URLSearchParams({ q: q.value.trim(), category: cat.value });
        const data = await api(`/exercises?${params}`);
        if (my !== seq) return;
        list.replaceChildren(...data.exercises.map((e) => h('li', {}, h('button', { class: 'picker-item', type: 'button', onclick: () => { chosen = e; d.close(); } },
          thumb(e.name, e.imageUrl), h('span', { style: { flex: '1', minWidth: '0' } }, h('strong', { style: { display: 'block' } }, e.name), h('span', { class: 'muted small' }, [e.category, ...(e.muscles || []).slice(0, 2)].filter(Boolean).join(' · '))), icon('plus')))));
        status.textContent = data.total ? `${fmtN(data.total)} exercise${data.total === 1 ? '' : 's'}${data.total > data.exercises.length ? `, showing the first ${data.exercises.length}` : ''}` : 'No exercises match. Try another word or create your own below.';
      } catch (err) {
        if (my === seq) status.textContent = err.message;
      }
    }
    const custom = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', style: { marginTop: '.75rem' }, onclick: async () => {
      const name = q.value.trim();
      const ex = await formDialog({ title: 'Create your own exercise', submitText: 'Create', fields: [{ name: 'name', label: 'Name', value: name, maxlength: 120, required: true }, { name: 'description', label: 'Notes (optional)', type: 'textarea', maxlength: 2000 }],
        onSubmit: async (v) => { chosen = (await api('/exercises', { method: 'POST', body: { name: v.name, description: v.description, category: cat.value || undefined } })).exercise; } });
      if (ex && chosen) { chosen = { ...chosen, imageUrl: null }; d.close(); }
    } }, icon('plus'), 'Create a custom exercise');
    d.querySelector('.modal-body').append(custom);
    q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 250); });
    cat.addEventListener('change', load);
    d.addEventListener('close', () => resolve(chosen));
    q.focus();
    load();
  });
}
export const fmtMins = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`);
