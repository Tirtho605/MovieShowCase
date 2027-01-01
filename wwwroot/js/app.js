const state = {
  locale: 'en-US',
  seed: '982347120934812',
  likes: 3.7,
  reviews: 1.5,
  view: 'table',
  page: 1,
  pageSize: 20,
  loading: false,
  galleryItems: [],
};

const els = {
  localeSelect: document.getElementById('localeSelect'),
  seedInput: document.getElementById('seedInput'),
  randomSeedBtn: document.getElementById('randomSeedBtn'),
  likesInput: document.getElementById('likesInput'),
  likesVal: document.getElementById('likesVal'),
  reviewsInput: document.getElementById('reviewsInput'),
  reviewsVal: document.getElementById('reviewsVal'),
  tableViewBtn: document.getElementById('tableViewBtn'),
  galleryViewBtn: document.getElementById('galleryViewBtn'),
  tableSection: document.getElementById('tableSection'),
  gallerySection: document.getElementById('gallerySection'),
  tableBody: document.getElementById('tableBody'),
  prevPageBtn: document.getElementById('prevPageBtn'),
  nextPageBtn: document.getElementById('nextPageBtn'),
  pageIndicator: document.getElementById('pageIndicator'),
  galleryGrid: document.getElementById('galleryGrid'),
  scrollSentinel: document.getElementById('scrollSentinel'),
};

// ---------------- Trailer Canvas & Audio Engine ----------------
function renderTrailerFrame(canvas, recipe, progress = 0) {
  const ctx = canvas.getContext('2d');
  const w = (canvas.width = 640);
  const h = (canvas.height = 360);
  const { theme, title, tagline, leadActor } = recipe;

  // Dynamic background gradient
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, theme.bg1);
  grad.addColorStop(1, theme.bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Procedural atmospheric elements (starfield / light streaks)
  ctx.save();
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = theme.accent;
  const count = 28;
  for (let i = 0; i < count; i++) {
    const seedVal = (recipe.clips[0].clipId * 31 + i * 97) % 1000;
    const x = ((seedVal / 1000) * w + progress * (40 + (i % 5) * 30)) % w;
    const y = (i * 53) % h;
    const r = 1.5 + (i % 3) * 1.2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Letterbox cinematic bars
  const barH = 34;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, barH);
  ctx.fillRect(0, h - barH, w, barH);

  // Determine scene text for progress (0 = freeze frame shows title)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let displayText = title.toUpperCase();
  let subText = `${tagline} • ${leadActor}`;
  let alpha = 1;
  let scale = 1;

  if (progress > 0) {
    if (progress < 0.28) {
      displayText = tagline;
      subText = '';
      scale = 0.92 + progress * 0.4;
      alpha = Math.min(1, progress / 0.1);
    } else if (progress < 0.58) {
      displayText = leadActor;
      subText = 'IN';
      scale = 1 + (progress - 0.28) * 0.25;
      alpha = Math.min(1, (progress - 0.28) / 0.1);
    } else {
      displayText = title.toUpperCase();
      subText = 'ONLY IN THEATERS';
      scale = 0.95 + (progress - 0.58) * 0.3;
      alpha = Math.min(1, (progress - 0.58) / 0.1);
    }
  }

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(displayText, 0, 0, w - 80);

  if (subText) {
    ctx.fillStyle = theme.accent;
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText(subText, 0, 38, w - 80);
  }
  ctx.restore();
}

function playTrailer(canvas, recipe) {
  const start = performance.now();
  const duration = recipe.durationMs;

  // Synthesize brief cinematic drone using Web Audio API
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const actx = new AudioCtx();
    const osc = actx.createOscillator();
    const gain = actx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(recipe.audio.baseFreq, actx.currentTime);
    gain.gain.setValueAtTime(0.001, actx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.06, actx.currentTime + 1.0);
    gain.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + duration / 1000);
    osc.connect(gain);
    gain.connect(actx.destination);
    osc.start();
    osc.stop(actx.currentTime + duration / 1000);
  } catch (_) {
    // Audio playback blocked or unavailable
  }

  function step(now) {
    const elapsed = now - start;
    const progress = Math.min(1, elapsed / duration);
    renderTrailerFrame(canvas, recipe, progress);
    if (progress < 1) {
      requestAnimationFrame(step);
    } else {
      renderTrailerFrame(canvas, recipe, 0);
    }
  }
  requestAnimationFrame(step);
}

// ---------------- Data Fetching ----------------
async function fetchPage(page) {
  const params = new URLSearchParams({
    locale: state.locale,
    seed: state.seed,
    page: String(page),
    pageSize: String(state.pageSize),
    likes: String(state.likes),
    reviews: String(state.reviews),
  });
  const res = await fetch(`/api/movies?${params.toString()}`);
  return res.json();
}

async function reloadData() {
  state.page = 1;
  state.galleryItems = [];
  els.pageIndicator.textContent = `Page ${state.page}`;
  els.prevPageBtn.disabled = state.page <= 1;

  if (state.view === 'table') {
    const data = await fetchPage(1);
    renderTable(data.items);
  } else {
    els.galleryGrid.innerHTML = '';
    window.scrollTo({ top: 0 });
    await appendGalleryPage(1);
  }
}

