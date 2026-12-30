// Fills the choices into the trip form and shows what is missing. Nothing is sent yet.
import { readRequest, DESTINATIONS, SLEEPING, ACTIVITIES, FOOD, MEALS } from './request.js';

const localDate = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD

export function setUpRequestForm(form) {
  const field = (name) => form.elements.namedItem(name);
  for (const name of DESTINATIONS) field('destination').add(new Option(name, name));
  for (const meal of MEALS) for (const choice of FOOD) field(meal).add(new Option(choice, choice));
  for (const [id, choices] of [['sleeping', SLEEPING], ['activities', ACTIVITIES]]) {
    for (const choice of choices) {
      const label = document.createElement('label');
      const box = Object.assign(document.createElement('input'), { type: 'checkbox', name: id, value: choice });
      label.append(box, ` ${choice}`);
      form.querySelector(`#${id}`).append(label);
    }
  }
  field('startDate').min = localDate();

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const values = {
      ...Object.fromEntries(data),
      sleeping: data.getAll('sleeping'),
      activities: data.getAll('activities'),
      food: Object.fromEntries(MEALS.map((meal) => [meal, data.get(meal)])),
    };
    const { errors } = readRequest(values, localDate());
    const list = form.querySelector('#problems');
    list.replaceChildren(...errors.map((text) => Object.assign(document.createElement('li'), { textContent: text })));
    list.hidden = !errors.length;
    form.querySelector('#sent').hidden = errors.length > 0;
    (errors.length ? list : form.querySelector('#sent')).scrollIntoView({ block: 'nearest' });
  });
}
