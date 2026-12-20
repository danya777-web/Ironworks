// Exercise library: apply select filters immediately (the form still works without JS).
const form = document.querySelector('[data-filter-form]');
form?.querySelectorAll('select').forEach((s) => s.addEventListener('change', () => form.requestSubmit()));
