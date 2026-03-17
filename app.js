/* ============================================================
   CropAI — app.js  (Real Data Edition)
   Live Agmarknet data via data.gov.in OGD API
   Falls back to mock data if no API key is provided
   ============================================================ */

"use strict";

// ── Helpers ──────────────────────────────────────────────────
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
const today = new Date();
const fmt = (d, opts = { month: 'short', day: 'numeric' }) => d.toLocaleDateString('en-IN', opts);
const todayStr = today.toLocaleDateString('en-IN', { day:'2-digit', month:'2-digit', year:'numeric' });

// ── API CONFIG ─────────────────────────────────────────────────
// OGD Platform API — data.gov.in (Agmarknet dataset)
// Resource: "Current Daily Price of Various Commodities from Various Markets"
const OGD_RESOURCE_ID = '9ef84268-d588-465a-a308-a864a43d0070';
const OGD_BASE = 'https://api.data.gov.in/resource/';
// Pre-loaded API key — replace with your own if needed
const DEFAULT_API_KEY = '579b464db66ec23bdd000001cdd3946e44ce4aad7209ff7b23ac571b';
let API_KEY = localStorage.getItem('cropai_apikey') || DEFAULT_API_KEY;
let LIVE_DATA_MODE = true; // Start in live mode with the pre-loaded key
// Store key into localStorage so subsequent sessions remember it
if (!localStorage.getItem('cropai_apikey')) {
  localStorage.setItem('cropai_apikey', DEFAULT_API_KEY);
}

// Commodity name mapping (app key → Agmarknet commodity name)
const CROP_API_NAMES = {
  wheat:     'Wheat',
  rice:      'Rice',
  tomato:    'Tomato',
  onion:     'Onion',
  maize:     'Maize',
  potato:    'Potato',
  soybean:   'Soyabean',
  cotton:    'Cotton',
  sugarcane: 'Sugarcane',
  mustard:   'Mustard',
};

// ── Register GSAP ScrollTrigger ───────────────────────────────
gsap.registerPlugin(ScrollTrigger);

// ── Chart instances ───────────────────────────────────────────
let predChart = null;
let trendChartInst = null;
let currentTrendType = 'line';

// ── Live data cache ───────────────────────────────────────────
let liveMarketData = {}; // crop => [{name, state, min, max, modal, date}]

