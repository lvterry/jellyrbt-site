import './vendor/ui-sdk.js';
import { canonicalZone, cities, cityName } from './cities.js';
import { MINUTE, STEP, cityPeriods, cityTime, dayDifference, dayWindow, localOffset, shiftDate, snap } from './time.js';

const datePicker = document.querySelector('#date');
const durationSelect = document.querySelector('#duration');
const citySelect = document.querySelector('#cities');
const addButton = citySelect.querySelector('button');
const chart = document.querySelector('#chart');
const slider = document.querySelector('#meeting-start');
const rows = document.querySelector('#rows');
const template = document.querySelector('#city-row');
const axis = document.querySelector('#axis');
const guides = document.querySelector('#guides');
const status = document.querySelector('#status');

const durations = [30, 60, 120, 180];
const cityById = new Map(cities.map(city => [city.id, city]));
const localZone = canonicalZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
const localCity = cities.find(city => city.zone === localZone) ?? { zone: localZone, name: cityName(localZone) };
const defaultCity = cities.find(city => city.name === (localZone === 'Europe/London' ? 'New York' : 'London'));
const storageKey = 'jellyrabbit.meeting-planner';
const periodLabels = { work: 'working hours', off: 'non-working hours', sleep: 'sleeping hours' };
const longDate = new Intl.DateTimeFormat(navigator.language, { month: 'short', day: 'numeric', timeZone: 'UTC' });

function savedSettings() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) ?? {};
  } catch {
    return {};
  }
}

const saved = savedSettings();
const savedCities = Array.isArray(saved.cities) ? saved.cities : [defaultCity.id];
let added = [...new Set(savedCities)].map(id => cityById.get(id)).filter(city => city && city.id !== localCity.id);
let duration = durations.includes(saved.duration) ? saved.duration : durations[0];
let soundOn = saved.sound !== false;
let date = cityTime(Date.now(), localZone).date;
let windowOfDay = dayWindow(date);
let limit = lastStart();
let selection = snap(Math.max(
  localOffset(date, '14:00', windowOfDay.start),
  (Date.now() - windowOfDay.start) / MINUTE,
), limit, Math.ceil);
let preview = null;
let renderedRows = [];

function saveSettings() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ cities: added.map(city => city.id), duration, sound: soundOn }));
  } catch {
    // The planner also works in browsers that block storage.
  }
}

function lastStart() {
  return Math.max(0, Math.floor((windowOfDay.minutes - duration) / STEP) * STEP);
}

function percent(minutes) {
  return `${minutes / windowOfDay.minutes * 100}%`;
}

function dayShift(days) {
  if (days > 0) return `+${days}d`;
  if (days < 0) return `−${Math.abs(days)}d`;
  return '';
}

function renderAxis() {
  const ticks = document.createDocumentFragment();
  const lines = document.createDocumentFragment();
  const timeline = chart.closest('.timeline');
  timeline.style.setProperty('--day-start', percent(windowOfDay.dayStart));
  timeline.style.setProperty('--day-end', percent(windowOfDay.dayEnd));

  const addTick = (text, offset, { minor = false, shoulder = false, edge = '' } = {}) => {
    const tick = document.createElement('span');
    tick.className = 'tick';
    tick.textContent = text;
    tick.style.setProperty('--x', percent(offset));
    tick.toggleAttribute('data-minor', minor);
    tick.toggleAttribute('data-shoulder', shoulder);
    if (edge) tick.dataset.edge = edge;
    if (shoulder) {
      const delta = dayDifference(cityTime(windowOfDay.start + offset * MINUTE, localZone).date, date);
      if (delta) {
        const shift = document.createElement('span');
        shift.className = 'tick-shift';
        shift.textContent = dayShift(delta);
        tick.append(shift);
      }
    }
    ticks.append(tick);
  };
  const addGuide = (offset, day = false) => {
    const line = document.createElement('span');
    line.className = day ? 'guide guide-day' : 'guide';
    line.style.setProperty('--x', percent(offset));
    lines.append(line);
  };

  const startTime = cityTime(windowOfDay.start, localZone);
  addTick(startTime.clock, 0, { shoulder: true, edge: 'start' });
  addTick('00:00', windowOfDay.dayStart);
  addGuide(windowOfDay.dayStart, true);
  for (let offset = windowOfDay.dayStart + STEP; offset < windowOfDay.dayEnd; offset += STEP) {
    const time = cityTime(windowOfDay.start + offset * MINUTE, localZone);
    if (time.hour > 0 && time.hour % 3 === 0 && time.minute === 0) {
      addTick(time.clock, offset, { minor: time.hour % 6 !== 0 });
      addGuide(offset);
    }
  }
  addTick('24:00', windowOfDay.dayEnd);
  addGuide(windowOfDay.dayEnd, true);
  const endTime = cityTime(windowOfDay.start + windowOfDay.minutes * MINUTE, localZone);
  addTick(endTime.clock, windowOfDay.minutes, { shoulder: true, edge: 'end' });
  axis.replaceChildren(ticks);
  guides.replaceChildren(lines);
}

