// Global state
let currentChannelData = null;
let currentCountry = null;
let charts = {};
let currentTab = 'statistics';
let statsCharts = {};
let currentAnalytics = null;
const fmt = new Intl.NumberFormat('en-US');

// Theme Toggle
const themeToggle = document.getElementById('themeToggle');
const html = document.documentElement;

const savedTheme = localStorage.getItem('theme') || 'dark';
html.setAttribute('data-theme', savedTheme);
updateThemeIcon(savedTheme);

themeToggle.addEventListener('click', () => {
  const currentTheme = html.getAttribute('data-theme');
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
  html.setAttribute('data-theme', newTheme);
  localStorage.setItem('theme', newTheme);
  updateThemeIcon(newTheme);
  if (currentChannelData) updateChartsTheme();
});

function updateThemeIcon(theme) {
  const icon = themeToggle.querySelector('.theme-icon');
  icon.textContent = theme === 'dark' ? '☀️' : '🌙';
}

// Search functionality with autocomplete
const searchInput = document.getElementById('channelSearch');
const searchBtn = document.getElementById('searchBtn');
const searchSuggestions = document.getElementById('searchSuggestions');
const searchError = document.getElementById('searchError');
const loading = document.getElementById('loading');
const channelBanner = document.getElementById('channelBanner');
const channelTabs = document.getElementById('channelTabs');
const analyticsSection = document.getElementById('analyticsSection');

let topChannels = [];

// Load top YouTubers on page load
async function loadTopYouTubers() {
  try {
    const res = await fetch('/api/top-youtubers');
    const data = await res.json();
    topChannels = data.channels;
  } catch (error) {
    console.error('Failed to load top YouTubers:', error);
  }
}

loadTopYouTubers();

// Show suggestions on focus
searchInput.addEventListener('focus', () => {
  if (topChannels.length > 0 && !searchInput.value) {
    showSuggestions(topChannels);
  }
});

// Filter suggestions on input
searchInput.addEventListener('input', (e) => {
  const query = e.target.value.toLowerCase().trim();
  if (!query) {
    showSuggestions(topChannels);
  } else {
    const filtered = topChannels.filter(ch => 
      ch.name.toLowerCase().includes(query) || 
      ch.handle.toLowerCase().includes(query)
    );
    if (filtered.length > 0) {
      showSuggestions(filtered);
    } else {
      hideSuggestions();
    }
  }
});

// Hide suggestions when clicking outside
document.addEventListener('click', (e) => {
  if (!searchInput.contains(e.target) && !searchSuggestions.contains(e.target)) {
    hideSuggestions();
  }
});

function showSuggestions(channels) {
  searchSuggestions.innerHTML = '';
  channels.forEach(ch => {
    const item = document.createElement('div');
    item.className = 'suggestion-item';
    item.innerHTML = `
      <div class="suggestion-info">
        <div class="suggestion-name">${ch.name}</div>
        <div class="suggestion-handle">${ch.handle}</div>
      </div>
    `;
    item.addEventListener('click', () => {
      searchInput.value = ch.name;
      hideSuggestions();
      searchChannel(ch.channelId);
    });
    searchSuggestions.appendChild(item);
  });
  searchSuggestions.hidden = false;
}

function hideSuggestions() {
  searchSuggestions.hidden = true;
}

searchBtn.addEventListener('click', handleSearch);
searchInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    handleSearch();
    hideSuggestions();
  }
});

async function handleSearch() {
  const query = searchInput.value.trim();
  if (!query) {
    showError('Please enter a channel name or URL');
    return;
  }

  hideError();
  showLoading();
  hideSuggestions();

  try {
    const searchRes = await fetch(`/api/search-channel?query=${encodeURIComponent(query)}`);
    if (!searchRes.ok) {
      const data = await searchRes.json();
      throw new Error(data.detail || 'Channel not found');
    }
    const { channelId } = await searchRes.json();
    await searchChannel(channelId);
  } catch (error) {
    hideLoading();
    showError(error.message);
  }
}