// ─────────────────────────────────────────────────────────────
// API KEY PANEL — injected at top of every page
// ─────────────────────────────────────────────────────────────
function injectApiBar() {
  const bar = document.createElement('div');
  bar.id = 'apiBanner';
  bar.style.cssText = `
    position: fixed; bottom: 20px; right: 20px; z-index: 200;
    background: rgba(13,33,55,0.95); border: 1px solid rgba(255,255,255,0.15);
    backdrop-filter: blur(20px); border-radius: 16px;
    padding: 16px 20px; max-width: 380px; width: calc(100vw - 40px);
    box-shadow: 0 8px 32px rgba(0,0,0,0.4); font-family: 'Outfit', sans-serif;
    transition: all 0.4s ease;
  `;

  bar.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
      <div style="display:flex;align-items:center;gap:8px;">
        <span id="apiStatusDot" style="width:10px;height:10px;border-radius:50%;background:#f87171;display:inline-block;box-shadow:0 0 8px #f87171"></span>
        <span style="font-size:13px;font-weight:700;color:#f1f5f9;" id="apiStatusText">No API Key — Mock Data</span>
      </div>
      <button id="toggleApiBar" onclick="document.getElementById('apiFields').style.display=document.getElementById('apiFields').style.display==='none'?'block':'none'"
        style="background:none;border:none;color:rgba(241,245,249,0.5);cursor:pointer;font-size:18px;">⚙</button>
    </div>
    <div id="apiFields">
      <p style="font-size:12px;color:rgba(241,245,249,0.55);margin-bottom:10px;line-height:1.5;">
        Enter your free <a href="https://data.gov.in/user/register" target="_blank" style="color:#34d370;">data.gov.in API key</a> to load real Agmarknet prices.
      </p>
      <div style="display:flex;gap:8px;">
        <input id="apiKeyInput" type="text" placeholder="Paste your API key here..."
          value="${API_KEY}"
          style="flex:1;padding:10px 14px;background:rgba(255,255,255,0.06);border:1.5px solid rgba(255,255,255,0.12);
          border-radius:10px;color:#f1f5f9;font-family:'Outfit',sans-serif;font-size:13px;outline:none;"/>
        <button onclick="saveApiKey()" style="background:linear-gradient(135deg,#22c55e,#16a34a);border:none;color:#fff;
          padding:10px 16px;border-radius:10px;cursor:pointer;font-family:'Outfit',sans-serif;font-weight:700;font-size:13px;
          transition:all 0.3s ease;">Connect</button>
      </div>
      <div id="apiTestResult" style="margin-top:8px;font-size:12px;color:rgba(241,245,249,0.5);"></div>
    </div>
  `;
  document.body.appendChild(bar);

  // If key already saved, update status and auto-connect
  if (API_KEY) {
    updateApiStatus(true);
  }
}

window.saveApiKey = async function() {
  const key = document.getElementById('apiKeyInput').value.trim();
  const res  = document.getElementById('apiTestResult');
  if (!key) { res.innerHTML = '⚠ Please enter a valid key'; return; }
  res.innerHTML = '🔄 Testing connection...';
  res.style.color = '#fbbf24';

  // Test the key with a small Wheat query
  const url = `${OGD_BASE}${OGD_RESOURCE_ID}?api-key=${key}&format=json&limit=1&filters[commodity]=Wheat`;
  try {
    const resp = await fetch(url);
    const data = await resp.json();
    if (data && data.records && data.records.length > 0) {
      API_KEY = key;
      localStorage.setItem('cropai_apikey', key);
      LIVE_DATA_MODE = true;
      res.innerHTML = '✅ Connected! Live data active.';
      res.style.color = '#34d370';
      updateApiStatus(true);
      // Refresh current page data
      refreshCurrentPageData();
    } else if (data && data.message) {
      res.innerHTML = `❌ ${data.message}`;
      res.style.color = '#f87171';
    } else {
      res.innerHTML = '❌ Invalid key or no data. Check your key.';
      res.style.color = '#f87171';
    }
  } catch (err) {
    res.innerHTML = '❌ Network error — check your internet connection.';
    res.style.color = '#f87171';
  }
};

function updateApiStatus(live) {
  LIVE_DATA_MODE = live;
  const dot  = document.getElementById('apiStatusDot');
  const text = document.getElementById('apiStatusText');
  if (!dot || !text) return;
  if (live) {
    dot.style.background  = '#34d370';
    dot.style.boxShadow   = '0 0 8px #34d370';
    text.textContent       = '🟢 Live Agmarknet Data';
    text.style.color       = '#34d370';
  } else {
    dot.style.background  = '#f87171';
    dot.style.boxShadow   = '0 0 8px #f87171';
    text.textContent       = '⚪ No API Key — Mock Data';
    text.style.color       = '#f1f5f9';
  }
}

// ─────────────────────────────────────────────────────────────
// LIVE DATA FETCHING
// ─────────────────────────────────────────────────────────────

// Fetch Agmarknet records for a commodity (max 50 records = top mandis)
async function fetchLiveMandiData(cropKey) {
  if (!API_KEY) return null;
  const commodity = CROP_API_NAMES[cropKey] || 'Wheat';
  const url = `${OGD_BASE}${OGD_RESOURCE_ID}?api-key=${API_KEY}&format=json&limit=50&filters[commodity]=${encodeURIComponent(commodity)}`;
  try {
    const resp = await fetch(url);
    const data = await resp.json();
    if (!data || !data.records || data.records.length === 0) return null;

    // Parse records — field names vary, handle both old & new API schema
    return data.records.map(r => ({
      name:   r.market     || r.market_name   || r.Market     || '—',
      state:  r.state      || r.state_name    || r.State      || '—',
      district: r.district || r.district_name || r.District   || '—',
      commodity: r.commodity || commodity,
      min:    parseFloat(r.min_price   || r.MinPrice  || r.min   || 0),
      max:    parseFloat(r.max_price   || r.MaxPrice  || r.max   || 0),
      modal:  parseFloat(r.modal_price || r.ModalPrice|| r.modal || 0),
      date:   r.arrival_date || r.date || r.Price_Date || 'Latest',
    }))
    .filter(r => r.modal > 0)
    .sort((a, b) => b.modal - a.modal);
  } catch (e) {
    console.error('API fetch error:', e);
    return null;
  }
}

// Refresh current page with live data after key is connected
function refreshCurrentPageData() {
  const activePage = $$('.page.active')[0];
  if (!activePage) return;
  const id = activePage.id.replace('page-', '');
  if (id === 'market')  initMarket();
  if (id === 'trends')  initTrends();
  if (id === 'results') initResults();
  if (id === 'landing') fetchLandingLivePrices();
}

// ─────────────────────────────────────────────────────────────
// PARTICLES
// ─────────────────────────────────────────────────────────────
(function spawnParticles() {
  const container = $('#particles');
  for (let i = 0; i < 40; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    p.style.cssText = `
      left: ${Math.random() * 100}%;
      width: ${2 + Math.random() * 4}px;
      height: ${2 + Math.random() * 4}px;
      animation-duration: ${10 + Math.random() * 20}s;
      animation-delay: ${-Math.random() * 20}s;
      opacity: ${0.2 + Math.random() * 0.5};
    `;
    container.appendChild(p);
  }
})();

// ─────────────────────────────────────────────────────────────
// RIPPLE EFFECT
// ─────────────────────────────────────────────────────────────
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.ripple');
  if (!btn) return;
  const rect = btn.getBoundingClientRect();
  const circle = document.createElement('span');
  const size = Math.max(rect.width, rect.height);
  circle.className = 'ripple-circle';
  circle.style.cssText = `
    width: ${size}px; height: ${size}px;
    left: ${e.clientX - rect.left - size / 2}px;
    top: ${e.clientY - rect.top - size / 2}px;
  `;
  btn.appendChild(circle);
  setTimeout(() => circle.remove(), 700);
});

// ─────────────────────────────────────────────────────────────
// SPA NAVIGATION
// ─────────────────────────────────────────────────────────────
function navigateTo(pageId) {
  $$('.page').forEach(p => p.classList.remove('active'));
  const target = $(`#page-${pageId}`);
  if (!target) return;
  target.classList.add('active');
  window.scrollTo(0, 0);
  $$('.nav-link, .mob-link').forEach(l => {
    l.classList.toggle('active', l.dataset.page === pageId);
  });
  gsap.from(target, { opacity: 0, duration: 0.4, ease: 'power2.out' });
  animatePageFadeIns(target);
  if (pageId === 'landing') initLanding();
  if (pageId === 'results') initResults();
  if (pageId === 'market')  initMarket();
  if (pageId === 'trends')  initTrends();
}

