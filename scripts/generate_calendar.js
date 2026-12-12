#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const REQUIRED_ENDPOINTS = ['criteria', 'solution', 'verifiers', 'hash', 'score'];
const ARCHIVE_DIR = 'archive';
const TODAY_DIR = 'today';
const OUTPUT_FILE = 'index.html';
const TODAY_DATE =
    process.env.DAILY_TURING_TODAY_DATE || new Date().toISOString().slice(0, 10);

const pad2 = (value) => String(value).padStart(2, '0');

const escapeHtml = (value) =>
    String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

const readEndpointText = (directoryPath, endpoint) => {
    const endpointPath = path.join(directoryPath, endpoint);
    if (!fs.existsSync(endpointPath)) {
        return null;
    }

    const stats = fs.statSync(endpointPath);
    if (!stats.isFile() || stats.size === 0) {
        return null;
    }

    const content = fs.readFileSync(endpointPath, 'utf8').trim();
    return content.length > 0 ? content : null;
};

const parseJsonArray = (rawText) => {
    if (!rawText) {
        return null;
    }

    try {
        const parsed = JSON.parse(rawText);
        return Array.isArray(parsed) ? parsed.map((item) => String(item)) : null;
    } catch {
        return null;
    }
};

const isValidDate = (year, month, day) => {
    if (month < 1 || month > 12 || day < 1 || day > 31) {
        return false;
    }

    const parsed = new Date(Date.UTC(year, month - 1, day));
    return (
        parsed.getUTCFullYear() === year &&
        parsed.getUTCMonth() + 1 === month &&
        parsed.getUTCDate() === day
    );
};

const normalizeDateSegment = (segment) => {
    const match = /^(\d{4})-(\d{2})-(\d{1,2})$/.exec(segment);
    if (!match) {
        return null;
    }

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);

    if (!isValidDate(year, month, day)) {
        return null;
    }

    return `${year}-${pad2(month)}-${pad2(day)}`;
};

const hasCompleteData = (directoryPath) =>
    REQUIRED_ENDPOINTS.every((endpoint) => {
        const endpointPath = path.join(directoryPath, endpoint);
        if (!fs.existsSync(endpointPath)) {
            return false;
        }

        const stats = fs.statSync(endpointPath);
        return stats.isFile() && stats.size > 0;
    });

const dayRecords = new Map();

const registerRecord = (dateKey, candidate) => {
    const existing = dayRecords.get(dateKey);
    if (!existing) {
        dayRecords.set(dateKey, candidate);
        return;
    }

    if (!existing.available && candidate.available) {
        dayRecords.set(dateKey, candidate);
        return;
    }

    if (!existing.isToday && candidate.isToday) {
        dayRecords.set(dateKey, candidate);
    }
};

if (fs.existsSync(ARCHIVE_DIR) && fs.statSync(ARCHIVE_DIR).isDirectory()) {
    const archiveEntries = fs.readdirSync(ARCHIVE_DIR, { withFileTypes: true });
    for (const entry of archiveEntries) {
        if (!entry.isDirectory()) {
            continue;
        }

        const normalizedDate = normalizeDateSegment(entry.name);
        if (!normalizedDate) {
            continue;
        }

        const directoryPath = path.join(ARCHIVE_DIR, entry.name);
        registerRecord(normalizedDate, {
            available: hasCompleteData(directoryPath),
            href: `archive/${entry.name}/criteria`,
            isToday: false,
        });
    }
}

if (fs.existsSync(TODAY_DIR) && fs.statSync(TODAY_DIR).isDirectory()) {
    registerRecord(TODAY_DATE, {
        available: hasCompleteData(TODAY_DIR),
        href: 'today/criteria',
        isToday: true,
    });
}

const allDateKeys = Array.from(new Set([...dayRecords.keys(), TODAY_DATE])).sort();
const startDateKey = allDateKeys[0];
const endDateKey = allDateKeys[allDateKeys.length - 1];

const [startYear, startMonth] = startDateKey.split('-').map(Number);
const [endYear, endMonth] = endDateKey.split('-').map(Number);

const monthSequence = [];
let cursorYear = startYear;
let cursorMonth = startMonth;

while (cursorYear < endYear || (cursorYear === endYear && cursorMonth <= endMonth)) {
    monthSequence.push({ year: cursorYear, month: cursorMonth });
    cursorMonth += 1;
    if (cursorMonth === 13) {
        cursorMonth = 1;
        cursorYear += 1;
    }
}

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const getDaysInMonth = (year, month) =>
    new Date(Date.UTC(year, month, 0)).getUTCDate();

