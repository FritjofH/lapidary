import { myName, storeName } from '../net/me';
import { NAME, isName } from '../net/messages';
import { h } from './dom';
import './nameField.css';

/** Asks who is playing. Put it in a form: that does not start without a proper name. */
export function nameField() {
  const input = h('input', {
    type: 'text', name: 'player', value: myName(), required: true, maxlength: NAME.longest, autocomplete: 'nickname', spellcheck: 'false', 'aria-describedby': 'name-hint',
  });
  const check = () => input.setCustomValidity(isName(input.value.trim()) ? '' : `Use ${NAME.shortest} to ${NAME.longest} letters or digits.`);
  input.addEventListener('input', check);
  check();
  const root = h('label', { class: 'name-field' }, h('span', {}, 'Your name'), input, h('small', { id: 'name-hint' }, `${NAME.shortest} to ${NAME.longest} letters or digits. Others can see it.`));
  /** Remembers the name, and returns it. */
  const take = () => { const name = input.value.trim(); storeName(name); return name; };
  return { root, input, take };
}