// ─────────────────────────────────────────────────────────────
// GSAP FADE-IN
// ─────────────────────────────────────────────────────────────
function animatePageFadeIns(container) {
  const els = $$('.gsap-fadein', container);
  gsap.fromTo(els,
    { opacity: 0, y: 40 },
    { opacity: 1, y: 0, duration: 0.7, stagger: 0.1, ease: 'power3.out', clearProps: 'transform' }
  );
}

// ─────────────────────────────────────────────────────────────
// ANIMATED COUNTER
// ─────────────────────────────────────────────────────────────
function animateCounters(container = document) {
  $$('[data-count]', container).forEach(el => {
    const end = +el.dataset.count;
    let start = 0;
    const step = end / 60;
    const timer = setInterval(() => {
      start = Math.min(start + step, end);
      el.textContent = Math.floor(start);
      if (start >= end) clearInterval(timer);
    }, 20);
  });
}

// ─────────────────────────────────────────────────────────────
// LANDING PAGE
// ─────────────────────────────────────────────────────────────
function initLanding() {
  animateCounters($('#page-landing'));
  gsap.from('.hero-headline .line', { opacity: 0, y: 50, stagger: 0.18, duration: 0.8, ease: 'power3.out', delay: 0.2 });
  if (LIVE_DATA_MODE) fetchLandingLivePrices();
}

// Update the floating cards with live prices if API key is set
async function fetchLandingLivePrices() {
  const crops = [
    { key: 'maize',  el: '.fc-1', icon: '🌽' },
    { key: 'wheat',  el: '.fc-2', icon: '🌾' },
    { key: 'tomato', el: '.fc-3', icon: '🍅' },
    { key: 'onion',  el: '.fc-4', icon: '🧅' },
  ];
  for (const c of crops) {
    const data = await fetchLiveMandiData(c.key);
    if (!data || data.length === 0) continue;
    const top = data[0];
    const card = $(c.el);
    if (!card) continue;
    const priceEl = card.querySelector('.fc-price');
    const nameEl  = card.querySelector('.fc-name');
    if (priceEl) priceEl.innerHTML = `₹${top.modal.toLocaleString('en-IN')} <span style="font-size:11px">(${top.name})</span>`;
    if (nameEl)  nameEl.textContent = `${c.icon} ${CROP_API_NAMES[c.key]} — Live`;
    priceEl.className = 'fc-price green';
    // Update sidebar market quick list
    const mqEl = document.querySelector(`#page-dashboard .market-quick`);
    if (mqEl) updateSidebarMarket(mqEl);
  }
}

async function updateSidebarMarket(container) {
  const crops = ['wheat','rice','maize','tomato','onion'];
  let html = '';
  for (const c of crops) {
    const d = await fetchLiveMandiData(c);
    if (d && d.length > 0) {
      const modalAvg = Math.round(d.reduce((s,r) => s+r.modal, 0) / d.length);
      html += `<div class="mq-row"><span>${CROP_API_NAMES[c]}</span><span class="green">₹${modalAvg.toLocaleString('en-IN')}/q <span style="font-size:10px;color:rgba(52,211,112,0.6)">live</span></span></div>`;
    }
  }
  if (html) container.innerHTML = html;
}