const formatMonthTitle = ({ year, month }) =>
    new Date(Date.UTC(year, month - 1, 1)).toLocaleString('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
    });

const formatMonthDuration = (monthCount) => {
    const years = Math.floor(monthCount / 12);
    const months = monthCount % 12;
    const parts = [];

    if (years > 0) {
        parts.push(`${years} ${years === 1 ? 'year' : 'years'}`);
    }
    if (months > 0) {
        parts.push(`${months} ${months === 1 ? 'month' : 'months'}`);
    }

    return parts.join(', ');
};

const monthHasData = ({ year, month }) => {
    const daysInMonth = getDaysInMonth(year, month);
    for (let day = 1; day <= daysInMonth; day += 1) {
        const dateKey = `${year}-${pad2(month)}-${pad2(day)}`;
        const record = dayRecords.get(dateKey);
        if (record && record.available) {
            return true;
        }
    }
    return false;
};

const calendarItems = [];
let pendingEmptyMonths = [];

const flushPendingEmptyMonths = () => {
    if (pendingEmptyMonths.length > 0) {
        calendarItems.push({
            type: 'gap',
            months: pendingEmptyMonths,
        });
        pendingEmptyMonths = [];
    }
};

for (const entry of monthSequence) {
    if (monthHasData(entry)) {
        flushPendingEmptyMonths();
        calendarItems.push({
            type: 'month',
            ...entry,
        });
    } else {
        pendingEmptyMonths.push(entry);
    }
}
flushPendingEmptyMonths();

const loadPuzzleData = (directoryPath) => {
    if (!fs.existsSync(directoryPath) || !fs.statSync(directoryPath).isDirectory()) {
        return null;
    }

    const raw = {};
    for (const endpoint of REQUIRED_ENDPOINTS) {
        raw[endpoint] = readEndpointText(directoryPath, endpoint);
    }

    const presentCount = REQUIRED_ENDPOINTS.filter((endpoint) => raw[endpoint] !== null).length;
    if (presentCount === 0) {
        return null;
    }

    return {
        complete: presentCount === REQUIRED_ENDPOINTS.length,
        raw,
        hash: raw.hash,
        criteria: parseJsonArray(raw.criteria),
        verifiers: parseJsonArray(raw.verifiers),
        solution: parseJsonArray(raw.solution),
        score: parseJsonArray(raw.score),
    };
};

const todayPuzzle = loadPuzzleData(TODAY_DIR);