function renderRows() {
  renderedRows = [localCity, ...added].map((city, index) => {
    const row = template.content.firstElementChild.cloneNode(true);
    const periods = cityPeriods(city.zone, windowOfDay);
    const stops = periods.map(({ kind, start, end }) => `var(--${kind}) ${percent(start)} ${percent(end)}`);
    const remove = row.querySelector('.remove-city');

    row.querySelector('.city-name').textContent = city.name;
    row.querySelector('.local-tag').hidden = index > 0;
    row.querySelector('.track').style.setProperty('--track-colors', `linear-gradient(to right, ${stops.join(', ')})`);
    remove.hidden = index === 0;
    remove.setAttribute('aria-label', `Remove ${city.name}`);
    remove.addEventListener('click', () => {
      added = added.filter(entry => entry.id !== city.id);
      updateCities();
      const next = rows.querySelectorAll('.remove-city:not([hidden])')[index - 1];
      (next ?? addButton).focus();
      status.textContent = `${city.name} removed.`;
    });

    return {
      row,
      city,
      periods,
      startTime: row.querySelector('.start-time'),
      shift: row.querySelector('.day-shift'),
      offset: row.querySelector('.city-offset'),
    };
  });
  rows.replaceChildren(...renderedRows.map(({ row }) => row));
}

function renderPast() {
  const past = (Date.now() - windowOfDay.start) / MINUTE;
  chart.style.setProperty('--past-width', percent(Math.max(0, Math.min(windowOfDay.minutes, past))));
}

function renderSelection() {
  const offset = preview ?? selection;
  const start = windowOfDay.start + offset * MINUTE;
  const end = start + duration * MINUTE;
  const showingPreview = preview !== null && preview !== selection;
  chart.style.setProperty('--start', percent(selection));
  chart.style.setProperty('--duration', percent(duration));
  chart.toggleAttribute('data-preview', showingPreview);
  if (showingPreview) {
    chart.style.setProperty('--preview', percent(preview));
    chart.style.setProperty('--tag', percent(preview));
  } else {
    chart.style.removeProperty('--preview');
    chart.style.removeProperty('--tag');
  }

  const descriptions = renderedRows.map(row => {
    const from = cityTime(start, row.city.zone);
    const to = cityTime(end, row.city.zone);
    const startDay = dayDifference(from.date, date);
    const shift = dayShift(startDay);
    const labels = new Set(row.periods
      .filter(period => period.end > offset && period.start < offset + duration)
      .map(period => periodLabels[period.kind]));
    const formatDay = value => longDate.format(new Date(value));

    row.startTime.textContent = from.clock;
    row.offset.textContent = from.offset;
    row.shift.textContent = shift;
    row.shift.hidden = !shift;
    return `${row.city.name}, ${formatDay(from.date)}, ${from.clock} to ${from.date === to.date ? '' : `${formatDay(to.date)}, `}${to.clock}, ${[...labels].join(' and ')}`;
  });

  if (preview === null) {
    slider.value = selection;
    const now = Date.now();
    const past = end <= now ? 'In the past. ' : start < now ? 'Starts in the past. ' : '';
    slider.setAttribute('aria-valuetext', past + descriptions.join('. '));
  }
}