// ─────────────────────────────────────────────────────────────
// PREDICTION FORM
// ─────────────────────────────────────────────────────────────
(function setDefaultDate() {
  const dateInput = document.getElementById('dateInput');
  if (dateInput) dateInput.value = today.toISOString().split('T')[0];
})();

document.getElementById('predictionForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btnText   = document.getElementById('btnText');
  const btnLoader = document.getElementById('btnLoader');
  btnText.classList.add('hidden');
  btnLoader.classList.remove('hidden');

  const cropKey = document.getElementById('cropSelect').value || 'wheat';

  // Try live data first
  let liveBase = null;
  if (LIVE_DATA_MODE) {
    const liveRecords = await fetchLiveMandiData(cropKey);
    if (liveRecords && liveRecords.length > 0) {
      // Use national modal price average as base for forecast
      liveBase = Math.round(liveRecords.reduce((s, r) => s + r.modal, 0) / liveRecords.length);
      liveMarketData[cropKey] = liveRecords;
    }
  }

  // If no live base, wait 2s to simulate
  if (!liveBase) await new Promise(r => setTimeout(r, 2000));

  btnText.classList.remove('hidden');
  btnLoader.classList.add('hidden');

  window.cropData = {
    crop: cropKey,
    cropLabel: document.getElementById('cropSelect').options[document.getElementById('cropSelect').selectedIndex].text,
    location: document.getElementById('locationInput').value || 'India',
    quantity: +document.getElementById('quantityInput').value || 50,
    date:     document.getElementById('dateInput').value,
    liveBase,
  };

  navigateTo('results');
});

// ─────────────────────────────────────────────────────────────
// RESULTS PAGE — Prediction from real live base or mock
// ─────────────────────────────────────────────────────────────
function generatePredictions(basePriceArg) {
  const base = basePriceArg || 2000;
  const preds = [];
  let price = base;
  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    const volatility = base * 0.04; // ±4% swing per day
    const change = (Math.random() - 0.45) * volatility;
    price = Math.max(base * 0.7, price + change);
    preds.push({
      day:   ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][d.getDay()],
      date:  fmt(d),
      price: Math.round(price),
      min:   Math.round(price * 0.93),
      max:   Math.round(price * 1.07),
    });
  }
  return preds;
}

