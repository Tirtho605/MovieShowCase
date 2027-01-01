(() => {
    const els = {
        locale: document.getElementById('localeSelect') || document.querySelector('select[id*="locale" i], select[id*="lang" i]'),
        seed: document.getElementById('seedInput') || document.querySelector('input[id*="seed" i]'),
        randomSeed: document.getElementById('randomSeedBtn') || document.querySelector('button[id*="random" i], button[id*="seed" i]'),
        likes: document.getElementById('likesInput') || document.querySelector('input[id*="like" i]'),
        reviews: document.getElementById('reviewsInput') || document.querySelector('input[id*="review" i]'),
        tableBtn: document.getElementById('tableViewBtn') || document.querySelector('button[data-view="table"], button[id*="table" i]'),
        galleryBtn: document.getElementById('galleryViewBtn') || document.querySelector('button[data-view="gallery"], button[id*="gallery" i]'),
        container: document.getElementById('contentContainer') || document.getElementById('moviesContainer') || document.querySelector('main')
    };

    const state = {
        view: 'table', // 'table' | 'gallery'
        locale: els.locale?.value || 'en-US',
        seed: els.seed?.value || '198731105407615',
        likes: parseFloat(els.likes?.value ?? '3.7'),
        reviews: parseFloat(els.reviews?.value ?? '1.5'),
        page: 1,
        pageSize: 10,
        isLoading: false,
        hasMore: true,
        expandedRows: new Set()
    };

    // --- Helpers ---
    function generate48BitSeed() {
        const high = Math.floor(Math.random() * 0x10000);
        const low = Math.floor(Math.random() * 0x100000000);
        return (BigInt(high) * 4294967296n + BigInt(low)).toString();
    }

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function getActorsText(movie) {
        if (Array.isArray(movie.actors)) return movie.actors.join(', ');
        if (Array.isArray(movie.cast)) return movie.cast.join(', ');
        return String(movie.actors || movie.cast || '');
    }

    function getReviewsList(movie) {
        return Array.isArray(movie.reviews) ? movie.reviews : [];
    }

    function getLikesCount(movie) {
        if (typeof movie.likes === 'number') return movie.likes;
        if (typeof movie.likeCount === 'number') return movie.likeCount;
        return 0;
    }

    // --- Deterministic Trailer Palette ---
    function getPalette(title) {
        const palettes = [
            ['#0f172a', '#1e3a8a', '#38bdf8'],
            ['#1e1b4b', '#581c87', '#c084fc'],
            ['#052e16', '#065f46', '#34d399'],
            ['#450a0a', '#991b1b', '#f87171'],
            ['#1c1917', '#78350f', '#fbbf24']
        ];
        const hash = Array.from(title || 'Movie').reduce((a, c) => a + c.charCodeAt(0), 0);
        return palettes[hash % palettes.length];
    }

    // --- Static Freeze Frame ---
    function drawFreezeFrame(canvas, movie) {
        const ctx = canvas.getContext('2d');
        const w = canvas.width;
        const h = canvas.height;
        const [c1, c2, accent] = getPalette(movie.title);

        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, c1);
        grad.addColorStop(1, c2);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, 24);
        ctx.fillRect(0, h - 24, w, 24);

        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.25;
        for (let i = 0; i < 14; i++) {
            const x = (i * 57) % w;
            const y = 30 + ((i * 39) % (h - 60));
            ctx.beginPath();
            ctx.arc(x, y, 2 + (i % 3), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 20px system-ui, sans-serif';
        ctx.fillText((movie.title || 'MOVIE').toUpperCase().slice(0, 32), w / 2, h / 2 - 8);

        ctx.fillStyle = accent;
        ctx.font = '12px system-ui, sans-serif';
        ctx.fillText(`${movie.year || ''} • ${(movie.genre || '').toUpperCase()}`, w / 2, h / 2 + 18);
    }

    // --- Animated Trailer -> Real HTML5 <video controls> via MediaRecorder ---
    async function playAnimatedTrailer(canvas, movie, progressBarEl, timeEl, playBtnEl, overlayEl) {
        if (canvas._trailerRaf) cancelAnimationFrame(canvas._trailerRaf);
        if (overlayEl) overlayEl.style.display = 'none';
        if (playBtnEl) {
            playBtnEl.disabled = true;
            playBtnEl.textContent = '⏳ Rendering video...';
        }

        const wrapper = canvas.parentElement;
        const oldVideo = wrapper.querySelector('video');
        if (oldVideo) oldVideo.remove();
        canvas.style.display = 'block';

        const ctx = canvas.getContext('2d');
        const w = canvas.width;
        const h = canvas.height;
        const duration = 6000; // 6 seconds
        const [c1, c2, accent] = getPalette(movie.title);

        let stream = canvas.captureStream(30);
        let actx = null;
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) {
                actx = new AudioCtx();
                const dest = actx.createMediaStreamDestination();
                const now = actx.currentTime;
                [110, 164.81, 220].forEach((freq) => {
                    const osc = actx.createOscillator();
                    const gain = actx.createGain();
                    osc.type = 'triangle';
                    osc.frequency.setValueAtTime(freq, now);
                    gain.gain.setValueAtTime(0.001, now);
                    gain.gain.exponentialRampToValueAtTime(0.04, now + 0.6);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + duration / 1000);
                    osc.connect(gain);
                    gain.connect(dest);
                    osc.start(now);
                    osc.stop(now + duration / 1000 + 0.1);
                });
                dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
            }
        } catch (_) { /* audio optional */ }

        let recorder = null;
        const chunks = [];
        try {
            const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
                ? 'video/webm;codecs=vp9,opus'
                : 'video/webm';
            recorder = new MediaRecorder(stream, { mimeType });
            recorder.ondataavailable = (e) => {
                if (e.data && e.data.size > 0) chunks.push(e.data);
            };
        } catch (_) {
            recorder = null;
        }

        const startTime = performance.now();
        if (recorder) recorder.start();

        function drawFrame(now) {
            const elapsed = now - startTime;
            const p = Math.min(elapsed / duration, 1);

            const grad = ctx.createLinearGradient(0, 0, w, h);
            grad.addColorStop(0, c1);
            grad.addColorStop(1, c2);
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, w, h);

            ctx.fillStyle = accent;
            for (let i = 0; i < 18; i++) {
                const x = ((i * 73 + elapsed * (0.04 + (i % 4) * 0.01)) % (w + 20)) - 10;
                const y = ((i * 41) % h) + Math.sin(elapsed * 0.003 + i) * 10;
                ctx.globalAlpha = 0.28;
                ctx.beginPath();
                ctx.arc(x, y, 2 + (i % 3), 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.globalAlpha = 1;

            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, w, 24);
            ctx.fillRect(0, h - 24, w, 24);

            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            if (p < 0.28) {
                ctx.globalAlpha = Math.min(1, Math.sin((p / 0.28) * Math.PI) * 1.4);
                ctx.fillStyle = accent;
                ctx.font = 'bold 14px system-ui, sans-serif';
                ctx.fillText(`A ${(movie.genre || 'FEATURE').toUpperCase()} FILM`, w / 2, h / 2 - 14);
                ctx.fillStyle = '#fff';
                ctx.font = '13px system-ui, sans-serif';
                ctx.fillText(`RELEASED ${movie.year || ''}`, w / 2, h / 2 + 12);
            } else if (p < 0.56) {
                ctx.globalAlpha = Math.min(1, Math.sin(((p - 0.28) / 0.28) * Math.PI) * 1.4);
                ctx.fillStyle = '#fff';
                ctx.font = 'bold 18px system-ui, sans-serif';
                ctx.fillText('STARRING', w / 2, h / 2 - 20);
                ctx.fillStyle = accent;
                ctx.font = '13px system-ui, sans-serif';
                ctx.fillText(getActorsText(movie).slice(0, 48), w / 2, h / 2 + 10);
            } else if (p < 0.85) {
                const scale = 0.92 + ((p - 0.56) / 0.29) * 0.14;
                ctx.save();
                ctx.translate(w / 2, h / 2);
                ctx.scale(scale, scale);
                ctx.fillStyle = '#fff';
                ctx.font = 'bold 22px system-ui, sans-serif';
                ctx.fillText((movie.title || 'MOVIE').toUpperCase().slice(0, 30), 0, -6);
                ctx.fillStyle = accent;
                ctx.font = '12px system-ui, sans-serif';
                ctx.fillText(`${movie.genre || ''} • ${movie.year || ''}`, 0, 20);
                ctx.restore();
            } else {
                ctx.fillStyle = '#fff';
                ctx.font = 'bold 22px system-ui, sans-serif';
                ctx.fillText('COMING SOON', w / 2, h / 2 - 8);
                ctx.fillStyle = accent;
                ctx.font = '13px system-ui, sans-serif';
                ctx.fillText((movie.title || '').slice(0, 34), w / 2, h / 2 + 18);
            }
            ctx.globalAlpha = 1;

            if (progressBarEl) progressBarEl.style.width = `${(p * 100).toFixed(1)}%`;
            if (timeEl) timeEl.textContent = `0:0${Math.min(6, Math.floor(elapsed / 1000))} / 0:06`;

            if (p < 1) {
                canvas._trailerRaf = requestAnimationFrame(drawFrame);
            } else {
                canvas._trailerRaf = null;
                if (recorder && recorder.state !== 'inactive') {
                    recorder.stop();
                } else {
                    if (playBtnEl) {
                        playBtnEl.disabled = false;
                        playBtnEl.textContent = '↻ Replay Trailer';
                    }
                    if (overlayEl) {
                        overlayEl.style.display = 'flex';
                        overlayEl.querySelector('span').textContent = '↻ Replay Trailer';
                    }
                }
            }
        }

        if (recorder) {
            recorder.onstop = () => {
                if (actx) actx.close().catch(() => {});
                const blob = new Blob(chunks, { type: 'video/webm' });
                const url = URL.createObjectURL(blob);

                const video = document.createElement('video');
                video.src = url;
                video.controls = true;
                video.autoplay = true;
                video.playsInline = true;
                video.style.cssText = 'width:100%;height:auto;display:block;background:#000;';

                canvas.style.display = 'none';
                wrapper.appendChild(video);

                if (playBtnEl) {
                    playBtnEl.disabled = false;
                    playBtnEl.textContent = '↻ Regenerate Video';
                }
            };
        }

        canvas._trailerRaf = requestAnimationFrame(drawFrame);
    }

    // --- Reusable Trailer Widget ---
    function createTrailerWidget(movie, width = 480, height = 250) {
        const outer = document.createElement('div');
        outer.style.width = '100%';
        outer.style.maxWidth = `${width}px`;

        const wrapper = document.createElement('div');
        wrapper.className = 'trailer-wrapper';

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        drawFreezeFrame(canvas, movie);

        const overlay = document.createElement('div');
        overlay.className = 'trailer-play-overlay';
        overlay.innerHTML = '<span>▶ Play Trailer</span>';

        const controls = document.createElement('div');
        controls.className = 'trailer-controls';
        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.textContent = '▶ Play Trailer';
        const progress = document.createElement('div');
        progress.className = 'trailer-progress';
        const progressBar = document.createElement('div');
        progressBar.className = 'trailer-progress-bar';
        progress.appendChild(progressBar);
        const timeEl = document.createElement('span');
        timeEl.textContent = '0:00 / 0:06';

        controls.append(playBtn, progress, timeEl);

        const start = (e) => {
            e.stopPropagation();
            playAnimatedTrailer(canvas, movie, progressBar, timeEl, playBtn, overlay);
        };

        overlay.addEventListener('click', start);
        playBtn.addEventListener('click', start);

        wrapper.append(canvas, overlay);
        outer.append(wrapper, controls);
        return outer;
    }

    // --- API Fetch ---
    async function fetchMovies(page) {
        const params = new URLSearchParams({
            locale: state.locale,
            seed: state.seed,
            page: String(page),
            pageSize: String(state.pageSize),
            likes: String(isNaN(state.likes) ? 0 : state.likes),
            reviews: String(isNaN(state.reviews) ? 0 : state.reviews)
        });

        const res = await fetch(`/api/movies?${params.toString()}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        return Array.isArray(data) ? data : (data.items || data.movies || []);
    }

    // --- Render Table View ---
    async function renderTableView() {
        if (!els.container) return;
        state.isLoading = true;
        try {
            const movies = await fetchMovies(state.page);
            els.container.innerHTML = '';

            const table = document.createElement('table');
            table.innerHTML = `
                <thead>
                    <tr>
                        <th>#</th>
                        <th>Title</th>
                        <th>Actors</th>
                        <th>Year</th>
                        <th>Genre</th>
                    </tr>
                </thead>
                <tbody></tbody>
            `;
            const tbody = table.querySelector('tbody');

            movies.forEach((movie, idx) => {
                const indexNum = movie.index ?? ((state.page - 1) * state.pageSize + idx + 1);
                const tr = document.createElement('tr');
                tr.className = 'movie-row';
                tr.innerHTML = `
                    <td>${indexNum}</td>
                    <td><strong>${escapeHtml(movie.title)}</strong></td>
                    <td>${escapeHtml(getActorsText(movie))}</td>
                    <td>${escapeHtml(movie.year)}</td>
                    <td>${escapeHtml(movie.genre)}</td>
                `;

                const detailTr = document.createElement('tr');
                detailTr.className = state.expandedRows.has(indexNum) ? 'detail-row' : 'detail-row hidden';
                const detailTd = document.createElement('td');
                detailTd.colSpan = 5;
                detailTd.style.padding = '1rem';

                const layout = document.createElement('div');
                layout.style.display = 'flex';
                layout.style.flexWrap = 'wrap';
                layout.style.gap = '1.25rem';
                layout.style.alignItems = 'flex-start';

                const trailerWidget = createTrailerWidget(movie, 420, 220);

                const info = document.createElement('div');
                info.style.flex = '1';
                info.style.minWidth = '240px';
                const reviews = getReviewsList(movie);
                const likesCount = getLikesCount(movie);

                info.innerHTML = `
                    <h3 style="margin-bottom:0.25rem;">${escapeHtml(movie.title)} (${escapeHtml(movie.year)})</h3>
                    <p style="color:#94a3b8;font-size:0.9rem;margin-bottom:0.75rem;">${escapeHtml(movie.genre)} • Cast: ${escapeHtml(getActorsText(movie))}</p>
                    <p style="margin-bottom:0.75rem;"><strong>Likes:</strong> ${likesCount}</p>
                    <h4 style="margin-bottom:0.4rem;">Reviews (${reviews.length})</h4>
                    <div class="reviews-list">
                        ${reviews.length === 0
                            ? '<p style="color:#94a3b8;font-size:0.85rem;">No reviews yet.</p>'
                            : reviews.map((r) => `
                                <div style="margin-bottom:0.6rem;padding:0.5rem 0.75rem;background:#0f172a;border-radius:6px;border:1px solid #334155;">
                                    <strong>${escapeHtml(r.author || 'Viewer')}</strong>
                                    <span style="color:#fbbf24;margin-left:0.4rem;">${'★'.repeat(Math.max(1, Math.min(5, r.rating || 5)))}</span>
                                    <p style="font-size:0.85rem;margin-top:0.2rem;color:#e2e8f0;">${escapeHtml(r.text || r.comment || '')}</p>
                                </div>
                            `).join('')}
                    </div>
                `;

                layout.append(trailerWidget, info);
                detailTd.appendChild(layout);
                detailTr.appendChild(detailTd);

                tr.addEventListener('click', () => {
                    const isHidden = detailTr.classList.toggle('hidden');
                    if (isHidden) state.expandedRows.delete(indexNum);
                    else state.expandedRows.add(indexNum);
                });

                tbody.append(tr, detailTr);
            });

            const pagination = document.createElement('div');
            pagination.className = 'pagination';
            pagination.style.cssText = 'display:flex;align-items:center;gap:0.75rem;margin-top:1rem;';
            pagination.innerHTML = `
                <button type="button" id="prevPageBtn" ${state.page <= 1 ? 'disabled' : ''}>← Previous</button>
                <span>Page ${state.page}</span>
                <button type="button" id="nextPageBtn">Next →</button>
            `;

            pagination.querySelector('#prevPageBtn')?.addEventListener('click', () => {
                if (state.page > 1) {
                    state.page--;
                    state.expandedRows.clear();
                    renderTableView();
                }
            });
            pagination.querySelector('#nextPageBtn')?.addEventListener('click', () => {
                state.page++;
                state.expandedRows.clear();
                renderTableView();
            });

            els.container.append(table, pagination);
        } catch (err) {
            els.container.innerHTML = `<p style="color:#f87171;">Failed to load movies: ${escapeHtml(err.message)}</p>`;
        } finally {
            state.isLoading = false;
        }
    }

    // --- Render Gallery View (Infinite Scroll) ---
    function createGalleryCard(movie, indexNum) {
        const card = document.createElement('div');
        card.style.cssText = 'background:#1e293b;border:1px solid #334155;border-radius:10px;overflow:hidden;display:flex;flex-direction:column;';

        const trailerWidget = createTrailerWidget(movie, 400, 210);

        const body = document.createElement('div');
        body.style.cssText = 'padding:0.9rem;display:flex;flex-direction:column;gap:0.35rem;';

        const reviews = getReviewsList(movie);
        const likesCount = getLikesCount(movie);

        body.innerHTML = `
            <div style="font-weight:700;font-size:1rem;">#${indexNum} ${escapeHtml(movie.title)}</div>
            <div style="color:#94a3b8;font-size:0.85rem;">${escapeHtml(movie.year)} • ${escapeHtml(movie.genre)}</div>
            <div style="color:#cbd5e1;font-size:0.85rem;">${escapeHtml(getActorsText(movie))}</div>
            <button type="button" class="toggle-meta-btn" style="margin-top:0.5rem;align-self:flex-start;padding:0.3rem 0.65rem;background:#334155;color:#f8fafc;border:1px solid #475569;border-radius:6px;cursor:pointer;font-size:0.8rem;">
                Show Likes (${likesCount}) & Reviews (${reviews.length})
            </button>
            <div class="meta-details hidden" style="margin-top:0.5rem;padding-top:0.5rem;border-top:1px solid #334155;font-size:0.82rem;">
                <div style="margin-bottom:0.4rem;"><strong>Likes:</strong> ${likesCount}</div>
                ${reviews.length === 0
                    ? '<div style="color:#94a3b8;">No reviews yet.</div>'
                    : reviews.map((r) => `
                        <div style="margin-bottom:0.4rem;padding:0.4rem;background:#0f172a;border-radius:5px;">
                            <strong>${escapeHtml(r.author || 'Viewer')}</strong>
                            <span style="color:#fbbf24;"> ${'★'.repeat(Math.max(1, Math.min(5, r.rating || 5)))}</span>
                            <div style="color:#e2e8f0;margin-top:0.15rem;">${escapeHtml(r.text || r.comment || '')}</div>
                        </div>
                    `).join('')}
            </div>
        `;

        const toggleBtn = body.querySelector('.toggle-meta-btn');
        const metaDetails = body.querySelector('.meta-details');
        toggleBtn?.addEventListener('click', () => {
            const isHidden = metaDetails.classList.toggle('hidden');
            toggleBtn.textContent = isHidden
                ? `Show Likes (${likesCount}) & Reviews (${reviews.length})`
                : `Hide Likes (${likesCount}) & Reviews (${reviews.length})`;
        });

        card.append(trailerWidget, body);
        return card;
    }

    async function loadMoreGallery() {
        if (state.isLoading || !state.hasMore || state.view !== 'gallery') return;
        const grid = document.getElementById('galleryGrid');
        if (!grid) return;

        state.isLoading = true;
        try {
            const movies = await fetchMovies(state.page);
            if (movies.length === 0) {
                state.hasMore = false;
                return;
            }
            movies.forEach((movie, idx) => {
                const indexNum = movie.index ?? ((state.page - 1) * state.pageSize + idx + 1);
                grid.appendChild(createGalleryCard(movie, indexNum));
            });
            state.page++;
        } catch (err) {
            console.error('Gallery load error:', err);
        } finally {
            state.isLoading = false;
        }
    }

    async function resetAndRenderGallery() {
        if (!els.container) return;
        state.page = 1;
        state.hasMore = true;
        els.container.innerHTML = '';

        const grid = document.createElement('div');
        grid.id = 'galleryGrid';
        grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:1rem;';
        els.container.appendChild(grid);

        window.scrollTo({ top: 0, behavior: 'auto' });
        await loadMoreGallery();
    }

    function refreshView() {
        state.page = 1;
        state.expandedRows.clear();
        if (state.view === 'table') {
            renderTableView();
        } else {
            resetAndRenderGallery();
        }
    }

    // --- Event Listeners ---
    els.locale?.addEventListener('change', (e) => {
        state.locale = e.target.value;
        refreshView();
    });

    els.seed?.addEventListener('input', (e) => {
        state.seed = e.target.value.trim() || '0';
        refreshView();
    });

    els.randomSeed?.addEventListener('click', () => {
        const newSeed = generate48BitSeed();
        state.seed = newSeed;
        if (els.seed) els.seed.value = newSeed;
        refreshView();
    });

    els.likes?.addEventListener('input', (e) => {
        state.likes = Math.max(0, Math.min(10, parseFloat(e.target.value) || 0));
        refreshView();
    });

    els.reviews?.addEventListener('input', (e) => {
        state.reviews = Math.max(0, Math.min(10, parseFloat(e.target.value) || 0));
        refreshView();
    });

    els.tableBtn?.addEventListener('click', () => {
        state.view = 'table';
        els.tableBtn?.classList.add('active');
        els.galleryBtn?.classList.remove('active');
        refreshView();
    });

    els.galleryBtn?.addEventListener('click', () => {
        state.view = 'gallery';
        els.galleryBtn?.classList.add('active');
        els.tableBtn?.classList.remove('active');
        refreshView();
    });

    window.addEventListener('scroll', () => {
        if (state.view !== 'gallery') return;
        const nearBottom = window.innerHeight + window.scrollY >= document.body.offsetHeight - 400;
        if (nearBottom) loadMoreGallery();
    });

    // Ensure language dropdown is populated and wide enough
    if (els.locale && els.locale.options.length === 0) {
        els.locale.innerHTML = `
            <option value="en-US">English (USA)</option>
            <option value="de-DE">Deutsch (Deutschland)</option>
        `;
        els.locale.value = state.locale || 'en-US';
    }
    if (els.locale) {
        els.locale.style.minWidth = '180px';
    }

    // Initial load
    refreshView();
})();