const renderTodaySection = () => {
    const formattedDate = escapeHtml(TODAY_DATE);

    if (!todayPuzzle) {
        return `
      <section class="today-card" aria-labelledby="today-heading">
        <div class="today-header">
          <div>
            <h2 id="today-heading">Today's Puzzle</h2>
            <p class="today-date">${formattedDate}</p>
          </div>
          <span class="status-badge status-missing">No data yet</span>
        </div>
        <p class="today-empty">Today's puzzle files are not available yet. Check back after the daily scrape runs.</p>
      </section>
    `;
    }

    const statusBadge = todayPuzzle.complete
        ? '<span class="status-badge status-complete">Complete</span>'
        : '<span class="status-badge status-incomplete">Partial data</span>';

    const hashBlock = todayPuzzle.hash
        ? `
          <div class="hash-box">
            <span class="field-label">Puzzle Hash</span>
            <div class="hash-row">
              <code class="hash-value" id="today-hash">${escapeHtml(todayPuzzle.hash)}</code>
              <button type="button" class="copy-btn" data-copy-target="today-hash">Copy</button>
            </div>
          </div>
        `
        : `
          <div class="hash-box">
            <span class="field-label">Puzzle Hash</span>
            <span class="missing-value">Unavailable</span>
          </div>
        `;

    let cardsBlock = '';
    if (
        todayPuzzle.criteria &&
        todayPuzzle.verifiers &&
        todayPuzzle.criteria.length > 0 &&
        todayPuzzle.criteria.length === todayPuzzle.verifiers.length
    ) {
        const pairs = todayPuzzle.criteria.map((criterion, index) => {
            const letter = String.fromCharCode(65 + index);
            const verifier = todayPuzzle.verifiers[index];
            return `
              <div class="verifier-card">
                <span class="slot-letter">${escapeHtml(letter)}</span>
                <div class="verifier-values">
                  <div><span class="mini-label">Criteria</span> <strong>${escapeHtml(criterion)}</strong></div>
                  <div><span class="mini-label">Verifier</span> <strong>${escapeHtml(verifier)}</strong></div>
                </div>
              </div>
            `;
        });
        cardsBlock = `
          <div class="today-block">
            <span class="field-label">Criteria &amp; Verifiers</span>
            <div class="verifier-grid">${pairs.join('')}</div>
          </div>
        `;
    } else {
        const criteriaText = todayPuzzle.raw.criteria
            ? `<code>${escapeHtml(todayPuzzle.raw.criteria)}</code>`
            : '<span class="missing-value">Unavailable</span>';
        const verifiersText = todayPuzzle.raw.verifiers
            ? `<code>${escapeHtml(todayPuzzle.raw.verifiers)}</code>`
            : '<span class="missing-value">Unavailable</span>';
        cardsBlock = `
          <div class="today-block today-fallback-grid">
            <div>
              <span class="field-label">Criteria</span>
              <div class="raw-value">${criteriaText}</div>
            </div>
            <div>
              <span class="field-label">Verifiers</span>
              <div class="raw-value">${verifiersText}</div>
            </div>
          </div>
        `;
    }

    let scoreValueHtml = '<span class="missing-value">Unavailable</span>';
    if (todayPuzzle.score && todayPuzzle.score.length === 2) {
        const [rounds, questions] = todayPuzzle.score;
        const roundsLabel = rounds === '1' ? 'round' : 'rounds';
        const questionsLabel = questions === '1' ? 'question' : 'questions';
        scoreValueHtml = `<strong>${escapeHtml(rounds)}</strong> ${roundsLabel} &middot; <strong>${escapeHtml(questions)}</strong> ${questionsLabel}`;
    } else if (todayPuzzle.raw.score) {
        scoreValueHtml = `<code>${escapeHtml(todayPuzzle.raw.score)}</code>`;
    }

    let solutionBodyHtml = '<span class="missing-value">Unavailable</span>';
    if (todayPuzzle.solution && todayPuzzle.solution.length === 3) {
        const shapes = [
            { symbol: '▲', name: 'Blue triangle', cls: 'digit-triangle' },
            { symbol: '■', name: 'Yellow square', cls: 'digit-square' },
            { symbol: '●', name: 'Purple circle', cls: 'digit-circle' },
        ];
        solutionBodyHtml = `
          <div class="solution-digits" aria-label="Solution code ${escapeHtml(todayPuzzle.solution.join(''))}">
            ${todayPuzzle.solution
                .map(
                    (digit, index) => `
                  <span class="solution-digit ${shapes[index].cls}" title="${shapes[index].name}">
                    <span class="digit-shape" aria-hidden="true">${shapes[index].symbol}</span>
                    <span>${escapeHtml(digit)}</span>
                  </span>
                `
                )
                .join('')}
          </div>
        `;
    } else if (todayPuzzle.raw.solution) {
        solutionBodyHtml = `<code>${escapeHtml(todayPuzzle.raw.solution)}</code>`;
    }

    const endpointLinks = REQUIRED_ENDPOINTS.map((endpoint) => {
        const isPresent = todayPuzzle.raw[endpoint] !== null;
        if (isPresent) {
            return `<a class="endpoint-link" href="/today/${endpoint}">${endpoint}</a>`;
        }
        return `<span class="endpoint-link missing" title="Missing or empty">${endpoint}</span>`;
    }).join('');

    return `
      <section class="today-card" aria-labelledby="today-heading">
        <div class="today-header">
          <div>
            <h2 id="today-heading">Today's Puzzle</h2>
            <p class="today-date">${formattedDate}</p>
          </div>
          ${statusBadge}
        </div>
        <div class="today-top-row">
          ${hashBlock}
          <div class="score-box">
            <span class="field-label">Machine Score</span>
            <div class="score-value">${scoreValueHtml}</div>
          </div>
        </div>
        ${cardsBlock}
        <div class="today-footer-row">
          <details class="spoiler">
            <summary class="spoiler-summary">Reveal solution</summary>
            <div class="spoiler-content">${solutionBodyHtml}</div>
          </details>
          <div class="endpoint-links" aria-label="Raw endpoints">
            <span class="endpoint-links-label">Raw files:</span>
            ${endpointLinks}
          </div>
        </div>
      </section>
    `;
};

