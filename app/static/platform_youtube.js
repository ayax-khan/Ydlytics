// YouTube Platform page logic
let platformData = [];

// Populate countries
(async function initPlatform() {
  try {
    const res = await fetch('/api/countries');
    const { countries } = await res.json();
    const countrySel = document.getElementById('filterCountry');
    Object.entries(countries).forEach(([code, name]) => {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = `${name} (${code})`;
      countrySel.appendChild(opt);
    });
  } catch {}
  bindCategoryMultiselect();
  document.getElementById('applyFilters').addEventListener('click', applyFilters);
  // Initial load
  applyFilters();
})();

function bindCategoryMultiselect() {
  const toggle = document.getElementById('categoryToggle');
  const menu = document.getElementById('categoryMenu');
  toggle.addEventListener('click', () => {
    menu.hidden = !menu.hidden;
  });
  document.addEventListener('click', (e) => {
    if (!menu.contains(e.target) && !toggle.contains(e.target)) menu.hidden = true;
  });
  menu.querySelectorAll('input[type=checkbox]').forEach(cb => {
    cb.addEventListener('change', updateCategoryToggleLabel);
  });
  updateCategoryToggleLabel();
}

function updateCategoryToggleLabel() {
  const checked = Array.from(document.querySelectorAll('#categoryMenu input:checked'));
  const toggle = document.getElementById('categoryToggle');
  if (!toggle) return;
  if (checked.length === 0) toggle.textContent = 'Select categories';
  else if (checked.length === 1) toggle.textContent = checked[0].value;
  else toggle.textContent = `${checked.length} selected`;
}

async function applyFilters() {
  hidePlatformError();
  const country = document.getElementById('filterCountry').value;
  const orderBy = document.getElementById('filterOrder').value;
  const type = document.getElementById('filterType').value;
  const limit = parseInt(document.getElementById('filterLength').value || '100', 10);
  const cats = Array.from(document.querySelectorAll('#categoryMenu input:checked')).map(i => i.value);

  try {
    const params = new URLSearchParams({ country, orderBy, type, limit: String(limit) });
    if (cats.length) params.set('categories', cats.join(','));
    const res = await fetch(`/api/platform/youtube/top?${params.toString()}`);
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`API error ${res.status}: ${txt}`);
    }
    const data = await res.json();
    platformData = data.items || [];
    const filtered = platformData; // already filtered server-side
    renderMatrix(filtered);
    ensureLength(limit);
  } catch (e) {
    console.error('Failed to load platform data', e);
    showPlatformError('Failed to load results. Please try different filters or later.');
    renderMatrix([]);
  }
}

function showPlatformError(msg) {
  const el = document.getElementById('platformError');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
}
function hidePlatformError() {
  const el = document.getElementById('platformError');
  if (!el) return;
  el.hidden = true;
}

function renderMatrix(items) {
  const tbody = document.getElementById('platformMatrixBody');
  tbody.innerHTML = '';
  items.forEach((ch, idx) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${idx + 1}</td>
      <td>
        <div style="display:flex;align-items:center;gap:10px;">
          <img src="${ch.thumbnailUrl || ''}" alt="thumb" style="width:36px;height:36px;border-radius:50%;object-fit:cover;"/>
          <a href="https://www.youtube.com/channel/${ch.channelId}" target="_blank" rel="noopener">${ch.title || ''}</a>
        </div>
      </td>
      <td data-v="${ch.subscribers || 0}">${formatNum(ch.subscribers)}</td>
      <td data-v="${ch.videos || 0}">${formatNum(ch.videos)}</td>
      <td data-v="${ch.views || 0}">${formatNum(ch.views)}</td>
      <td>${ch.country || ''}</td>
    `;
    tbody.appendChild(tr);
  });
  bindMatrixSorting();
}

function ensureLength(limit) {
  const rows = document.querySelectorAll('#platformMatrixBody tr');
  const diff = limit - rows.length;
  const table = document.getElementById('platformMatrix');
  if (diff > 0) {
    // Show a note row indicating limited data
    const note = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 6;
    td.style.color = 'var(--text-secondary)';
    td.textContent = `Showing ${rows.length} of ${limit} requested (limited by available data).`;
    note.appendChild(td);
    table.querySelector('tbody').appendChild(note);
  }
}

function bindMatrixSorting() {
  const table = document.getElementById('platformMatrix');
  const headers = table.querySelectorAll('th.sortable');
  headers.forEach(th => {
    if (th._bound) return;
    th._bound = true;
    th.addEventListener('click', () => {
      const key = th.dataset.sort;
      const rows = Array.from(table.querySelector('tbody').children);
      const asc = !th.classList.contains('asc');
      headers.forEach(h => h.classList.remove('asc', 'desc'));
      th.classList.add(asc ? 'asc' : 'desc');
      const colIdx = key === 'subscribers' ? 2 : key === 'videos' ? 3 : 4;
      rows.sort((a, b) => {
        const va = parseInt(a.children[colIdx].dataset.v || '0', 10);
        const vb = parseInt(b.children[colIdx].dataset.v || '0', 10);
        return asc ? va - vb : vb - va;
      });
      const tbody = table.querySelector('tbody');
      rows.forEach(r => tbody.appendChild(r));
      // Re-number
      Array.from(tbody.children).forEach((r, i) => r.children[0].textContent = String(i+1));
    });
  });
}

function formatNum(n) {
  if (n == null) return '-';
  const num = Number(n);
  if (num >= 1_000_000_000) return (num/1_000_000_000).toFixed(1) + 'B';
  if (num >= 1_000_000) return (num/1_000_000).toFixed(1) + 'M';
  if (num >= 1_000) return (num/1_000).toFixed(1) + 'K';
  return String(num);
}
