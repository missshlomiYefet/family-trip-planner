// Puts a finished plan on the page. Text only goes in as text, never as HTML.
import { describePlan, NOTICE } from './plan.js';

function add(parent, tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  parent.append(element);
  return element;
}

export function showPlan(box, finished, budgetNis) {
  const view = describePlan(finished, budgetNis);
  box.replaceChildren();
  add(box, 'p', view.summary);
  add(box, 'p', view.total, 'total');
  for (const note of view.notes) add(box, 'p', note, 'muted');
  add(box, 'p', NOTICE, 'notice');
  for (const day of view.days) {
    add(box, 'h2', day.title);
    const list = add(box, 'ul', '', 'stops');
    for (const stop of day.stops) {
      const item = add(list, 'li');
      add(item, 'strong', stop.name);
      add(item, 'div', stop.details, 'muted');
      for (const warning of stop.warnings) add(item, 'div', warning, 'warning');
      if (stop.url) Object.assign(add(item, 'a', 'לאתר המקור'), { href: stop.url, target: '_blank', rel: 'noopener' });
    }
  }
}