function updateCityOptions() {
  const excluded = new Set([localCity.id, ...added.map(city => city.id)]);
  citySelect.items = cities.filter(city => !excluded.has(city.id)).map(city => ({ value: city.id, label: city.name }));
}

function updateCities() {
  updateCityOptions();
  renderRows();
  renderSelection();
  saveSettings();
}

function refreshTimeline() {
  limit = lastStart();
  selection = snap(selection, limit);
  preview = null;
  slider.max = limit;
  renderAxis();
  renderRows();
  renderPast();
  renderSelection();
}

const AudioCtx = window.AudioContext ?? window.webkitAudioContext;
let audioCtx;
let lastTick = -1;

function tickAudio() {
  if (!AudioCtx) return null;
  audioCtx ??= new AudioCtx();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function playTick() {
  const ctx = tickAudio();
  if (!soundOn || !ctx || ctx.state !== 'running' || document.hidden) return;
  const now = ctx.currentTime;
  if (now - lastTick < 0.016) return;
  lastTick = now;

  const pitch = 820 * (0.985 + Math.random() * 0.03);
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, now);
  out.gain.exponentialRampToValueAtTime(0.12, now + 0.0016);
  out.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
  out.connect(ctx.destination);

  const body = ctx.createOscillator();
  body.type = 'sine';
  body.frequency.setValueAtTime(pitch, now);
  body.frequency.exponentialRampToValueAtTime(pitch * 0.8, now + 0.02);

  const tap = ctx.createOscillator();
  const tapGain = ctx.createGain();
  tap.type = 'sine';
  tap.frequency.setValueAtTime(pitch * 2.15, now);
  tapGain.gain.setValueAtTime(0.22, now);
  tapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.008);

  body.connect(out);
  tap.connect(tapGain).connect(out);
  body.start(now);
  tap.start(now);
  body.stop(now + 0.026);
  tap.stop(now + 0.012);
}

function playChime() {
  const ctx = tickAudio();
  if (!soundOn || !ctx || document.hidden) return;
  const start = () => {
    if (ctx.state !== 'running' || document.hidden) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
      const at = now + index * 0.048;
      const out = ctx.createGain();
      out.gain.setValueAtTime(0.0001, at);
      out.gain.exponentialRampToValueAtTime(index === 3 ? 0.05 : 0.08, at + 0.012);
      out.gain.exponentialRampToValueAtTime(0.0001, at + 0.26);
      out.connect(ctx.destination);

      const tone = ctx.createOscillator();
      tone.type = 'sine';
      tone.frequency.setValueAtTime(freq, at);
      const bell = ctx.createOscillator();
      const bellGain = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq * 2.01, at);
      bellGain.gain.value = 0.16;
      tone.connect(out);
      bell.connect(bellGain).connect(out);
      tone.start(at);
      bell.start(at);
      tone.stop(at + 0.28);
      bell.stop(at + 0.28);
    });
  };
  if (ctx.state === 'running') start();
  else ctx.resume().then(start);
}

const soundToggle = document.querySelector('.sound-toggle');

function renderSoundToggle() {
  soundToggle.setAttribute('aria-pressed', String(soundOn));
  soundToggle.setAttribute('aria-label', soundOn ? 'Mute sound' : 'Unmute sound');
  soundToggle.title = soundOn ? 'Mute sound' : 'Unmute sound';
}

soundToggle.addEventListener('click', () => {
  soundOn = !soundOn;
  renderSoundToggle();
  saveSettings();
  if (!soundOn) return;
  const ctx = tickAudio();
  if (!ctx) return;
  if (ctx.state === 'running') playTick();
  else ctx.resume().then(() => { if (soundOn) playTick(); });
});
renderSoundToggle();

document.addEventListener('pointerdown', tickAudio);

const trackUnder = event => event.target.closest('.track-area');