const renderDayCell = (year, month, day) => {
    const dateKey = `${year}-${pad2(month)}-${pad2(day)}`;
    const record = dayRecords.get(dateKey);
    const label = String(day);
    const isToday = dateKey === TODAY_DATE;
    const todayClass = isToday ? ' today' : '';

    if (record && record.available) {
        return `<a class="day available${todayClass}" href="/${record.href}" title="${dateKey}${isToday ? ' (today)' : ''}">${label}</a>`;
    }

    return `<span class="day unavailable${todayClass}" title="${dateKey}${isToday ? ' (today)' : ''}: no complete data">${label}</span>`;
};

const renderMonth = ({ year, month }) => {
    const monthTitle = formatMonthTitle({ year, month });
    const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const daysInMonth = getDaysInMonth(year, month);

    const dayCells = [];
    for (let index = 0; index < firstWeekday; index += 1) {
        dayCells.push('<span class="day empty"></span>');
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
        dayCells.push(renderDayCell(year, month, day));
    }

    return `
      <section class="month">
        <h2>${monthTitle}</h2>
        <div class="weekdays">${weekdays
            .map((weekday) => `<span class="weekday">${weekday}</span>`)
            .join('')}</div>
        <div class="days">${dayCells.join('')}</div>
      </section>
    `;
};

const renderEmptyMonthGroup = (months) => {
    const firstMonth = months[0];
    const lastMonth = months[months.length - 1];
    const rangeLabel =
        months.length === 1
            ? formatMonthTitle(firstMonth)
            : `${formatMonthTitle(firstMonth)} – ${formatMonthTitle(lastMonth)}`;
    const totalDays = months.reduce(
        (sum, entry) => sum + getDaysInMonth(entry.year, entry.month),
        0
    );
    const durationLabel = formatMonthDuration(months.length);
    const detailParts = [];
    if (months.length >= 12) {
        detailParts.push(`${months.length} months`);
    }
    detailParts.push(`${totalDays} ${totalDays === 1 ? 'day' : 'days'}`);
    const toggleLabel =
        months.length === 1
            ? 'Show empty month'
            : `Show ${months.length} empty months`;

    return `
      <details class="month-gap">
        <summary class="month-gap-summary">
          <div class="month-gap-info">
            <span class="month-gap-duration">${durationLabel} without scrapes</span>
            <span class="month-gap-range">${rangeLabel} (${detailParts.join(' · ')})</span>
          </div>
          <span class="month-gap-toggle">${toggleLabel}</span>
        </summary>
        <div class="month-gap-months">
          ${months.map(renderMonth).join('')}
        </div>
      </details>
    `;
};

