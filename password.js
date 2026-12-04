const SYMBOLS = new Set("!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~");

export const PASSWORD_RULES = [
  { label: 'Entre 8 y 72 caracteres', test: (value) => value.length >= 8 && new TextEncoder().encode(value).length <= 72 },
  { label: 'Al menos 1 letra mayúscula', test: (value) => /[A-Z]/.test(value) },
  { label: 'Al menos 1 letra minúscula', test: (value) => /[a-z]/.test(value) },
  { label: 'Al menos 1 número', test: (value) => /[0-9]/.test(value) },
  { label: 'Al menos 1 carácter especial (por ejemplo ! @ # $ %)', test: (value) => [...value].some((char) => SYMBOLS.has(char)) }
];

export const isStrongPassword = (value) => PASSWORD_RULES.every((rule) => rule.test(value));

export function setupPasswordFields(input, confirm, list) {
  const rules = [...PASSWORD_RULES, { label: 'Las dos contraseñas coinciden', test: (value) => value !== '' && value === confirm.value }];
  const rows = rules.map((rule) => {
    const row = document.createElement('li');
    const state = document.createElement('span');
    state.className = 'visually-hidden';
    row.append(document.createTextNode(rule.label), state);
    return { rule, row, state };
  });
  list.replaceChildren(...rows.map((entry) => entry.row));

  function update() {
    let valid = true;
    for (const { rule, row, state } of rows) {
      const met = rule.test(input.value);
      row.classList.toggle('is-met', met);
      state.textContent = met ? ' (cumplido)' : ' (pendiente)';
      valid &&= met;
    }
    return valid;
  }

  input.addEventListener('input', update);
  confirm.addEventListener('input', update);
  update();
  return update;
}