async function searchChannel(channelId) {
  showLoading();
  hideError();
  
  try {
    const detailsRes = await fetch(`/api/channel-details?channel_id=${channelId}`);
    if (!detailsRes.ok) {
      const data = await detailsRes.json();
      throw new Error(data.detail || 'Failed to fetch channel details');
    }
    const data = await detailsRes.json();
    
    currentChannelData = data;
    currentCountry = data.channel.country || 'DEFAULT';
    
    // Load analytics (public-only)
    await loadChannelAnalytics(channelId);

    hideLoading();
    displayChannelBanner(data.channel);
    displayAnalytics(data);
    populateChannelStatistics(data.channel, data.revenue);
    showChannelSections();
    
    // Scroll to banner
    channelBanner.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    hideLoading();
    showError(error.message);
  }
}

function showError(message) {
  searchError.textContent = message;
  searchError.hidden = false;
}

function hideError() {
  searchError.hidden = true;
}

function showLoading() {
  loading.hidden = false;
}

function hideLoading() {
  loading.hidden = true;
}

function showChannelSections() {
  channelBanner.hidden = false;
  channelTabs.hidden = false;
  analyticsSection.hidden = false;
}

// Display channel banner
function displayChannelBanner(channel) {
  const bannerImg = document.getElementById('bannerImage');
  const bannerUrl = channel.brandingSettings?.image?.bannerExternalUrl || 
                    channel.thumbnails?.high?.url || '';
  if (bannerUrl) {
    bannerImg.style.backgroundImage = `url(${bannerUrl})`;
  }
  
  const profilePic = document.getElementById('channelProfilePic');
  profilePic.src = channel.thumbnails?.high?.url || channel.thumbnails?.default?.url || '';
  
  document.getElementById('quickSubs').textContent = channel.statistics.hiddenSubscriberCount 
    ? 'Hidden' 
    : fmt.format(channel.statistics.subscriberCount || 0);
  document.getElementById('quickViews').textContent = fmt.format(channel.statistics.viewCount || 0);
  document.getElementById('quickVideos').textContent = fmt.format(channel.statistics.videoCount || 0);
  
  const createdDate = channel.publishedAt ? new Date(channel.publishedAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short'
  }) : 'N/A';
  document.getElementById('quickCreated').textContent = createdDate;
}

// Tab system
const tabButtons = document.querySelectorAll('.tab-button');
tabButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    tabButtons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentTab = btn.dataset.tab;
    switchTab(currentTab);
  });
});

function switchTab(tab) {
  const idMap = {
    statistics: 'statsTabContent',
    videos: 'videosTabContent',
    projections: 'projectionsTabContent',
    similar: 'similarTabContent',
    live: 'liveTabContent',
    achievements: 'achievementsTabContent'
  };
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  const activeId = idMap[tab];
  const activeEl = document.getElementById(activeId);
  if (activeEl) activeEl.classList.add('active');
  document.getElementById('tabContent').hidden = false;
  analyticsSection.hidden = (tab !== 'statistics') ? true : false;
  (tab === 'statistics' ? document.getElementById('tabContent') : analyticsSection).scrollIntoView({ behavior: 'smooth' });
  if (tab === 'statistics') {
    // Ensure charts reflect current theme and range
    renderStatisticsCharts(getActiveRangeDays());
  }
}

// Load countries
async function loadCountries() {
  try {
    const res = await fetch('/api/countries');
    const { countries } = await res.json();
    const selector = document.getElementById('countrySelector');
    selector.innerHTML = '';
    
    Object.entries(countries).forEach(([code, name]) => {
      const option = document.createElement('option');
      option.value = code;
      option.textContent = `${name} (${code})`;
      selector.appendChild(option);
    });
    
    selector.addEventListener('change', async (e) => {
      if (currentChannelData) {
        currentCountry = e.target.value;
        await updateRevenue();
      }
    });
  } catch (error) {
    console.error('Failed to load countries:', error);
  }
}

loadCountries();