const renderCalendarItem = (item) =>
    item.type === 'gap' ? renderEmptyMonthGroup(item.months) : renderMonth(item);

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Daily Turing</title>
  <style>
    :root {
      color-scheme: dark light;
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: #0f172a;
      color: #e2e8f0;
    }
    main {
      max-width: 1080px;
      margin: 0 auto;
      padding: 2rem 1rem 3rem;
    }
    h1 {
      margin: 0 0 0.5rem;
      font-size: 1.9rem;
    }
    h2 {
      margin: 0;
    }
    p {
      margin: 0.25rem 0 1rem;
      color: #cbd5e1;
      line-height: 1.5;
    }
    .today-card {
      background: #111827;
      border: 1px solid #334155;
      border-radius: 0.9rem;
      padding: 1.25rem 1.35rem;
      margin: 1.25rem 0 2.25rem;
      display: flex;
      flex-direction: column;
      gap: 1.15rem;
    }
    .today-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 1rem;
      flex-wrap: wrap;
    }
    .today-header h2 {
      font-size: 1.3rem;
    }
    .today-date {
      margin: 0.2rem 0 0;
      color: #94a3b8;
      font-size: 0.92rem;
    }
    .status-badge {
      display: inline-flex;
      align-items: center;
      font-size: 0.8rem;
      font-weight: 600;
      padding: 0.25rem 0.65rem;
      border-radius: 999px;
      border: 1px solid transparent;
    }
    .status-complete {
      background: rgba(34, 197, 94, 0.14);
      color: #86efac;
      border-color: rgba(34, 197, 94, 0.35);
    }
    .status-incomplete {
      background: rgba(245, 158, 11, 0.14);
      color: #fcd34d;
      border-color: rgba(245, 158, 11, 0.35);
    }
    .status-missing {
      background: rgba(148, 163, 184, 0.14);
      color: #cbd5e1;
      border-color: rgba(148, 163, 184, 0.35);
    }
    .today-empty {
      margin: 0;
      color: #94a3b8;
    }
    .field-label {
      display: block;
      font-size: 0.78rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #94a3b8;
      margin-bottom: 0.45rem;
    }
    .today-top-row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 1rem;
    }
    .hash-box,
    .score-box {
      background: #0f172a;
      border: 1px solid #1e293b;
      border-radius: 0.65rem;
      padding: 0.85rem 1rem;
    }
    .hash-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      flex-wrap: wrap;
    }
    .hash-value {
      font-size: 1.35rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: #f8fafc;
    }
    .copy-btn {
      background: #1e293b;
      color: #e2e8f0;
      border: 1px solid #334155;
      border-radius: 0.45rem;
      padding: 0.3rem 0.65rem;
      font-size: 0.82rem;
      cursor: pointer;
    }
    .copy-btn:hover {
      background: #334155;
      border-color: #64748b;
    }
    .score-value {
      font-size: 1.05rem;
      color: #e2e8f0;
    }
    .missing-value {
      color: #94a3b8;
      font-style: italic;
    }
    .verifier-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 0.65rem;
    }
    .verifier-card {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      background: #0f172a;
      border: 1px solid #1e293b;
      border-radius: 0.65rem;
      padding: 0.7rem 0.85rem;
    }
    .slot-letter {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 2rem;
      height: 2rem;
      border-radius: 0.45rem;
      background: #1e293b;
      border: 1px solid #334155;
      font-weight: 700;
      color: #f8fafc;
      flex-shrink: 0;
    }
    .verifier-values {
      display: flex;
      flex-direction: column;
      gap: 0.15rem;
      font-size: 0.92rem;
    }
    .mini-label {
      color: #94a3b8;
      font-size: 0.8rem;
      margin-right: 0.25rem;
    }
    .today-fallback-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 1rem;
    }
    .raw-value {
      background: #0f172a;
      border: 1px solid #1e293b;
      border-radius: 0.65rem;
      padding: 0.75rem 0.9rem;
      overflow-x: auto;
    }
    .today-footer-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      flex-wrap: wrap;
      padding-top: 0.35rem;
      border-top: 1px solid #1e293b;
    }
    .spoiler {
      display: inline-flex;
      flex-direction: column;
      gap: 0.6rem;
    }
    .spoiler-summary {
      list-style: none;
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      cursor: pointer;
      background: #1e293b;
      color: #e2e8f0;
      border: 1px solid #334155;
      border-radius: 0.5rem;
      padding: 0.4rem 0.8rem;
      font-size: 0.9rem;
      font-weight: 600;
      width: fit-content;
    }
    .spoiler-summary::-webkit-details-marker {
      display: none;
    }
    .spoiler-summary:hover {
      background: #334155;
      border-color: #64748b;
    }
    .solution-digits {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
    }
    .solution-digit {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.35rem 0.7rem;
      border-radius: 0.5rem;
      background: #0f172a;
      border: 1px solid #334155;
      font-weight: 700;
      font-size: 1.05rem;
    }
    .digit-triangle .digit-shape {
      color: #60a5fa;
    }
    .digit-square .digit-shape {
      color: #facc15;
    }
    .digit-circle .digit-shape {
      color: #c084fc;
    }
    .endpoint-links {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      flex-wrap: wrap;
    }
    .endpoint-links-label {
      color: #94a3b8;
      font-size: 0.85rem;
      margin-right: 0.15rem;
    }
    .endpoint-link {
      font-size: 0.82rem;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      color: #cbd5e1;
      text-decoration: none;
      background: #0f172a;
      border: 1px solid #334155;
      border-radius: 0.4rem;
      padding: 0.22rem 0.5rem;
    }
    .endpoint-link:hover {
      background: #1e293b;
      color: #f8fafc;
      border-color: #64748b;
    }
    .endpoint-link.missing {
      opacity: 0.45;
      cursor: default;
    }
    .section-heading {
      font-size: 1.35rem;
      margin: 0 0 0.4rem;
    }
    .legend {
      display: flex;
      gap: 1rem;
      flex-wrap: wrap;
      margin: 1rem 0 1.5rem;
      color: #cbd5e1;
      font-size: 0.95rem;
    }
    .legend-item {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
    }
    .swatch {
      width: 0.95rem;
      height: 0.95rem;
      border-radius: 0.25rem;
      border: 1px solid #475569;
    }
    .swatch.available {
      background: #e2e8f0;
    }
    .swatch.unavailable {
      background: #334155;
      opacity: 0.45;
    }
    .swatch.today {
      background: #e2e8f0;
      box-shadow: 0 0 0 2px #38bdf8;
    }
    .calendar {
      display: grid;
      gap: 1.25rem;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    }
    .month {
      background: #111827;
      border: 1px solid #334155;
      border-radius: 0.75rem;
      padding: 1rem;
    }
    .month h2 {
      margin: 0 0 0.75rem;
      font-size: 1.05rem;
    }
    .weekdays,
    .days {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 0.35rem;
    }
    .weekday {
      text-align: center;
      font-size: 0.78rem;
      color: #94a3b8;
      padding-bottom: 0.2rem;
    }
    .day {
      display: inline-flex;
      justify-content: center;
      align-items: center;
      min-height: 2.2rem;
      border-radius: 0.45rem;
      font-size: 0.92rem;
    }
    .day.available {
      background: #e2e8f0;
      color: #0f172a;
      text-decoration: none;
      font-weight: 600;
      border: 1px solid transparent;
    }
    .day.available:hover {
      background: #f8fafc;
    }
    .day.unavailable {
      background: #334155;
      color: #94a3b8;
      opacity: 0.45;
      border: 1px solid #475569;
    }
    .day.today {
      box-shadow: 0 0 0 2px #38bdf8;
    }
    .day.empty {
      visibility: hidden;
    }
    .month-gap {
      grid-column: 1 / -1;
      background: #111827;
      border: 1px dashed #475569;
      border-radius: 0.75rem;
      padding: 0.9rem 1rem;
    }
    .month-gap-summary {
      list-style: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      flex-wrap: wrap;
      cursor: pointer;
    }
    .month-gap-summary::-webkit-details-marker {
      display: none;
    }
    .month-gap-info {
      display: flex;
      flex-direction: column;
      gap: 0.2rem;
    }
    .month-gap-duration {
      font-weight: 600;
      color: #e2e8f0;
      font-size: 1rem;
    }
    .month-gap-range {
      color: #94a3b8;
      font-size: 0.9rem;
    }
    .month-gap-toggle {
      color: #cbd5e1;
      font-size: 0.85rem;
      border: 1px solid #334155;
      border-radius: 0.45rem;
      padding: 0.3rem 0.65rem;
      background: #0f172a;
    }
    .month-gap-summary:hover .month-gap-toggle {
      border-color: #64748b;
    }
    .month-gap[open] .month-gap-summary {
      margin-bottom: 1rem;
    }
    .month-gap-months {
      display: grid;
      gap: 1.25rem;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    }
  </style>