function pointerTime(event, track) {
  const { left, width } = track.getBoundingClientRect();
  return snap((event.clientX - left) / width * windowOfDay.minutes, limit);
}

function clearPreview() {
  if (preview === null) return;
  preview = null;
  renderSelection();
}

chart.addEventListener('pointermove', event => {
  const track = trackUnder(event);
  if (!track) return clearPreview();
  if (event.pointerType === 'touch') return;
  const value = pointerTime(event, track);
  if (preview === value) return;
  preview = value;
  renderSelection();
  playTick();
});

chart.addEventListener('pointerleave', clearPreview);
chart.addEventListener('click', event => {
  const track = trackUnder(event);
  if (!track) return;
  selection = pointerTime(event, track);
  preview = null;
  renderSelection();
  playChime();
});

slider.addEventListener('input', () => {
  selection = Number(slider.value);
  preview = null;
  renderSelection();
});

datePicker.locale = navigator.language;
datePicker.value = date;
datePicker.addEventListener('valuechange', event => {
  const next = event.detail.value;
  if (!next || next === date) return;
  const nextWindow = dayWindow(next);
  if (nextWindow.minutes <= 0) {
    event.preventDefault();
    return;
  }
  const at = cityTime(windowOfDay.start + selection * MINUTE, localZone);
  const days = Math.round(dayDifference(at.date, date));
  date = next;
  windowOfDay = nextWindow;
  selection = localOffset(shiftDate(date, days), at.clock, nextWindow.start);
  refreshTimeline();
});

durationSelect.value = String(duration);
durationSelect.addEventListener('valuechange', event => {
  duration = Number(event.detail.value);
  limit = lastStart();
  selection = snap(selection, limit);
  preview = null;
  slider.max = limit;
  renderSelection();
  saveSettings();
});

citySelect.addEventListener('valuechange', event => {
  const city = cityById.get(event.detail.value);
  if (!city || added.includes(city)) return;
  added.push(city);
  queueMicrotask(() => {
    citySelect.value = null;
    updateCities();
    status.textContent = `${city.name} added.`;
  });
});

const cityMenu = citySelect.querySelector('.city-menu');
const cityTrigger = citySelect.querySelector('ui-select-trigger');
// A short list fits under the button and the menu flips there, jumping the field.
function fitCityMenu() {
  const top = addButton.getBoundingClientRect().top;
  if (top <= 0) return;
  const next = `${Math.max(0, Math.floor(top) - 16)}px`;
  if (cityMenu.style.maxHeight !== next) cityMenu.style.maxHeight = next;
}
cityTrigger.addEventListener('pointerdown', fitCityMenu);
citySelect.addEventListener('keydown', fitCityMenu);
window.addEventListener('scroll', fitCityMenu, true);
window.addEventListener('resize', fitCityMenu);
window.visualViewport?.addEventListener('resize', fitCityMenu);
new ResizeObserver(fitCityMenu).observe(document.querySelector('#planner'));

const cityList = citySelect.querySelector('ui-select-list');
const cityScroll = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
let allowCityScroll = true;
// Hovering a clipped row would scroll it into view and shift the list under the pointer.
Object.defineProperty(cityList, 'scrollTop', {
  configurable: true,
  get() { return cityScroll.get.call(this); },
  set(value) {
    if (!allowCityScroll && value !== cityScroll.get.call(this)) return;
    cityScroll.set.call(this, value);
  },
});
const trackCityPointer = event => {
  allowCityScroll = event.pointerType === 'touch' || !event.target.closest?.('#cities ui-select-item');
};
window.addEventListener('pointermove', trackCityPointer, true);
window.addEventListener('pointerdown', trackCityPointer, true);
window.addEventListener('keydown', () => { allowCityScroll = true; }, true);
cityList.addEventListener('wheel', () => { allowCityScroll = true; }, { capture: true, passive: true });

updateCityOptions();
refreshTimeline();
document.querySelector('#planner').hidden = false;
fitCityMenu();
setInterval(renderPast, 15_000);
document.addEventListener('visibilitychange', renderPast);