// Display analytics
function displayAnalytics(data) {
  const { channel, revenue } = data;
  
  document.getElementById('channelAvatar').src = channel.thumbnails?.high?.url || channel.thumbnails?.default?.url || '';
  document.getElementById('channelTitle').textContent = channel.title || 'N/A';
  document.getElementById('channelHandle').textContent = channel.customUrl ? `@${channel.customUrl.replace('@', '')}` : '';
  
  const countrySelector = document.getElementById('countrySelector');
  countrySelector.value = currentCountry;
  
  displayRevenue(revenue);
  
  document.getElementById('channelId').textContent = channel.id || 'N/A';
  document.getElementById('subscriberCount').textContent = channel.statistics.hiddenSubscriberCount 
    ? 'Hidden' 
    : fmt.format(channel.statistics.subscriberCount || 0);
  document.getElementById('videoCount').textContent = fmt.format(channel.statistics.videoCount || 0);
  document.getElementById('viewCount').textContent = fmt.format(channel.statistics.viewCount || 0);
  
  const publishedDate = channel.publishedAt ? new Date(channel.publishedAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  }) : 'N/A';
  document.getElementById('publishedAt').textContent = publishedDate;
  
  document.getElementById('country').textContent = channel.country || 'N/A';
  document.getElementById('channelStatus').textContent = channel.status?.isLinked ? 'Active' : 'N/A';
  document.getElementById('privacyStatus').textContent = channel.status?.privacyStatus || 'N/A';
  document.getElementById('description').textContent = channel.description || 'No description available';
  
  const keywords = channel.brandingSettings?.keywords || 'N/A';
  document.getElementById('keywords').textContent = keywords;
  
  renderCharts(channel);
}