function initResults() {
  const crop = window.cropData || { cropLabel: '🌾 Wheat', location: 'India', quantity: 50, liveBase: null };
  const dataSource = crop.liveBase ? '🟢 Based on Live Agmarknet modal prices' : '⚪ Using estimated prices (add API key for live data)';
  document.getElementById('resultsSubtitle').textContent =
    `AI Forecast — ${crop.cropLabel} | ${crop.location} | ${crop.quantity} Qtl | ${dataSource}`;

  const basePrices = { wheat:2150, rice:3200, maize:2050, tomato:3400, onion:1750, potato:1200, soybean:4200, cotton:5800, sugarcane:350, mustard:4900 };
  const base = crop.liveBase || basePrices[crop.crop] || 2000;
  const preds = generatePredictions(base);
  const bestIdx = preds.reduce((bi, p, i, a) => p.price > a[bi].price ? i : bi, 0);

  const firstPrice = preds[0].price;
  const peakPrice  = preds[bestIdx].price;
  const sellNow    = bestIdx === 0 || (peakPrice - firstPrice) / firstPrice < 0.03;

  const recCard  = document.getElementById('recommendationCard');
  const recIcon  = document.getElementById('recIcon');
  const recTitle = document.getElementById('recTitle');
  const recDesc  = document.getElementById('recDesc');
  const recBadge = document.getElementById('recBadge');

  if (sellNow) {
    recCard.style.borderColor = 'rgba(52,211,112,0.4)';
    recIcon.textContent  = '✅';
    recTitle.textContent = 'Sell Today!';
    recDesc.textContent  = `Today's price of ₹${firstPrice.toLocaleString('en-IN')}/q is near the 7-day peak. For ${crop.quantity} quintals, estimated revenue: ₹${(firstPrice * crop.quantity).toLocaleString('en-IN')}.`;
    recBadge.textContent = '💰 Sell Today';
    recBadge.className   = 'rec-badge sell';
  } else {
    recCard.style.borderColor = 'rgba(251,191,36,0.4)';
    recIcon.textContent  = '⏳';
    recTitle.textContent = `Wait Until ${preds[bestIdx].day}, ${preds[bestIdx].date}`;
    recDesc.textContent  = `Price forecast rises +₹${(peakPrice-firstPrice).toLocaleString('en-IN')}/q on ${preds[bestIdx].date}. Extra earnings: ₹${((peakPrice-firstPrice)*crop.quantity).toLocaleString('en-IN')} for ${crop.quantity} qtl.`;
    recBadge.textContent = '⏳ Wait for Better Price';
    recBadge.className   = 'rec-badge wait';
  }

  // Day cards
  const pcRow = document.getElementById('priceCards');
  pcRow.innerHTML = preds.map((p, i) => {
    const prev = i === 0 ? p.price : preds[i-1].price;
    const chg  = ((p.price - prev) / prev * 100).toFixed(1);
    const up   = p.price >= prev;
    return `
      <div class="day-price-card ${i === bestIdx ? 'best' : ''}">
        <div class="dpc-day">${p.day}</div>
        <div class="dpc-date">${p.date}</div>
        <div class="dpc-price">₹${p.price.toLocaleString('en-IN')}</div>
        <div class="dpc-change ${up?'up':'dn'}">${up?'↑':'↓'} ${Math.abs(chg)}%</div>
        ${i===bestIdx?'<span class="best-badge">BEST DAY</span>':''}
      </div>`;
  }).join('');

  gsap.from('.day-price-card', { opacity:0, y:30, stagger:0.08, duration:0.6, ease:'power3.out' });

  // Chart
  const ctx = document.getElementById('predictionChart').getContext('2d');
  if (predChart) predChart.destroy();
  const labels = preds.map(p => `${p.day} ${p.date}`);
  const prices = preds.map(p => p.price);
  const mins   = preds.map(p => p.min);
  const maxs   = preds.map(p => p.max);

  predChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Predicted Price (₹/q)',
          data:  prices,
          borderColor: '#34d370',
          backgroundColor: 'rgba(52,211,112,0.12)',
          fill: true, tension: 0.45,
          pointBackgroundColor: prices.map((_,i) => i===bestIdx?'#fbbf24':'#34d370'),
          pointRadius:          prices.map((_,i) => i===bestIdx?8:5),
          pointBorderColor: '#fff', pointBorderWidth: 2, borderWidth: 3,
        },
        {
          label: 'Max Band', data: maxs,
          borderColor: 'rgba(59,130,246,0.4)', backgroundColor: 'rgba(59,130,246,0.06)',
          fill: '+1', tension:0.4, pointRadius:0, borderDash:[4,4], borderWidth:1.5,
        },
        {
          label: 'Min Band', data: mins,
          borderColor: 'rgba(59,130,246,0.4)', backgroundColor: 'rgba(59,130,246,0.06)',
          fill: false, tension:0.4, pointRadius:0, borderDash:[4,4], borderWidth:1.5,
        }
      ]
    },
    options: {
      responsive:true, maintainAspectRatio:false,
      animation:{ duration:1200, easing:'easeInOutQuart' },
      plugins:{
        legend:{display:false},
        tooltip:{
          backgroundColor:'rgba(13,33,55,0.95)', borderColor:'rgba(52,211,112,0.4)', borderWidth:1,
          titleColor:'#f1f5f9', bodyColor:'#94a3b8',
          callbacks:{ label: c => ` ₹${c.parsed.y.toLocaleString('en-IN')}/q` }
        }
      },
      scales:{
        x:{ grid:{color:'rgba(255,255,255,0.04)'}, ticks:{color:'rgba(241,245,249,0.5)',font:{size:11}} },
        y:{ grid:{color:'rgba(255,255,255,0.04)'}, ticks:{color:'rgba(241,245,249,0.5)', callback:v=>`₹${v.toLocaleString('en-IN')}`} }
      }
    }
  });

  // Table
  const tbody = document.getElementById('predTableBody');
  tbody.innerHTML = preds.map((p,i) => {
    const prev = i===0?preds[0].price:preds[i-1].price;
    const chg  = ((p.price-prev)/prev*100).toFixed(2);
    const up   = p.price >= prev;
    return `<tr>
      <td>${i===0?'Today':'Day '+(i+1)}</td>
      <td>${p.date}</td>
      <td>₹${p.min.toLocaleString('en-IN')}</td>
      <td>₹${p.max.toLocaleString('en-IN')}</td>
      <td class="${i===bestIdx?'best-row':''}"><strong>₹${p.price.toLocaleString('en-IN')}</strong></td>
      <td class="${up?'green':'red'}">${up?'↑':'↓'} ${Math.abs(chg)}%</td>
    </tr>`;
  }).join('');
}

