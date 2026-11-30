const calculator = document.getElementById('estimate-form');
const picker = document.getElementById('project-picker');
const summary = picker.querySelector('summary');
const options = [...picker.querySelectorAll('[data-project]')];
const rates = new Map(options.map(button => [button, JSON.parse(button.dataset.cityRates)]));
const number = new Intl.NumberFormat('ru-RU');
const requested = new URLSearchParams(location.search).get('project');
let project = options.find(button => button.dataset.project === requested) || options[0];
let manuallyPicked = false;

function updateEstimate() {
  const city = calculator.querySelector('[name="region"]:checked').value;
  const area = Number(project.dataset.area);
  const rate = rates.get(project)[city];
  const name = project.querySelector('strong').textContent;
  document.getElementById('estimate-area').textContent = name + ' · ' + city;
  document.getElementById('estimate-total').textContent = rate ? 'от ' + number.format(area * rate) + ' ₽' : 'Цена по запросу';
  document.getElementById('estimate-detail').textContent = rate
    ? 'White Box · ' + area + ' м² × ' + number.format(rate) + ' ₽/м²'
    : 'Уточните стоимость White Box в офисе города.';
  const fallback = calculator.querySelector('[data-contact-fallback]');
  for (const link of calculator.querySelectorAll('[data-office]')) {
    link.hidden = link.dataset.office !== city;
    if (!link.hidden) {
      fallback.href = link.href;
      fallback.textContent = 'Позвонить · ' + link.textContent;
    }
  }
  const land = calculator.querySelector('[name="land"]:checked').value;
  const payment = calculator.querySelector('[name="payment"]:checked').value;
  const lines = [
    'Расчёт строительства: ' + name + '.',
    'Проект: /domlider-demo/projects/' + project.dataset.project + '/.',
    'Город: ' + city + '. Комплектация: White Box.',
    'Участок: ' + land + '. Оплата: ' + payment + '.',
  ];
  if (rate) lines.push('Предварительная стоимость: от ' + number.format(area * rate) + ' ₽ (' + number.format(rate) + ' ₽/м²).');
  document.getElementById('estimate-brief').value = lines.join('\n');
  document.getElementById('estimate-brief-summary').textContent = [city, area + ' м²', 'White Box'].join(' · ');
  for (const button of options) {
    const optionRate = rates.get(button)[city];
    const line = button.querySelector('small');
    line.hidden = !optionRate;
    line.textContent = optionRate ? 'от ' + number.format(optionRate) + ' ₽/м²' : '';
  }
}

function selectProject(button) {
  project = button;
  document.getElementById('estimate-project').value = button.dataset.project;
  const name = button.querySelector('strong').textContent;
  document.getElementById('project-current').textContent = name;
  document.getElementById('project-current-image').src = button.dataset.image;
  const preview = calculator.querySelector('.estimate-photo');
  preview.src = button.dataset.image;
  preview.alt = name;
  for (const option of options) option.setAttribute('aria-pressed', String(option === button));
  updateEstimate();
}

selectProject(project);
for (const button of options) {
  button.addEventListener('click', () => {
    manuallyPicked = true;
    selectProject(button);
    picker.open = false;
    summary.focus();
  });
}
calculator.addEventListener('change', event => {
  if (['region', 'land', 'payment'].includes(event.target.name)) updateEstimate();
});
window.addEventListener('pageshow', updateEstimate);

picker.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    picker.open = false;
    summary.focus();
    return;
  }
  if (!picker.open || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const index = options.indexOf(document.activeElement);
  let next = 0;
  if (event.key === 'End') next = options.length - 1;
  if (event.key === 'ArrowDown') next = (index + 1) % options.length;
  if (event.key === 'ArrowUp') next = index < 1 ? options.length - 1 : index - 1;
  options[next].focus();
});
document.addEventListener('click', event => {
  if (!picker.contains(event.target)) picker.open = false;
});

// Links from completed houses use the closest project in the catalog.
if (requested && project.dataset.project !== requested) {
  fetch('/domlider-demo/assets/catalog.json').then(response => response.json()).then(records => {
    const house = records.find(record => record.id === requested);
    if (!house || manuallyPicked) return;
    const closest = options.reduce((best, candidate) =>
      Math.abs(candidate.dataset.area - house.area) < Math.abs(best.dataset.area - house.area) ? candidate : best);
    selectProject(closest);
  }).catch(() => {});
}

