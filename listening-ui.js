/* Markup only: ReaderCore owns answers/receipts; ReaderAudio owns playback. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.ReaderListeningUI = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const countFor = (listenCount, activity, item) => {
    const value = Number(listenCount(activity.id, item.id));
    return Number.isFinite(value) ? Math.max(0, Math.min(2, Math.floor(value))) : 0;
  };

  function fillSupportText(item = {}) {
    // Build only from the visible sentence pieces. Never consult text, answer,
    // word or a full-answer recording when speaking an independent cloze.
    const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
    const before = clean(item.before ?? item.beginning), after = clean(item.after);
    const left = before ? before + (/[“‘"([{]$/.test(before) ? '' : ' ') : '';
    const right = after ? (/^[,.;:!?…)”’"\]}]/.test(after) ? '' : ' ') + after : '';
    return left + 'blank' + right;
  }

  function words({ activity, listenCount, pic, esc = escape }) {
    if (!activity || !Array.isArray(activity.items) || typeof listenCount !== 'function') {
      throw new TypeError('words requires an activity and ReaderCore listenCount callback.');
    }
    const counts = activity.items.map(item => countFor(listenCount, activity, item));
    const total = counts.reduce((sum, value) => sum + value, 0);
    const required = activity.items.length * 2;
    const cards = activity.items.map((item, index) => {
      const count = counts[index], done = count === 2;
      const word = String(item.word ?? item.text ?? item.name ?? '');
      // Do not create an <img>, SVG image, CSS image or hidden answer before receipt 2.
      const visual = done
        ? (item.picture && typeof pic === 'function'
          ? pic(item.picture, 'rlu-word-picture', item.word || item.text)
          : '<span class="rlu-no-picture" aria-hidden="true">✓</span>')
        : '<span class="rlu-word-mystery" aria-hidden="true">?</span>';
      const label = word + '. ' + count + ' of 2 completed listens. ' +
        (done ? 'Finished.' : 'Hear this word all the way through.');
      return '<button type="button" class="rlu-word-card' + (done ? ' heard rlu-finished' : '') +
        '" data-play="' + esc(item.id) + '" data-audio-card="' + esc(item.id) +
        '" data-listen-count="' + count + '" aria-label="' + esc(label) + '"' +
        (done ? ' disabled' : '') + '>' +
        '<span class="rlu-word-label">' + esc(word) + '</span>' +
        '<span class="rlu-word-visual">' + visual + '</span>' +
        '<span class="rlu-word-foot"><span class="headphone-icon" aria-hidden="true">🎧' +
        '</span><span class="rlu-word-count">' + count + '/2' + (done ? ' ✓' : '') + '</span></span></button>';
    }).join('');
    return '<section class="reader-listening-ui rlu-words" aria-label="Listen to each word twice"' +
      ' data-rlu-activity="' + esc(activity.id) + '" data-listen-total="' + total +
      '" data-listen-required="' + required + '" data-listen-ready="' +
      (required > 0 && total === required) + '"><div class="rlu-word-grid">' + cards + '</div></section>';
  }

  function fill({ activity, bank, pad, pic, esc = escape }) {
    if (!activity || !Array.isArray(activity.items) || typeof bank !== 'function' || typeof pad !== 'function') {
      throw new TypeError('fill requires an activity and the shared bank/pad renderers.');
    }
    const items = activity.items, rows = Math.max(1, Math.ceil(items.length / 2));
    const bankMarkup = bank(activity, 'words');
    const sentences = items.map((item, index) => {
      const number = index + 1;
      const before = String(item.before ?? item.beginning ?? '');
      const after = String(item.after ?? '');
      const picture = item.picture && typeof pic === 'function'
        ? '<span class="rlu-fill-thumb" aria-hidden="true">' + pic(item.picture, '', item.answer || item.word) + '</span>' : '';
      return '<div class="rlu-fill-row" data-rlu-fill-item="' + esc(item.id) + '">' +
        '<span class="rlu-fill-cue"><span class="rlu-fill-number">' + number + '.</span>' +
        '<button type="button" class="audio-support rlu-fill-headphone" data-support="' +
        esc(item.id) + '" aria-label="Optional: hear sentence ' + number +
        '" title="Optional: hear sentence ' + number + '"><span class="headphone-icon" aria-hidden="true">🎧</span></button></span>' +
        '<div class="rlu-fill-sentence"><span>' + esc(before) + '</span> ' +
        pad(activity, item.id, 'words', 'Drop word') +
        (after ? ' <span>' + esc(after) + '</span>' : '') + '</div>' + picture + '</div>';
    }).join('');
    return '<section class="reader-listening-ui rlu-fill" data-rlu-activity="' + esc(activity.id) +
      '" data-rlu-item-count="' + items.length + '" aria-label="Fill all ' + items.length +
      ' word gaps. Headphones are optional."><div class="rlu-fill-bank">' + bankMarkup +
      '</div><div class="rlu-fill-grid" style="--rlu-fill-rows:' + rows + '">' + sentences + '</div></section>';
  }
  return Object.freeze({ words, fill, fillSupportText, version: '1.1.0-blank-support' });
});