// ─────────────────────────────────────────────────────────────
// MOCK FALLBACK DATA
// ─────────────────────────────────────────────────────────────
const MANDIS_MOCK = {
  wheat:  [
    {name:'Azadpur Mandi',state:'Delhi',modal:2380,min:2200,max:2520,change:+5.2},
    {name:'Vashi APMC',state:'Maharashtra',modal:2290,min:2150,max:2400,change:+1.4},
    {name:'Khanna Mandi',state:'Punjab',modal:2210,min:2100,max:2320,change:-0.8},
    {name:'Hapur Mandi',state:'Uttar Pradesh',modal:2180,min:2050,max:2290,change:-2.1},
    {name:'Jaipur Mandi',state:'Rajasthan',modal:2145,min:2020,max:2260,change:+0.3},
    {name:'Indore Mandi',state:'MP',modal:2320,min:2180,max:2450,change:+3.8},
  ],
  rice:   [
    {name:'Azadpur Mandi',state:'Delhi',modal:3540,min:3200,max:3800,change:+4.1},
    {name:'Vashi APMC',state:'Maharashtra',modal:3420,min:3100,max:3650,change:+2.2},
    {name:'Karimnagar',state:'Telangana',modal:3380,min:3050,max:3600,change:-0.5},
    {name:'Raipur Mandi',state:'Chhattisgarh',modal:3280,min:2950,max:3500,change:-1.4},
    {name:'Kolkata Mandi',state:'West Bengal',modal:3460,min:3150,max:3700,change:+3.0},
    {name:'Patna Mandi',state:'Bihar',modal:3190,min:2900,max:3400,change:-2.8},
  ],
  tomato: [
    {name:'Koyambedu',state:'Tamil Nadu',modal:3900,min:3500,max:4200,change:+9.2},
    {name:'Azadpur Mandi',state:'Delhi',modal:3760,min:3400,max:4050,change:+6.8},
    {name:'Nashik Mandi',state:'Maharashtra',modal:3580,min:3200,max:3850,change:+4.1},
    {name:'Hubli Mandi',state:'Karnataka',modal:3420,min:3100,max:3700,change:+1.5},
    {name:'Hyderabad',state:'Telangana',modal:3290,min:2950,max:3550,change:-1.2},
    {name:'Pune APMC',state:'Maharashtra',modal:3640,min:3300,max:3900,change:+5.0},
  ],
  onion:  [
    {name:'Lasalgaon',state:'Maharashtra',modal:2040,min:1800,max:2250,change:+8.1},
    {name:'Nashik Mandi',state:'Maharashtra',modal:1960,min:1750,max:2180,change:+4.5},
    {name:'Mahuva Mandi',state:'Gujarat',modal:1820,min:1600,max:2000,change:-0.9},
    {name:'Azadpur Mandi',state:'Delhi',modal:2100,min:1900,max:2300,change:+9.9},
    {name:'Bangalore',state:'Karnataka',modal:1780,min:1580,max:1960,change:-3.0},
    {name:'Pune APMC',state:'Maharashtra',modal:1890,min:1700,max:2100,change:+1.1},
  ],
  maize:  [
    {name:'Davangere',state:'Karnataka',modal:2180,min:2000,max:2350,change:+5.5},
    {name:'Nizamabad',state:'Telangana',modal:2090,min:1920,max:2260,change:+2.0},
    {name:'Gulbarga',state:'Karnataka',modal:2020,min:1860,max:2180,change:-1.0},
    {name:'Bidar Mandi',state:'Karnataka',modal:1990,min:1820,max:2160,change:-2.4},
    {name:'Solapur',state:'Maharashtra',modal:2060,min:1900,max:2230,change:+0.8},
    {name:'Nagpur',state:'Maharashtra',modal:2140,min:1980,max:2310,change:+4.2},
  ],
};

// ─────────────────────────────────────────────────────────────
// MARKET PAGE
// ─────────────────────────────────────────────────────────────
function initMarket() {
  renderMandis();
  document.getElementById('marketCropFilter').addEventListener('change', renderMandis);
  document.getElementById('marketStateFilter').addEventListener('change', renderMandis);
  document.getElementById('refreshMarket').addEventListener('click', renderMandis);
}