function populateChannelStatistics(channel, revenue) {
  // Overview
  document.getElementById('overviewName').textContent = channel.title || 'N/A';
  document.getElementById('overviewJoined').textContent = channel.publishedAt ? new Date(channel.publishedAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short' }) : 'N/A';
  document.getElementById('overviewCountry').textContent = channel.country || 'N/A';
  // Try to derive category from topicDetails
  const topics = channel.topicDetails?.topicCategories || [];
  const cat = topics.length ? topics[0].split('/').pop().replace(/_/g, ' ') : 'N/A';
  document.getElementById('overviewCategory').textContent = cat;

  // Key metrics
  const subsHidden = channel.statistics.hiddenSubscriberCount;
  const subs = subsHidden ? null : parseInt(channel.statistics.subscriberCount || 0);
  const views = parseInt(channel.statistics.viewCount || 0);
  const videos = parseInt(channel.statistics.videoCount || 0);
  document.getElementById('metricSubs').textContent = subsHidden ? 'Hidden' : fmt.format(subs || 0);
  document.getElementById('metricViews').textContent = fmt.format(views);
  document.getElementById('metricVideos').textContent = fmt.format(videos);

  // Average monthly views (approx)
  let daysActive = 365;
  if (channel.publishedAt) {
    const created = new Date(channel.publishedAt);
    const now = new Date();
    daysActive = Math.max(Math.floor((now - created) / (1000*60*60*24)), 1);
  }
  const monthlyViews = Math.round(views / Math.max(daysActive/30, 1));
  document.getElementById('metricMonthlyViews').textContent = fmt.format(monthlyViews);

  // Estimated monthly revenue
  document.getElementById('metricRevenue').textContent = `$${fmt.format(Math.round(revenue?.monthly || 0))}`;

  // Avg view duration (owner-only)
  const metricDurationEl = document.getElementById('metricDuration');
  metricDurationEl.textContent = 'Owner-only';
  metricDurationEl.title = 'Average view duration is only available for channel owners via YouTube Analytics API';

  // Engagement metrics
  updateEngagementFromAnalytics();

  // Charts for Channel Statistics tab
  setupRangeButtons();
  renderStatisticsCharts(getActiveRangeDays());

  // Top videos table
  renderTopVideosTable();

  // Export
  setupExportButtons();
}

function displayRevenue(revenue) {
  document.getElementById('revenueDaily').textContent = `$${fmt.format(revenue.daily)}`;
  document.getElementById('revenueWeekly').textContent = `$${fmt.format(revenue.weekly)}`;
  document.getElementById('revenueMonthly').textContent = `$${fmt.format(revenue.monthly)}`;
  document.getElementById('revenueYearly').textContent = `$${fmt.format(revenue.yearly)}`;
  document.getElementById('revenueTotal').textContent = `$${fmt.format(revenue.total)}`;
}

async function updateRevenue() {
  if (!currentChannelData) return;
  
  try {
    const channelId = currentChannelData.channel.id;
    const res = await fetch(`/api/channel-details?channel_id=${channelId}&country=${currentCountry}`);
    const data = await res.json();
    displayRevenue(data.revenue);
  } catch (error) {
    console.error('Failed to update revenue:', error);
  }
}

// Charts
function getThemeColors() {
  const theme = html.getAttribute('data-theme');
  return {
    textColor: theme === 'dark' ? '#9ca3af' : '#4b5563',
    gridColor: theme === 'dark' ? '#374151' : '#e5e7eb',
  };
}

function renderCharts(channel) {
  const colors = getThemeColors();
  
  Object.values(charts).forEach(chart => chart.destroy());
  charts = {};
  
  const subscriberCtx = document.getElementById('subscriberChart').getContext('2d');
  charts.subscriber = new Chart(subscriberCtx, {
    type: 'line',
    data: {
      labels: generateMonthLabels(12),
      datasets: [{
        label: 'Subscribers',
        data: generateGrowthData(parseInt(channel.statistics.subscriberCount || 0), 12),
        borderColor: '#3b82f6',
        backgroundColor: 'rgba(59, 130, 246, 0.1)',
        tension: 0.4,
        fill: true
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: { legend: { labels: { color: colors.textColor } } },
      scales: {
        x: { ticks: { color: colors.textColor }, grid: { color: colors.gridColor } },
        y: { ticks: { color: colors.textColor }, grid: { color: colors.gridColor } }
      }
    }
  });
  
  const uploadsCtx = document.getElementById('uploadsChart').getContext('2d');
  charts.uploads = new Chart(uploadsCtx, {
    type: 'bar',
    data: {
      labels: generateMonthLabels(6),
      datasets: [{
        label: 'Videos Uploaded',
        data: generateUploadData(6),
        backgroundColor: '#8b5cf6'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: { legend: { labels: { color: colors.textColor } } },
      scales: {
        x: { ticks: { color: colors.textColor }, grid: { color: colors.gridColor } },
        y: { ticks: { color: colors.textColor }, grid: { color: colors.gridColor } }
      }
    }
  });
  
  const viewsCtx = document.getElementById('viewsChart').getContext('2d');
  charts.views = new Chart(viewsCtx, {
    type: 'pie',
    data: {
      labels: ['Shorts', 'Regular Videos', 'Long Form'],
      datasets: [{ data: [30, 50, 20], backgroundColor: ['#ec4899', '#3b82f6', '#8b5cf6'] }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: { legend: { labels: { color: colors.textColor } } }
    }
  });
  
  const revenueCtx = document.getElementById('revenueChart').getContext('2d');
  charts.revenue = new Chart(revenueCtx, {
    type: 'doughnut',
    data: {
      labels: ['Ad Revenue', 'Memberships', 'Super Chat', 'Merch'],
      datasets: [{ data: [60, 20, 15, 5], backgroundColor: ['#dc2626', '#f59e0b', '#10b981', '#6366f1'] }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: { legend: { labels: { color: colors.textColor } } }
    }
  });
  
  const engagementCtx = document.getElementById('engagementChart').getContext('2d');
  charts.engagement = new Chart(engagementCtx, {
    type: 'radar',
    data: {
      labels: ['Views', 'Likes', 'Comments', 'Shares', 'Watch Time'],
      datasets: [{
        label: 'Engagement',
        data: [85, 75, 60, 50, 90],
        backgroundColor: 'rgba(139, 92, 246, 0.2)',
        borderColor: '#8b5cf6',
        pointBackgroundColor: '#8b5cf6'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: { legend: { labels: { color: colors.textColor } } },
      scales: {
        r: {
          ticks: { color: colors.textColor },
          grid: { color: colors.gridColor },
          pointLabels: { color: colors.textColor }
        }
      }
    }
  });
  
  const demographicsCtx = document.getElementById('demographicsChart').getContext('2d');
  charts.demographics = new Chart(demographicsCtx, {
    type: 'polarArea',
    data: {
      labels: ['18-24', '25-34', '35-44', '45-54', '55+'],
      datasets: [{
        data: [35, 40, 15, 7, 3],
        backgroundColor: [
          'rgba(59, 130, 246, 0.7)',
          'rgba(139, 92, 246, 0.7)',
          'rgba(236, 72, 153, 0.7)',
          'rgba(245, 158, 11, 0.7)',
          'rgba(16, 185, 129, 0.7)'
        ]
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: { legend: { labels: { color: colors.textColor } } },
      scales: {
        r: {
          ticks: { color: colors.textColor },
          grid: { color: colors.gridColor }
        }
      }
    }
  });
}

function updateChartsTheme() {
  const colors = getThemeColors();
  
  Object.values(charts).forEach(chart => {
    if (chart.options.plugins?.legend?.labels) {
      chart.options.plugins.legend.labels.color = colors.textColor;
    }
    
    if (chart.options.scales) {
      Object.keys(chart.options.scales).forEach(scaleKey => {
        const scale = chart.options.scales[scaleKey];
        if (scale.ticks) scale.ticks.color = colors.textColor;
        if (scale.grid) scale.grid.color = colors.gridColor;
        if (scale.pointLabels) scale.pointLabels.color = colors.textColor;
      });
    }
    
    chart.update();
  });

  Object.values(statsCharts).forEach(chart => {
    const opts = chart.options;
    if (opts.plugins?.legend?.labels) opts.plugins.legend.labels.color = colors.textColor;
    if (opts.scales) {
      Object.keys(opts.scales).forEach(k => {
        const s = opts.scales[k];
        if (s.ticks) s.ticks.color = colors.textColor;
        if (s.grid) s.grid.color = colors.gridColor;
      });
    }
    chart.update();
  });
}

// Helper functions
function generateMonthLabels(count) {
  const labels = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    labels.push(date.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }));
  }
  return labels;
}

function generateGrowthData(total, months) {
  const data = [];
  const avgGrowth = total / months;
  let current = 0;
  
  for (let i = 0; i < months; i++) {
    current += avgGrowth + (Math.random() * avgGrowth * 0.2 - avgGrowth * 0.1);
    data.push(Math.round(current));
  }
  
  return data;
}

function generateUploadData(months) {
  return Array.from({ length: months }, () => Math.floor(Math.random() * 20) + 5);
}

// Channel Statistics helpers
async function loadChannelAnalytics(channelId) {
  try {
    const res = await fetch(`/api/channel-analytics-by-id?channel_id=${channelId}`);
    if (res.ok) {
      currentAnalytics = await res.json();
    } else {
      currentAnalytics = null;
    }
  } catch {
    currentAnalytics = null;
  }
}

function setupRangeButtons() {
  const buttons = document.querySelectorAll('.range-btn');
  buttons.forEach(btn => {
    btn.addEventListener('click', () => {
      buttons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      renderStatisticsCharts(getActiveRangeDays());
    });
  });
}

function getActiveRangeDays() {
  const active = document.querySelector('.range-btn.active');
  const val = active?.dataset.range || '90';
  if (val === 'all') return 365;
  const n = parseInt(val, 10);
  return isNaN(n) ? 90 : n;
}

function generateDailySeries(days, total) {
  // Create a simple synthetic series that roughly sums to total
  const data = [];
  const base = total / days;
  for (let i = days - 1; i >= 0; i--) {
    const noise = (Math.random() - 0.5) * base * 0.4;
    data.push(Math.max(0, Math.round(base + noise)));
  }
  return data;
}

function renderStatisticsCharts(days) {
  const colors = getThemeColors();
  const ch = currentChannelData?.channel;
  if (!ch) return;
  const totalViews = parseInt(ch.statistics?.viewCount || 0);
  const subsHidden = ch.statistics?.hiddenSubscriberCount;
  const totalSubs = subsHidden ? 0 : parseInt(ch.statistics?.subscriberCount || 0);

  // Destroy old
  Object.values(statsCharts).forEach(c => c.destroy());
  statsCharts = {};

  // Labels: last N days
  const labels = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    labels.push(d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
  }

  // Views series (approx)
  const viewsSeries = generateDailySeries(days, Math.min(totalViews, days * 100000));
  const viewsCtx = document.getElementById('dailyViewsChart').getContext('2d');
  statsCharts.dailyViews = new Chart(viewsCtx, {
    type: 'line',
    data: { labels, datasets: [{ label: 'Views', data: viewsSeries, borderColor: '#3b82f6', backgroundColor: 'rgba(59,130,246,0.1)', fill: true, tension: 0.4 }] },
    options: { responsive: true, plugins: { legend: { labels: { color: colors.textColor } } }, scales: { x: { ticks: { color: colors.textColor }, grid: { color: colors.gridColor } }, y: { ticks: { color: colors.textColor }, grid: { color: colors.gridColor } } } }
  });

  // Subscribers series (approx if visible)
  const subsCtx = document.getElementById('dailySubsChart').getContext('2d');
  const subsSeries = subsHidden ? Array.from({ length: days }, () => 0) : generateDailySeries(days, Math.max(1, Math.round(totalSubs * 0.02)));
  statsCharts.dailySubs = new Chart(subsCtx, {
    type: 'line',
    data: { labels, datasets: [{ label: 'Subscribers', data: subsSeries, borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,0.1)', fill: true, tension: 0.4 }] },
    options: { responsive: true, plugins: { legend: { labels: { color: colors.textColor } } }, scales: { x: { ticks: { color: colors.textColor }, grid: { color: colors.gridColor } }, y: { ticks: { color: colors.textColor }, grid: { color: colors.gridColor } } } }
  });

  // Watch time (owner-only -> placeholder zeroes)
  const wtCtx = document.getElementById('watchTimeChart').getContext('2d');
  const wtSeries = Array.from({ length: days }, () => 0);
  statsCharts.watchTime = new Chart(wtCtx, {
    type: 'line',
    data: { labels, datasets: [{ label: 'Watch Time (min) — owner-only', data: wtSeries, borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,0.1)', fill: true, tension: 0.4 }] },
    options: { responsive: true, plugins: { legend: { labels: { color: colors.textColor } } }, scales: { x: { ticks: { color: colors.textColor }, grid: { color: colors.gridColor } }, y: { ticks: { color: colors.textColor }, grid: { color: colors.gridColor } } } }
  });
}

function renderTopVideosTable() {
  const tbody = document.getElementById('videosTableBody');
  if (!tbody) return;
  tbody.innerHTML = '';
  const items = currentAnalytics?.topVideosByViews || [];
  items.forEach(v => {
    const tr = document.createElement('tr');
    const thumb = v.thumbnailUrl ? `<img src="${v.thumbnailUrl}" alt="thumb" style="width:80px;height:auto;border-radius:6px;"/>` : '';
    const date = v.publishedAt ? new Date(v.publishedAt).toLocaleDateString('en-US', { year:'numeric', month:'short', day:'numeric' }) : '';
    tr.innerHTML = `
      <td>${thumb}</td>
      <td><a href="${v.url}" target="_blank" rel="noopener">${v.title || ''}</a></td>
      <td data-value="${v.views || 0}">${fmt.format(v.views || 0)}</td>
      <td title="Owner-only">—</td>
      <td data-date="${v.publishedAt || ''}">${date}</td>
    `;
    tbody.appendChild(tr);
  });
  setupTableSorting();
}

function setupTableSorting() {
  const table = document.getElementById('topVideosTable');
  if (!table) return;
  const headers = table.querySelectorAll('th.sortable');
  headers.forEach(th => {
    th.addEventListener('click', () => {
      const key = th.dataset.sort;
      const rows = Array.from(table.querySelector('tbody').querySelectorAll('tr'));
      const asc = !th.classList.contains('asc');
      headers.forEach(h => h.classList.remove('asc', 'desc'));
      th.classList.add(asc ? 'asc' : 'desc');
      rows.sort((a, b) => {
        if (key === 'title') {
          const ta = a.children[1].innerText.toLowerCase();
          const tb = b.children[1].innerText.toLowerCase();
          return asc ? ta.localeCompare(tb) : tb.localeCompare(ta);
        }
        if (key === 'views') {
          const va = parseInt(a.children[2].dataset.value || '0', 10);
          const vb = parseInt(b.children[2].dataset.value || '0', 10);
          return asc ? va - vb : vb - va;
        }
        if (key === 'date') {
          const da = new Date(a.children[4].dataset.date || 0).getTime();
          const db = new Date(b.children[4].dataset.date || 0).getTime();
          return asc ? da - db : db - da;
        }
        return 0;
      });
      const tbody = table.querySelector('tbody');
      rows.forEach(r => tbody.appendChild(r));
    });
  });
}

function updateEngagementFromAnalytics() {
  const likesEl = document.getElementById('engagementLikes');
  const commentsEl = document.getElementById('engagementComments');
  const rateEl = document.getElementById('engagementRate');
  const durEl = document.getElementById('engagementDuration');
  const watchEl = document.getElementById('engagementWatch');

  // Owner-only metrics
  durEl.textContent = 'Owner-only';
  durEl.title = 'Available only via YouTube Analytics API';
  watchEl.textContent = 'Owner-only';
  watchEl.title = 'Available only via YouTube Analytics API';

  if (!currentAnalytics) {
    likesEl.textContent = '-';
    commentsEl.textContent = '-';
    rateEl.textContent = '-';
    return;
  }
  const vids = currentAnalytics.topVideosByViews || [];
  const avgLikes = vids.length ? Math.round(vids.reduce((s, v) => s + (v.likes || 0), 0) / vids.length) : 0;
  const avgComments = vids.length ? Math.round(vids.reduce((s, v) => s + (v.comments || 0), 0) / vids.length) : 0;
  likesEl.textContent = fmt.format(avgLikes);
  commentsEl.textContent = fmt.format(avgComments);
  const er = currentAnalytics.kpis?.avgEngagementRate ?? 0;
  rateEl.textContent = `${(er * 100).toFixed(2)}%`;
}

function setupExportButtons() {
  const csvBtn = document.getElementById('exportCSV');
  const pdfBtn = document.getElementById('exportPDF');
  if (csvBtn && !csvBtn._bound) {
    csvBtn._bound = true;
    csvBtn.addEventListener('click', exportCSV);
  }
  if (pdfBtn && !pdfBtn._bound) {
    pdfBtn._bound = true;
    pdfBtn.addEventListener('click', () => alert('PDF export coming soon'));
  }
}

function exportCSV() {
  const ch = currentChannelData?.channel;
  if (!ch) return;
  const rows = [];
  rows.push(['Channel Name', ch.title || '']);
  rows.push(['Country', ch.country || '']);
  rows.push(['Joined', ch.publishedAt || '']);
  const subs = ch.statistics.hiddenSubscriberCount ? 'Hidden' : (ch.statistics.subscriberCount || '0');
  rows.push(['Subscribers', subs]);
  rows.push(['Total Views', ch.statistics.viewCount || '0']);
  rows.push(['Total Videos', ch.statistics.videoCount || '0']);
  const rev = currentChannelData?.revenue?.monthly ? Math.round(currentChannelData.revenue.monthly) : 0;
  rows.push(['Estimated Monthly Revenue (USD)', rev.toString()]);
  rows.push([]);
  rows.push(['Top Videos']);
  rows.push(['Title', 'Views', 'Upload Date', 'URL']);
  (currentAnalytics?.topVideosByViews || []).forEach(v => {
    rows.push([v.title || '', (v.views || 0).toString(), v.publishedAt || '', v.url || '']);
  });

  const csv = rows.map(r => r.map(field => `"${String(field).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${(ch.title || 'channel').replace(/[^\w\-]+/g, '_')}_analytics.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

// Mini-card navigation
const miniCards = document.querySelectorAll('.mini-card.clickable');
miniCards.forEach(card => {
  card.addEventListener('click', () => {
    const platform = card.dataset.platform;
    if (platform === 'youtube') {
      window.location.href = '/platform/youtube';
    } else if (platform === 'overview') {
      window.scrollTo({ top: document.querySelector('.creator-stats').offsetTop, behavior: 'smooth' });
    } else {
      alert('Coming soon');
    }
  });
});

// FAQ Accordion
document.querySelectorAll('.faq-question').forEach(button => {
  button.addEventListener('click', () => {
    const item = button.closest('.faq-item');
    const isActive = item.classList.contains('active');

    document.querySelectorAll('.faq-item').forEach(i => {
      i.classList.remove('active');
      const icon = i.querySelector('.faq-icon');
      if (icon) icon.textContent = '+';
    });

    if (!isActive) {
      item.classList.add('active');
      const icon = item.querySelector('.faq-icon');
      if (icon) icon.textContent = '−';
    }
  });
});