</head>
<body>
  <main>
    <h1>Daily Turing</h1>
    <p>Today's Turing Machine puzzle details and full archive calendar.</p>
    ${renderTodaySection()}
    <h2 class="section-heading">Archive Calendar</h2>
    <p>Days with complete data are shown normally and are clickable. Gray days have missing data or 0-byte files.</p>
    <p>A day is considered complete only when all endpoints (<code>criteria</code>, <code>solution</code>, <code>verifiers</code>, <code>hash</code>, <code>score</code>) are non-empty.</p>
    <div class="legend">
      <span class="legend-item"><span class="swatch available"></span> Complete data</span>
      <span class="legend-item"><span class="swatch unavailable"></span> Missing or incomplete data</span>
      <span class="legend-item"><span class="swatch today"></span> Today</span>
    </div>
    <div class="calendar">
      ${calendarItems.map(renderCalendarItem).join('')}
    </div>
  </main>
  <script>
    document.querySelectorAll('[data-copy-target]').forEach((button) => {
      button.addEventListener('click', async () => {
        const target = document.getElementById(button.dataset.copyTarget);
        if (!target || !navigator.clipboard) {
          return;
        }
        try {
          await navigator.clipboard.writeText(target.textContent.trim());
          const original = button.textContent;
          button.textContent = 'Copied';
          setTimeout(() => {
            button.textContent = original;
          }, 1500);
        } catch {
          // Ignore clipboard permission errors
        }
      });
    });
  </script>
</body>
</html>
`;

fs.writeFileSync(OUTPUT_FILE, html);
console.log(`Generated ${OUTPUT_FILE} for ${monthSequence.length} month(s).`);
