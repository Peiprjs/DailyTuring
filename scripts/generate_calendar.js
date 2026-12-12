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
            basePath: `archive/${entry.name}`,
            directoryPath,
            href: `archive/${entry.name}/criteria`,
            isToday: false,
        });
    }
}

if (fs.existsSync(TODAY_DIR) && fs.statSync(TODAY_DIR).isDirectory()) {
    registerRecord(TODAY_DATE, {
        available: hasCompleteData(TODAY_DIR),
        basePath: 'today',
        directoryPath: TODAY_DIR,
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

const loadPuzzleData = (directoryPath, basePath) => {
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
        basePath,
        raw,
        hash: raw.hash,
        criteria: parseJsonArray(raw.criteria),
        verifiers: parseJsonArray(raw.verifiers),
        solution: parseJsonArray(raw.solution),
        score: parseJsonArray(raw.score),
    };
};

const puzzlesByDate = {};
for (const [dateKey, record] of dayRecords.entries()) {
    if (!record.available && dateKey !== TODAY_DATE) {
        continue;
    }

    const puzzle = loadPuzzleData(record.directoryPath, record.basePath);
    if (puzzle) {
        puzzlesByDate[dateKey] = {
            date: dateKey,
            isToday: dateKey === TODAY_DATE,
            ...puzzle,
        };
    }
}

const selectableDates = Array.from(
    new Set([TODAY_DATE, ...Object.keys(puzzlesByDate)])
).sort((a, b) => b.localeCompare(a));

const todayPuzzle = puzzlesByDate[TODAY_DATE] || null;

const renderPuzzleBody = (puzzle) => {
    if (!puzzle) {
        return `<p class="today-empty">Puzzle files are not available for this day yet. Check back after the daily scrape runs.</p>`;
    }

    const hashBlock = puzzle.hash
        ? `
          <div class="hash-box">
            <span class="field-label">Puzzle Hash</span>
            <div class="hash-row">
              <code class="hash-value" id="puzzle-hash">${escapeHtml(puzzle.hash)}</code>
              <button type="button" class="copy-btn" data-copy-target="puzzle-hash">Copy</button>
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
        puzzle.criteria &&
        puzzle.verifiers &&
        puzzle.criteria.length > 0 &&
        puzzle.criteria.length === puzzle.verifiers.length
    ) {
        const pairs = puzzle.criteria.map((criterion, index) => {
            const letter = String.fromCharCode(65 + index);
            const verifier = puzzle.verifiers[index];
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
        const criteriaText = puzzle.raw.criteria
            ? `<code>${escapeHtml(puzzle.raw.criteria)}</code>`
            : '<span class="missing-value">Unavailable</span>';
        const verifiersText = puzzle.raw.verifiers
            ? `<code>${escapeHtml(puzzle.raw.verifiers)}</code>`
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
    if (puzzle.score && puzzle.score.length === 2) {
        const [rounds, questions] = puzzle.score;
        const roundsLabel = rounds === '1' ? 'round' : 'rounds';
        const questionsLabel = questions === '1' ? 'question' : 'questions';
        scoreValueHtml = `<strong>${escapeHtml(rounds)}</strong> ${roundsLabel} &middot; <strong>${escapeHtml(questions)}</strong> ${questionsLabel}`;
    } else if (puzzle.raw.score) {
        scoreValueHtml = `<code>${escapeHtml(puzzle.raw.score)}</code>`;
    }

    let solutionBodyHtml = '<span class="missing-value">Unavailable</span>';
    if (puzzle.solution && puzzle.solution.length === 3) {
        const shapes = [
            { symbol: '▲', name: 'Blue triangle', cls: 'digit-triangle' },
            { symbol: '■', name: 'Yellow square', cls: 'digit-square' },
            { symbol: '●', name: 'Purple circle', cls: 'digit-circle' },
        ];
        solutionBodyHtml = `
          <div class="solution-digits" aria-label="Solution code ${escapeHtml(puzzle.solution.join(''))}">
            ${puzzle.solution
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
    } else if (puzzle.raw.solution) {
        solutionBodyHtml = `<code>${escapeHtml(puzzle.raw.solution)}</code>`;
    }

    let verifyBlock = '';
    if (puzzle.solution && puzzle.solution.length === 3) {
        const shapes = [
            { symbol: '▲', name: 'Blue triangle', cls: 'digit-triangle' },
            { symbol: '■', name: 'Yellow square', cls: 'digit-square' },
            { symbol: '●', name: 'Purple circle', cls: 'digit-circle' },
        ];
        verifyBlock = `
          <div class="verify-box">
            <span class="field-label">Verify Your Answer</span>
            <form class="verify-form" data-verify-form data-date="${escapeHtml(puzzle.date)}" novalidate>
              <div class="verify-inputs">
                ${shapes
                    .map(
                        (shape, index) => `
                      <label class="verify-digit ${shape.cls}" title="${shape.name} (1-5)">
                        <span class="digit-shape" aria-hidden="true">${shape.symbol}</span>
                        <input
                          type="text"
                          inputmode="numeric"
                          pattern="[1-5]"
                          maxlength="1"
                          autocomplete="off"
                          aria-label="${shape.name} digit"
                          data-verify-index="${index}"
                        />
                      </label>
                    `
                    )
                    .join('')}
              </div>
              <button type="submit" class="verify-btn">Verify</button>
              <span class="verify-feedback" data-verify-feedback aria-live="polite"></span>
            </form>
          </div>
        `;
    }

    const endpointLinks = REQUIRED_ENDPOINTS.map((endpoint) => {
        const isPresent = puzzle.raw[endpoint] !== null;
        if (isPresent) {
            return `<a class="endpoint-link" href="/${escapeHtml(puzzle.basePath)}/${endpoint}">${endpoint}</a>`;
        }
        return `<span class="endpoint-link missing" title="Missing or empty">${endpoint}</span>`;
    }).join('');

    return `
        <div class="today-top-row">
          ${hashBlock}
          <div class="score-box">
            <span class="field-label">Machine Score</span>
            <div class="score-value">${scoreValueHtml}</div>
          </div>
        </div>
        ${cardsBlock}
        ${verifyBlock}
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
    `;
};

const renderPuzzleViewer = () => {
    const formattedDate = escapeHtml(TODAY_DATE);
    const statusClass = !todayPuzzle
        ? 'status-missing'
        : todayPuzzle.complete
            ? 'status-complete'
            : 'status-incomplete';
    const statusText = !todayPuzzle
        ? 'No data yet'
        : todayPuzzle.complete
            ? 'Complete'
            : 'Partial data';

    const dateOptions = selectableDates
        .map((dateKey) => {
            const label = dateKey === TODAY_DATE ? `${dateKey} (Today)` : dateKey;
            const selected = dateKey === TODAY_DATE ? ' selected' : '';
            return `<option value="${escapeHtml(dateKey)}"${selected}>${escapeHtml(label)}</option>`;
        })
        .join('');

    const hasPreviousDay = selectableDates.length > 1;

    return `
      <section class="today-card" id="puzzle-viewer" aria-labelledby="puzzle-heading">
        <div class="today-header">
          <div>
            <h2 id="puzzle-heading">Today's Puzzle</h2>
            <p class="today-date" id="puzzle-date">${formattedDate}</p>
          </div>
          <div class="today-header-right">
            <div class="date-controls" aria-label="Select puzzle date">
              <button type="button" class="nav-btn" id="prev-day-btn" title="Previous available day" aria-label="Previous available day"${hasPreviousDay ? '' : ' disabled'}>&larr;</button>
              <select class="date-select" id="puzzle-date-select" aria-label="Choose a puzzle date">
                ${dateOptions}
              </select>
              <button type="button" class="nav-btn" id="next-day-btn" title="Next available day" aria-label="Next available day" disabled>&rarr;</button>
              <button type="button" class="today-btn" id="today-btn" hidden>Today</button>
            </div>
            <span class="status-badge ${statusClass}" id="puzzle-status">${statusText}</span>
          </div>
        </div>
        <div class="puzzle-body" id="puzzle-body">
          ${renderPuzzleBody(todayPuzzle)}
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
    const selectedClass = isToday ? ' selected' : '';

    if (record && record.available) {
        return `<a class="day available${todayClass}${selectedClass}" href="#${dateKey}" data-date="${dateKey}" title="${dateKey}${isToday ? ' (today)' : ''}">${label}</a>`;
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

const serializeJsonForScript = (value) =>
    JSON.stringify(value)
        .replace(/</g, '\\u003c')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');

const embeddedPuzzlePayload = serializeJsonForScript({
    todayDate: TODAY_DATE,
    selectableDates,
    puzzlesByDate,
    endpoints: REQUIRED_ENDPOINTS,
});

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
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      flex-wrap: wrap;
    }
    .today-header h2 {
      font-size: 1.3rem;
    }
    .today-header-right {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      flex-wrap: wrap;
    }
    .date-controls {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      flex-wrap: wrap;
    }
    .nav-btn,
    .today-btn,
    .date-select {
      background: #0f172a;
      color: #e2e8f0;
      border: 1px solid #334155;
      border-radius: 0.45rem;
      font-size: 0.85rem;
      height: 2rem;
    }
    .nav-btn,
    .today-btn {
      padding: 0 0.6rem;
      cursor: pointer;
      font-weight: 600;
    }
    .nav-btn:hover:not(:disabled),
    .today-btn:hover,
    .date-select:hover {
      background: #1e293b;
      border-color: #64748b;
    }
    .nav-btn:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
    .today-btn {
      color: #38bdf8;
      border-color: rgba(56, 189, 248, 0.45);
    }
    .date-select {
      padding: 0 0.55rem;
      font-family: inherit;
      cursor: pointer;
    }
    .puzzle-body {
      display: flex;
      flex-direction: column;
      gap: 1.15rem;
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
    .verify-box {
      background: #0f172a;
      border: 1px solid #1e293b;
      border-radius: 0.65rem;
      padding: 0.85rem 1rem;
    }
    .verify-form {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      flex-wrap: wrap;
    }
    .verify-inputs {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
    }
    .verify-digit {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.3rem 0.55rem;
      border-radius: 0.5rem;
      background: #111827;
      border: 1px solid #334155;
    }
    .verify-digit:focus-within {
      border-color: #38bdf8;
    }
    .verify-digit input {
      width: 1.65rem;
      border: none;
      background: transparent;
      color: #f8fafc;
      font-size: 1.05rem;
      font-weight: 700;
      text-align: center;
      outline: none;
      font-family: inherit;
    }
    .verify-btn {
      background: #38bdf8;
      color: #0f172a;
      border: 1px solid #38bdf8;
      border-radius: 0.5rem;
      padding: 0.45rem 0.95rem;
      font-size: 0.9rem;
      font-weight: 700;
      cursor: pointer;
    }
    .verify-btn:hover {
      background: #7dd3fc;
      border-color: #7dd3fc;
    }
    .verify-feedback {
      font-size: 0.9rem;
      font-weight: 600;
    }
    .verify-feedback.is-correct {
      color: #86efac;
    }
    .verify-feedback.is-incorrect {
      color: #fca5a5;
    }
    .verify-feedback.is-error {
      color: #fcd34d;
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
    .swatch.selected {
      background: #38bdf8;
      border-color: #38bdf8;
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
    .day.available.selected {
      background: #38bdf8;
      color: #0f172a;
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
    <p>View today's Turing Machine puzzle or pick any previous day from the selector or archive calendar.</p>
    ${renderPuzzleViewer()}
    <h2 class="section-heading">Archive Calendar</h2>
    <p>Click any available day to load its puzzle in the top bar. Gray days have missing data or 0-byte files.</p>
    <p>A day is considered complete only when all endpoints (<code>criteria</code>, <code>solution</code>, <code>verifiers</code>, <code>hash</code>, <code>score</code>) are non-empty.</p>
    <div class="legend">
      <span class="legend-item"><span class="swatch available"></span> Complete data</span>
      <span class="legend-item"><span class="swatch unavailable"></span> Missing or incomplete data</span>
      <span class="legend-item"><span class="swatch today"></span> Today</span>
      <span class="legend-item"><span class="swatch selected"></span> Selected</span>
    </div>
    <div class="calendar">
      ${calendarItems.map(renderCalendarItem).join('')}
    </div>
  </main>
  <script id="puzzle-data" type="application/json">${embeddedPuzzlePayload}</script>
  <script>
    (() => {
      const dataEl = document.getElementById('puzzle-data');
      if (!dataEl) {
        return;
      }

      const payload = JSON.parse(dataEl.textContent);
      const { todayDate, selectableDates, puzzlesByDate, endpoints } = payload;

      const viewerEl = document.getElementById('puzzle-viewer');
      const headingEl = document.getElementById('puzzle-heading');
      const dateEl = document.getElementById('puzzle-date');
      const statusEl = document.getElementById('puzzle-status');
      const bodyEl = document.getElementById('puzzle-body');
      const selectEl = document.getElementById('puzzle-date-select');
      const prevBtn = document.getElementById('prev-day-btn');
      const nextBtn = document.getElementById('next-day-btn');
      const todayBtn = document.getElementById('today-btn');

      const escapeHtml = (value) =>
        String(value)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');

      const renderPuzzleBodyHtml = (puzzle) => {
        if (!puzzle) {
          return '<p class="today-empty">Puzzle files are not available for this day yet. Check back after the daily scrape runs.</p>';
        }

        const hashBlock = puzzle.hash
          ? '<div class="hash-box">' +
              '<span class="field-label">Puzzle Hash</span>' +
              '<div class="hash-row">' +
                '<code class="hash-value" id="puzzle-hash">' + escapeHtml(puzzle.hash) + '</code>' +
                '<button type="button" class="copy-btn" data-copy-target="puzzle-hash">Copy</button>' +
              '</div>' +
            '</div>'
          : '<div class="hash-box">' +
              '<span class="field-label">Puzzle Hash</span>' +
              '<span class="missing-value">Unavailable</span>' +
            '</div>';

        let cardsBlock = '';
        if (
          Array.isArray(puzzle.criteria) &&
          Array.isArray(puzzle.verifiers) &&
          puzzle.criteria.length > 0 &&
          puzzle.criteria.length === puzzle.verifiers.length
        ) {
          const pairs = puzzle.criteria
            .map((criterion, index) => {
              const letter = String.fromCharCode(65 + index);
              const verifier = puzzle.verifiers[index];
              return (
                '<div class="verifier-card">' +
                  '<span class="slot-letter">' + escapeHtml(letter) + '</span>' +
                  '<div class="verifier-values">' +
                    '<div><span class="mini-label">Criteria</span> <strong>' + escapeHtml(criterion) + '</strong></div>' +
                    '<div><span class="mini-label">Verifier</span> <strong>' + escapeHtml(verifier) + '</strong></div>' +
                  '</div>' +
                '</div>'
              );
            })
            .join('');
          cardsBlock =
            '<div class="today-block">' +
              '<span class="field-label">Criteria &amp; Verifiers</span>' +
              '<div class="verifier-grid">' + pairs + '</div>' +
            '</div>';
        } else {
          const criteriaText = puzzle.raw && puzzle.raw.criteria
            ? '<code>' + escapeHtml(puzzle.raw.criteria) + '</code>'
            : '<span class="missing-value">Unavailable</span>';
          const verifiersText = puzzle.raw && puzzle.raw.verifiers
            ? '<code>' + escapeHtml(puzzle.raw.verifiers) + '</code>'
            : '<span class="missing-value">Unavailable</span>';
          cardsBlock =
            '<div class="today-block today-fallback-grid">' +
              '<div><span class="field-label">Criteria</span><div class="raw-value">' + criteriaText + '</div></div>' +
              '<div><span class="field-label">Verifiers</span><div class="raw-value">' + verifiersText + '</div></div>' +
            '</div>';
        }

        let scoreValueHtml = '<span class="missing-value">Unavailable</span>';
        if (Array.isArray(puzzle.score) && puzzle.score.length === 2) {
          const rounds = puzzle.score[0];
          const questions = puzzle.score[1];
          const roundsLabel = rounds === '1' ? 'round' : 'rounds';
          const questionsLabel = questions === '1' ? 'question' : 'questions';
          scoreValueHtml =
            '<strong>' + escapeHtml(rounds) + '</strong> ' + roundsLabel +
            ' &middot; <strong>' + escapeHtml(questions) + '</strong> ' + questionsLabel;
        } else if (puzzle.raw && puzzle.raw.score) {
          scoreValueHtml = '<code>' + escapeHtml(puzzle.raw.score) + '</code>';
        }

        let solutionBodyHtml = '<span class="missing-value">Unavailable</span>';
        if (Array.isArray(puzzle.solution) && puzzle.solution.length === 3) {
          const shapes = [
            { symbol: '▲', name: 'Blue triangle', cls: 'digit-triangle' },
            { symbol: '■', name: 'Yellow square', cls: 'digit-square' },
            { symbol: '●', name: 'Purple circle', cls: 'digit-circle' },
          ];
          solutionBodyHtml =
            '<div class="solution-digits" aria-label="Solution code ' + escapeHtml(puzzle.solution.join('')) + '">' +
              puzzle.solution
                .map((digit, index) => (
                  '<span class="solution-digit ' + shapes[index].cls + '" title="' + shapes[index].name + '">' +
                    '<span class="digit-shape" aria-hidden="true">' + shapes[index].symbol + '</span>' +
                    '<span>' + escapeHtml(digit) + '</span>' +
                  '</span>'
                ))
                .join('') +
            '</div>';
        } else if (puzzle.raw && puzzle.raw.solution) {
          solutionBodyHtml = '<code>' + escapeHtml(puzzle.raw.solution) + '</code>';
        }

        let verifyBlock = '';
        if (Array.isArray(puzzle.solution) && puzzle.solution.length === 3) {
          const shapes = [
            { symbol: '▲', name: 'Blue triangle', cls: 'digit-triangle' },
            { symbol: '■', name: 'Yellow square', cls: 'digit-square' },
            { symbol: '●', name: 'Purple circle', cls: 'digit-circle' },
          ];
          verifyBlock =
            '<div class="verify-box">' +
              '<span class="field-label">Verify Your Answer</span>' +
              '<form class="verify-form" data-verify-form data-date="' + escapeHtml(puzzle.date) + '" novalidate>' +
                '<div class="verify-inputs">' +
                  shapes
                    .map((shape, index) => (
                      '<label class="verify-digit ' + shape.cls + '" title="' + shape.name + ' (1-5)">' +
                        '<span class="digit-shape" aria-hidden="true">' + shape.symbol + '</span>' +
                        '<input type="text" inputmode="numeric" pattern="[1-5]" maxlength="1" autocomplete="off" aria-label="' + shape.name + ' digit" data-verify-index="' + index + '" />' +
                      '</label>'
                    ))
                    .join('') +
                '</div>' +
                '<button type="submit" class="verify-btn">Verify</button>' +
                '<span class="verify-feedback" data-verify-feedback aria-live="polite"></span>' +
              '</form>' +
            '</div>';
        }

        const endpointLinks = endpoints
          .map((endpoint) => {
            const isPresent = puzzle.raw && puzzle.raw[endpoint] !== null;
            if (isPresent) {
              return '<a class="endpoint-link" href="/' + escapeHtml(puzzle.basePath) + '/' + endpoint + '">' + endpoint + '</a>';
            }
            return '<span class="endpoint-link missing" title="Missing or empty">' + endpoint + '</span>';
          })
          .join('');

        return (
          '<div class="today-top-row">' +
            hashBlock +
            '<div class="score-box">' +
              '<span class="field-label">Machine Score</span>' +
              '<div class="score-value">' + scoreValueHtml + '</div>' +
            '</div>' +
          '</div>' +
          cardsBlock +
          verifyBlock +
          '<div class="today-footer-row">' +
            '<details class="spoiler">' +
              '<summary class="spoiler-summary">Reveal solution</summary>' +
              '<div class="spoiler-content">' + solutionBodyHtml + '</div>' +
            '</details>' +
            '<div class="endpoint-links" aria-label="Raw endpoints">' +
              '<span class="endpoint-links-label">Raw files:</span>' +
              endpointLinks +
            '</div>' +
          '</div>'
        );
      };

      const selectDate = (dateKey, options = {}) => {
        const index = selectableDates.indexOf(dateKey);
        if (index === -1) {
          return;
        }

        const puzzle = puzzlesByDate[dateKey] || null;
        const isToday = dateKey === todayDate;

        headingEl.textContent = isToday ? "Today's Puzzle" : 'Archived Puzzle';
        dateEl.textContent = dateKey;

        statusEl.className = 'status-badge ' + (
          !puzzle ? 'status-missing' : puzzle.complete ? 'status-complete' : 'status-incomplete'
        );
        statusEl.textContent = !puzzle ? 'No data yet' : puzzle.complete ? 'Complete' : 'Partial data';

        bodyEl.innerHTML = renderPuzzleBodyHtml(puzzle);
        selectEl.value = dateKey;

        // selectableDates is sorted newest-first, so older day is index + 1 and newer day is index - 1
        prevBtn.disabled = index >= selectableDates.length - 1;
        nextBtn.disabled = index <= 0;
        todayBtn.hidden = isToday;

        document.querySelectorAll('.day.available.selected').forEach((el) => {
          el.classList.remove('selected');
        });
        const matchingDayEl = document.querySelector('.day.available[data-date="' + dateKey + '"]');
        if (matchingDayEl) {
          matchingDayEl.classList.add('selected');
        }

        if (options.updateHash) {
          const desiredHash = isToday ? '' : '#' + dateKey;
          if (window.location.hash !== desiredHash) {
            if (desiredHash) {
              history.replaceState(null, '', desiredHash);
            } else {
              history.replaceState(null, '', window.location.pathname + window.location.search);
            }
          }
        }

        if (options.scrollToViewer && viewerEl) {
          viewerEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      };

      selectEl.addEventListener('change', () => {
        selectDate(selectEl.value, { updateHash: true });
      });

      prevBtn.addEventListener('click', () => {
        const currentIndex = selectableDates.indexOf(selectEl.value);
        if (currentIndex >= 0 && currentIndex < selectableDates.length - 1) {
          selectDate(selectableDates[currentIndex + 1], { updateHash: true });
        }
      });

      nextBtn.addEventListener('click', () => {
        const currentIndex = selectableDates.indexOf(selectEl.value);
        if (currentIndex > 0) {
          selectDate(selectableDates[currentIndex - 1], { updateHash: true });
        }
      });

      todayBtn.addEventListener('click', () => {
        selectDate(todayDate, { updateHash: true });
      });

      document.addEventListener('click', async (event) => {
        const copyBtn = event.target.closest('[data-copy-target]');
        if (copyBtn) {
          const target = document.getElementById(copyBtn.dataset.copyTarget);
          if (!target || !navigator.clipboard) {
            return;
          }
          try {
            await navigator.clipboard.writeText(target.textContent.trim());
            const original = copyBtn.textContent;
            copyBtn.textContent = 'Copied';
            setTimeout(() => {
              copyBtn.textContent = original;
            }, 1500);
          } catch {
            // Ignore clipboard permission errors
          }
          return;
        }

        const dayLink = event.target.closest('.day.available[data-date]');
        if (dayLink) {
          event.preventDefault();
          selectDate(dayLink.dataset.date, { updateHash: true, scrollToViewer: true });
        }
      });

      document.addEventListener('input', (event) => {
        const input = event.target.closest('[data-verify-index]');
        if (!input) {
          return;
        }
        const form = input.closest('[data-verify-form]');
        const cleaned = input.value.replace(/[^1-5]/g, '').slice(0, 1);
        input.value = cleaned;

        if (form) {
          const feedback = form.querySelector('[data-verify-feedback]');
          if (feedback) {
            feedback.textContent = '';
            feedback.className = 'verify-feedback';
          }
          if (cleaned) {
            const nextIndex = Number(input.dataset.verifyIndex) + 1;
            const nextInput = form.querySelector('[data-verify-index="' + nextIndex + '"]');
            if (nextInput) {
              nextInput.focus();
              nextInput.select();
            }
          }
        }
      });

      document.addEventListener('keydown', (event) => {
        const input = event.target.closest('[data-verify-index]');
        if (!input || event.key !== 'Backspace' || input.value !== '') {
          return;
        }
        const form = input.closest('[data-verify-form]');
        const prevIndex = Number(input.dataset.verifyIndex) - 1;
        const prevInput = form && form.querySelector('[data-verify-index="' + prevIndex + '"]');
        if (prevInput) {
          prevInput.focus();
          prevInput.select();
        }
      });

      document.addEventListener('paste', (event) => {
        const input = event.target.closest('[data-verify-index]');
        if (!input) {
          return;
        }
        const pasted = (event.clipboardData || window.clipboardData).getData('text');
        const digits = pasted.replace(/[^1-5]/g, '').slice(0, 3);
        if (digits.length === 0) {
          return;
        }
        event.preventDefault();
        const form = input.closest('[data-verify-form]');
        if (!form) {
          return;
        }
        const inputs = Array.from(form.querySelectorAll('[data-verify-index]'));
        const start = digits.length === 3 ? 0 : Number(input.dataset.verifyIndex);
        for (let i = 0; i < digits.length && start + i < inputs.length; i += 1) {
          inputs[start + i].value = digits[i];
        }
        const focusIndex = Math.min(start + digits.length, inputs.length - 1);
        inputs[focusIndex].focus();
        const feedback = form.querySelector('[data-verify-feedback]');
        if (feedback) {
          feedback.textContent = '';
          feedback.className = 'verify-feedback';
        }
      });

      document.addEventListener('submit', (event) => {
        const form = event.target.closest('[data-verify-form]');
        if (!form) {
          return;
        }
        event.preventDefault();
        const dateKey = form.dataset.date;
        const puzzle = puzzlesByDate[dateKey];
        const feedback = form.querySelector('[data-verify-feedback]');
        if (!puzzle || !Array.isArray(puzzle.solution) || puzzle.solution.length !== 3 || !feedback) {
          return;
        }

        const guess = Array.from(form.querySelectorAll('[data-verify-index]')).map((el) => el.value.trim());
        if (guess.some((digit) => !/^[1-5]$/.test(digit))) {
          feedback.textContent = 'Enter 3 digits from 1 to 5.';
          feedback.className = 'verify-feedback is-error';
          return;
        }

        const isCorrect = guess.every((digit, index) => digit === String(puzzle.solution[index]));
        if (isCorrect) {
          feedback.textContent = 'Correct! You solved it.';
          feedback.className = 'verify-feedback is-correct';
        } else {
          feedback.textContent = 'Incorrect. Try again!';
          feedback.className = 'verify-feedback is-incorrect';
        }
      });

      const syncFromHash = () => {
        const hashDate = window.location.hash.replace(/^#/, '');
        if (hashDate && selectableDates.includes(hashDate)) {
          selectDate(hashDate, { updateHash: false });
        } else if (!hashDate) {
          selectDate(todayDate, { updateHash: false });
        }
      };

      window.addEventListener('hashchange', syncFromHash);
      if (window.location.hash) {
        syncFromHash();
      }
    })();
  </script>
</body>
</html>
`;

fs.writeFileSync(OUTPUT_FILE, html);
console.log(`Generated ${OUTPUT_FILE} for ${monthSequence.length} month(s).`);