// ---------------- Table View ----------------
function renderTable(items) {
  els.tableBody.innerHTML = '';
  items.forEach((movie) => {
    const tr = document.createElement('tr');
    tr.className = 'movie-row';
    tr.innerHTML = `
      <td>${movie.index}</td>
      <td><strong>${movie.title}</strong></td>
      <td>${movie.actors.join(', ')}</td>
      <td>${movie.year}</td>
      <td>${movie.genre}</td>
    `;

    const detailTr = document.createElement('tr');
    detailTr.className = 'detail-row hidden';
    const td = document.createElement('td');
    td.colSpan = 5;

    const reviewsHtml = movie.reviews.length
      ? movie.reviews.map((r) => `
          <div class="review-card">
            <strong>${r.author}</strong> (${'★'.repeat(r.rating)})<br/>${r.text}
          </div>`).join('')
      : '<p style="color:#94a3b8;">No reviews yet.</p>';

    td.innerHTML = `
      <div class="detail-layout">
        <div class="trailer-box">
          <canvas></canvas>
          <div class="trailer-controls">
            <button class="btn-play">▶ Play Trailer</button>
            <span style="font-size:0.85rem;color:#94a3b8;">Likes: ${movie.likes}</span>
          </div>
        </div>
        <div class="detail-info">
          <h3>${movie.title} (${movie.year})</h3>
          <p style="color:#94a3b8;margin:0.25rem 0 0.75rem;">${movie.genre} • Cast: ${movie.actors.join(', ')}</p>
          <h4>Reviews (${movie.reviews.length})</h4>
          <div class="reviews-list">${reviewsHtml}</div>
        </div>
      </div>
    `;
    detailTr.appendChild(td);

    const canvas = td.querySelector('canvas');
    renderTrailerFrame(canvas, movie.trailer, 0);

    td.querySelector('.btn-play').addEventListener('click', (e) => {
      e.stopPropagation();
      playTrailer(canvas, movie.trailer);
    });

    tr.addEventListener('click', () => {
      detailTr.classList.toggle('hidden');
    });

    els.tableBody.appendChild(tr);
    els.tableBody.appendChild(detailTr);
  });
}

// ---------------- Gallery View ----------------
async function appendGalleryPage(page) {
  if (state.loading) return;
  state.loading = true;
  const data = await fetchPage(page);
  state.page = page;
  state.galleryItems.push(...data.items);

  data.items.forEach((movie) => {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <canvas title="Click to play trailer"></canvas>
      <div class="card-body">
        <strong>#${movie.index} ${movie.title}</strong>
        <div class="card-meta">${movie.year} • ${movie.genre}</div>
        <div style="font-size:0.85rem;">${movie.actors.join(', ')}</div>
        <button class="btn-play toggle-extra" style="margin-top:0.65rem;font-size:0.8rem;">
          Show Likes (${movie.likes}) & Reviews (${movie.reviews.length})
        </button>
        <div class="card-extra hidden">
          ${movie.reviews.map((r) => `<p style="margin-bottom:0.4rem;"><strong>${r.author}:</strong> ${r.text}</p>`).join('') || 'No reviews.'}
        </div>
      </div>
    `;

    const canvas = card.querySelector('canvas');
    renderTrailerFrame(canvas, movie.trailer, 0);
    canvas.addEventListener('click', () => playTrailer(canvas, movie.trailer));

    card.querySelector('.toggle-extra').addEventListener('click', () => {
      card.querySelector('.card-extra').classList.toggle('hidden');
    });

    els.galleryGrid.appendChild(card);
  });

  state.loading = false;
}

const observer = new IntersectionObserver((entries) => {
  if (entries[0].isIntersecting && state.view === 'gallery' && !state.loading) {
    appendGalleryPage(state.page + 1);
  }
}, { rootMargin: '200px' });
observer.observe(els.scrollSentinel);

// ---------------- Event Listeners ----------------
els.localeSelect.addEventListener('change', (e) => { state.locale = e.target.value; reloadData(); });
els.seedInput.addEventListener('input', (e) => { state.seed = e.target.value || '0'; reloadData(); });
els.randomSeedBtn.addEventListener('click', () => {
  const bytes = new Uint32Array(2);
  crypto.getRandomValues(bytes);
  const randSeed = (BigInt(bytes[0]) << 16n | BigInt(bytes[1] & 0xffff)).toString();
  els.seedInput.value = randSeed;
  state.seed = randSeed;
  reloadData();
});
els.likesInput.addEventListener('input', (e) => {
  state.likes = parseFloat(e.target.value) || 0;
  els.likesVal.textContent = state.likes;
  reloadData();
});
els.reviewsInput.addEventListener('input', (e) => {
  state.reviews = parseFloat(e.target.value) || 0;
  els.reviewsVal.textContent = state.reviews;
  reloadData();
});

els.tableViewBtn.addEventListener('click', () => {
  state.view = 'table';
  els.tableViewBtn.classList.add('active');
  els.galleryViewBtn.classList.remove('active');
  els.tableSection.classList.remove('hidden');
  els.gallerySection.classList.add('hidden');
  reloadData();
});

els.galleryViewBtn.addEventListener('click', () => {
  state.view = 'gallery';
  els.galleryViewBtn.classList.add('active');
  els.tableViewBtn.classList.remove('active');
  els.gallerySection.classList.remove('hidden');
  els.tableSection.classList.add('hidden');
  reloadData();
});

els.prevPageBtn.addEventListener('click', async () => {
  if (state.page <= 1) return;
  state.page -= 1;
  els.pageIndicator.textContent = `Page ${state.page}`;
  els.prevPageBtn.disabled = state.page <= 1;
  const data = await fetchPage(state.page);
  renderTable(data.items);
});

els.nextPageBtn.addEventListener('click', async () => {
  state.page += 1;
  els.pageIndicator.textContent = `Page ${state.page}`;
  els.prevPageBtn.disabled = false;
  const data = await fetchPage(state.page);
  renderTable(data.items);
});

// ---------------- Init ----------------
(async function init() {
  const res = await fetch('/api/locales');
  const locales = await res.json();
  els.localeSelect.innerHTML = locales.map((l) => `<option value="${l.code}">${l.label}</option>`).join('');
  state.locale = locales[0].code;
  reloadData();
})();