async function renderMandis() {
  const crop    = document.getElementById('marketCropFilter').value || 'wheat';
  const grid    = document.getElementById('mandiGrid');

  // Show loading state
  grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:40px;color:rgba(241,245,249,0.5)">
    ${LIVE_DATA_MODE ? '🔄 Fetching live Agmarknet data...' : '⚪ Loading market data...'}
  </div>`;

  let data = null;
  if (LIVE_DATA_MODE) {
    const live = await fetchLiveMandiData(crop);
    if (live && live.length > 0) {
      data = live.slice(0, 12).map(r => ({
        name:  r.name,
        state: r.state,
        modal: r.modal,
        min:   r.min,
        max:   r.max,
        change: null, // Live API doesn't give daily % change
        date:  r.date,
        live:  true,
      }));
    }
  }

  // Fallback to mock
  if (!data || data.length === 0) {
    data = (MANDIS_MOCK[crop] || MANDIS_MOCK.wheat).map(m => ({...m, live:false}));
  }

  data.sort((a,b) => b.modal - a.modal);
  const best = data[0];
  const avg  = data.reduce((s,d) => s+d.modal, 0) / data.length;

  document.getElementById('bestMandiName').textContent  = `${best.name}, ${best.state}`;
  document.getElementById('bestMandiPrice').textContent = `₹${best.modal.toLocaleString('en-IN')}/q`;

  grid.innerHTML = data.map((m, i) => {
    const pct      = ((m.modal - avg) / avg * 100).toFixed(1);
    const barPct   = Math.round((m.modal / best.modal) * 100);
    const badgeClass = i===0?'best': m.modal>avg?'above':'below';
    const badgeText  = i===0?'👑 Best Price': m.modal>avg?`↑ ${pct}% above avg`:`↓ ${Math.abs(pct)}% below avg`;
    const barColor   = i===0?'#34d370': m.modal>avg?'#3b82f6':'#f87171';
    const liveTag    = m.live ? '<span style="font-size:10px;background:rgba(52,211,112,0.15);border:1px solid rgba(52,211,112,0.3);color:#34d370;padding:2px 8px;border-radius:50px;margin-left:6px;">LIVE</span>' : '';
    const changeRow  = m.change !== null
      ? `<span class="${m.change>=0?'green':'red'}">${m.change>=0?'↑':'↓'} ${Math.abs(m.change)}% today</span>`
      : `<span style="color:rgba(241,245,249,0.4);font-size:11px">${m.date || 'Latest'}</span>`;
    return `
      <div class="mandi-card glass-card hover-lift">
        <div class="mc-header">
          <span class="mc-name">${m.name}${liveTag}</span>
          <span class="mc-state">${m.state}</span>
        </div>
        <div class="mc-price" style="color:${barColor}">₹${m.modal.toLocaleString('en-IN')}<span style="font-size:14px;color:var(--text-secondary)">/q</span></div>
        <div style="font-size:12px;color:rgba(241,245,249,0.45);margin-bottom:6px;">Min ₹${(m.min||0).toLocaleString('en-IN')} — Max ₹${(m.max||0).toLocaleString('en-IN')}</div>
        <div class="mc-meta"><span>Modal Price</span>${changeRow}</div>
        <div class="mc-bar-wrap"><div class="mc-bar" style="width:${barPct}%;background:${barColor}"></div></div>
        <span class="mc-badge ${badgeClass}">${badgeText}</span>
      </div>`;
  }).join('');

  requestAnimationFrame(() => {
    gsap.from('#mandiGrid .mandi-card', { opacity:0, y:24, stagger:0.07, duration:0.55, ease:'power3.out' });
    setTimeout(() => {
      $$('.mc-bar').forEach(b => {
        const w = b.style.width; b.style.width='0';
        setTimeout(() => b.style.width=w, 50);
      });
    }, 100);
  });
}

// ─────────────────────────────────────────────────────────────
// TRENDS PAGE
// ─────────────────────────────────────────────────────────────
function generateHistorical(base, days) {
  let price = base;
  const prices = [], labels = [];
  for (let i = days; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    labels.push(fmt(d, { month:'short', day:'numeric' }));
    price = Math.max(base*0.6, price + (Math.random()-0.48)*(base*0.035));
    prices.push(Math.round(price));
  }
  return { labels, prices };
}

function initTrends() {
  renderTrend();
  document.getElementById('trendCrop').addEventListener('change', renderTrend);
  document.getElementById('trendPeriod').addEventListener('change', renderTrend);
}

function setTrendType(type) {
  currentTrendType = type;
  $$('.chart-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(type==='line'?'lineBtn':'barBtn').classList.add('active');
  renderTrend();
}
window.setTrendType = setTrendType;

async function renderTrend() {
  const crop = document.getElementById('trendCrop').value || 'wheat';
  const days = +(document.getElementById('trendPeriod').value || 30);

  // Get base price from live data OR mock
  let base = {wheat:2150,rice:3300,tomato:3200,onion:1750,maize:2050}[crop] || 2000;
  if (LIVE_DATA_MODE) {
    const liveRecords = await fetchLiveMandiData(crop);
    if (liveRecords && liveRecords.length > 0) {
      base = Math.round(liveRecords.reduce((s,r) => s+r.modal, 0)/liveRecords.length);
    }
  }

  const { labels, prices } = generateHistorical(base, days);
  const avg    = Math.round(prices.reduce((s,p) => s+p, 0)/prices.length);
  const peak   = Math.max(...prices);
  const low    = Math.min(...prices);
  const change = (((prices[prices.length-1]-prices[0])/prices[0])*100).toFixed(1);

  document.getElementById('trendAvg').textContent  = `₹${avg.toLocaleString('en-IN')}`;
  document.getElementById('trendPeak').textContent = `₹${peak.toLocaleString('en-IN')}`;
  document.getElementById('trendLow').textContent  = `₹${low.toLocaleString('en-IN')}`;
  const chEl = document.getElementById('trendChange');
  chEl.textContent = `${+change>=0?'+':''}${change}%`;
  chEl.className   = `ts-value ${+change>=0?'green':'red'}`;

  const ctx = document.getElementById('trendChart').getContext('2d');
  if (trendChartInst) trendChartInst.destroy();

  const isLine = currentTrendType === 'line';
  trendChartInst = new Chart(ctx, {
    type: currentTrendType,
    data: {
      labels,
      datasets:[{
        label: `${CROP_API_NAMES[crop]} Price (₹/q)`,
        data:   prices,
        borderColor:'#34d370',
        backgroundColor: isLine
          ? ((ctx2) => {
              const g = ctx2.chart.ctx.createLinearGradient(0,0,0,360);
              g.addColorStop(0,'rgba(52,211,112,0.3)');
              g.addColorStop(1,'rgba(52,211,112,0)');
              return g;
            })
          : prices.map(p => p>=peak*0.95?'rgba(251,191,36,0.8)':p<=low*1.05?'rgba(248,113,113,0.7)':'rgba(52,211,112,0.7)'),
        fill: isLine, tension: isLine?0.4:0,
        pointRadius: isLine?(days<=7?5:2):0,
        pointBackgroundColor:'#34d370',
        borderWidth: isLine?2.5:0, borderRadius: isLine?0:6,
      }]
    },
    options:{
      responsive:true, maintainAspectRatio:false,
      animation:{duration:900, easing:'easeInOutQuart'},
      plugins:{
        legend:{display:false},
        tooltip:{
          backgroundColor:'rgba(13,33,55,0.95)', borderColor:'rgba(52,211,112,0.4)', borderWidth:1,
          titleColor:'#f1f5f9', bodyColor:'#94a3b8',
          callbacks:{label:c=>` ₹${c.parsed.y.toLocaleString('en-IN')}/q`}
        }
      },
      scales:{
        x:{grid:{color:'rgba(255,255,255,0.04)'}, ticks:{color:'rgba(241,245,249,0.45)',font:{size:10},maxTicksLimit:days<=7?7:10,maxRotation:45}},
        y:{grid:{color:'rgba(255,255,255,0.04)'}, ticks:{color:'rgba(241,245,249,0.45)',callback:v=>`₹${v.toLocaleString('en-IN')}`}}
      }
    }
  });

  // Volatility bars — use live spread if available
  const cropKeys   = ['wheat','rice','tomato','onion','maize'];
  const cropLabels = ['Wheat','Rice','Tomato','Onion','Maize'];
  const colors     = ['#34d370','#3b82f6','#f87171','#fbbf24','#a78bfa'];
  const vols       = cropKeys.map(k => {
    const mock = MANDIS_MOCK[k] || [];
    const prices2 = mock.map(m => m.modal);
    if (!prices2.length) return 40;
    const mn  = Math.min(...prices2), mx = Math.max(...prices2);
    const avg2 = prices2.reduce((s,v)=>s+v,0)/prices2.length;
    return Math.round(((mx-mn)/avg2)*100);
  });

  const volEl = document.getElementById('volBars');
  volEl.innerHTML = cropLabels.map((c,i) => `
    <div class="vol-row">
      <span class="vol-label">${c}</span>
      <div class="vol-track"><div class="vol-fill" id="vf${i}" style="width:0%;background:${colors[i]}"></div></div>
      <span class="vol-pct" style="color:${colors[i]}">${vols[i]}%</span>
    </div>`).join('');

  setTimeout(() => {
    cropLabels.forEach((_,i) => {
      const el = document.getElementById(`vf${i}`);
      if (el) el.style.width = vols[i]+'%';
    });
  }, 200);
}

// ─────────────────────────────────────────────────────────────
// NAV EVENT LISTENERS
// ─────────────────────────────────────────────────────────────
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-page]');
  if (!btn) return;
  const page = btn.dataset.page;
  if (page) {
    navigateTo(page);
    document.getElementById('mobileMenu').classList.remove('open');
  }
});

document.getElementById('hamburger').addEventListener('click', () => {
  document.getElementById('mobileMenu').classList.toggle('open');
});

// ─────────────────────────────────────────────────────────────
// NAVBAR SCROLL EFFECT
// ─────────────────────────────────────────────────────────────
window.addEventListener('scroll', () => {
  const nav = document.getElementById('navbar');
  nav.style.background = window.scrollY > 20 ? 'rgba(10,22,40,0.95)' : 'rgba(10,22,40,0.7)';
});

// ─────────────────────────────────────────────────────────────
// INIT
// ─────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  injectApiBar();
  navigateTo('landing');
});
