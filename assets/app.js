/* ==================================================================== *
   A7C — orquestração da landing (nav, scrollspy, luz por seção, reveals,
   count-up, newsletter via Supabase). Roda após i18n.js / nav.js.
 * ==================================================================== */
(function () {
  /* ---- chaves i18n adicionais (manifesto intro) ---- */
  if (window.A7C_I18N && window.A7C_I18N.dict) {
    const extra = {
      it: { 'mani.intro': 'Sette credenze, una sola orbita.' },
      pt: { 'mani.intro': 'Sete crenças, uma só órbita.' },
      en: { 'mani.intro': 'Seven beliefs, one orbit.' },
      es: { 'mani.intro': 'Siete creencias, una sola órbita.' },
      la: { 'mani.intro': 'Septem fides, una orbita.' },
    };
    Object.keys(extra).forEach((l) => { if (window.A7C_I18N.dict[l]) Object.assign(window.A7C_I18N.dict[l], extra[l]); });
  }

  const lerp = (a, b, t) => a + (b - a) * t;

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  ready(function () {
    const nav = document.getElementById('nav');
    const bar = document.querySelector('.progress span');
    const maniProg = document.getElementById('maniProgress');
    const maniSection = document.getElementById('manifesto');

    /* ---- nav tint + barra de progresso (rAF-throttled) ---- */
    let scrollTick = false;
    function onScrollRaf() {
      scrollTick = false;
      const y = scrollY || 0;
      nav.classList.toggle('is-scrolled', y > 24);
      const max = document.documentElement.scrollHeight - innerHeight;
      const p = max > 0 ? y / max : 0;
      if (bar) bar.style.transform = 'scaleX(' + p.toFixed(4) + ')';
      if (maniProg && maniSection) {
        const r = maniSection.getBoundingClientRect();
        const seen = Math.min(1, Math.max(0, (innerHeight * 0.5 - r.top) / r.height));
        maniProg.style.transform = 'scaleY(' + seen.toFixed(3) + ')';
      }
    }
    addEventListener('scroll', () => { if (!scrollTick) { scrollTick = true; requestAnimationFrame(onScrollRaf); } }, { passive: true });
    onScrollRaf();


    /* ---- reveal on scroll ---- */
    const revEls = Array.from(document.querySelectorAll('.reveal'));
    const inView = (el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight * 0.94 && r.bottom > 0; };
    requestAnimationFrame(() => revEls.forEach((e) => { if (inView(e)) e.classList.add('in'); }));
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
      }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
      revEls.forEach((e) => { if (!e.classList.contains('in')) io.observe(e); });
    } else { revEls.forEach((e) => e.classList.add('in')); }
    addEventListener('load', () => setTimeout(() => revEls.forEach((e) => e.classList.add('in')), 500));

    /* ---- scrollspy: link ativo + intensidade/tema da luz por seção ---- */
    const LIGHT = {
      hero:       { intensity: 1.00, theme: 0, mouse: 0.55 },
      manifesto:  { intensity: 0.95, theme: 0, mouse: 0.22 },
      tese:       { intensity: 0.28, theme: 0, mouse: 0.10 },
      portfolio:  { intensity: 0.24, theme: 0, mouse: 0.10 },
      sobre:      { intensity: 0.28, theme: 0, mouse: 0.10 },
      newsletter: { intensity: 0.24, theme: 0, mouse: 0.10 },
      contato:    { intensity: 0.86, theme: 0, mouse: 0.40 },
    };
    const sections = Array.from(document.querySelectorAll('.section[id]'));
    const navLinks = Array.from(document.querySelectorAll('.nav-links a'));
    let current = 'hero';
    function setActive(id) {
      if (id === current) return; current = id;
      navLinks.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === '#' + id));
      const L = LIGHT[id]; if (L && window.A7CLight) window.A7CLight.set(L);
    }
    if ('IntersectionObserver' in window) {
      const spy = new IntersectionObserver((entries) => {
        // pega a seção mais visível
        let best = null, ratio = 0;
        entries.forEach((e) => { if (e.isIntersecting && e.intersectionRatio > ratio) { ratio = e.intersectionRatio; best = e.target.id; } });
        if (best) setActive(best);
      }, { threshold: [0.25, 0.5, 0.75], rootMargin: '-20% 0px -20% 0px' });
      sections.forEach((s) => spy.observe(s));

      // ápice Vênus → tema brasa enquanto visível
      const apex = document.querySelector('.act--apex');
      if (apex) {
        const apexIO = new IntersectionObserver((entries) => {
          entries.forEach((e) => {
            if (window.A7CLight) window.A7CLight.set(e.isIntersecting
              ? { intensity: 1.0, theme: 1, mouse: 0.22 }
              : { intensity: LIGHT.manifesto.intensity, theme: 0, mouse: LIGHT.manifesto.mouse });
          });
        }, { threshold: 0.6 });
        apexIO.observe(apex);
      }
    }

    /* ---- count-up dos números ---- */
    function countUp(el) {
      const target = parseFloat(el.dataset.count);
      const suffix = el.dataset.countSuffix || '';
      if (el.dataset.countPlain === '1') { el.textContent = target + suffix; return; }
      const dur = 1400, t0 = performance.now();
      function tick(now) {
        const k = Math.min(1, (now - t0) / dur);
        const e = 1 - Math.pow(1 - k, 3);
        el.textContent = Math.round(target * e) + suffix;
        if (k < 1) requestAnimationFrame(tick); else el.textContent = target + suffix;
      }
      requestAnimationFrame(tick);
    }
    const counters = Array.from(document.querySelectorAll('[data-count]'));
    if ('IntersectionObserver' in window) {
      const cio = new IntersectionObserver((entries) => {
        entries.forEach((e) => { if (e.isIntersecting) { countUp(e.target); cio.unobserve(e.target); } });
      }, { threshold: 0.6 });
      counters.forEach((c) => cio.observe(c));
    } else { counters.forEach(countUp); }

    /* ---- destaque de palavras-chave (números + palavra-alma) em âmbar ---- */
    function emphasize() {
      document.querySelectorAll('[data-hl]').forEach((el) => {
        const mode = el.getAttribute('data-hl');
        let s = el.textContent.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        if (mode === 'last') {
          s = s.replace(/([\p{L}À-ɏ'’]+)(\W*)$/u, '<span class="hi">$1</span>$2');
        } else {
          s = s.replace(/(\d[\d. ]*\+?)/g, '<span class="hi">$1</span>');
        }
        el.innerHTML = s;
      });
    }
    emphasize();
    document.addEventListener('a7c:lang', emphasize);

    /* ---- newsletter (Supabase) ---- */
    function curLang() { try { return localStorage.getItem('a7c.lang') || 'it'; } catch (e) { return 'it'; } }
    function t(k) { try { const d = window.A7C_I18N && window.A7C_I18N.dict[curLang()]; return (d && d[k]) || k; } catch (e) { return k; } }
    function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
    function fmtDate(str) {
      if (!str) return '';
      const loc = { pt: 'pt-BR', it: 'it-IT', en: 'en-US', es: 'es-ES', la: 'la' }[curLang()] || 'pt-BR';
      try { return new Intl.DateTimeFormat(loc, { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(str)); }
      catch (e) { return str.slice(0, 10); }
    }
    async function loadPosts() {
      const list = document.getElementById('posts-list');
      if (!list || !window._sb) return;
      try {
        const res = await window._sb.from('posts').select('slug, title, subtitle, published_at').eq('status', 'published').order('published_at', { ascending: false });
        if (res.error) throw res.error;
        const posts = res.data || [];
        if (!posts.length) { list.innerHTML = '<p class="posts-state">' + esc(t('news.empty')) + '</p>'; return; }
        list.innerHTML = posts.map((p) => {
          const sub = p.subtitle ? '<p class="post-sub">' + esc(p.subtitle) + '</p>' : '';
          return '<a href="post.html?slug=' + esc(p.slug) + '" class="post-item">'
            + '<span class="post-date">' + fmtDate(p.published_at) + '</span>'
            + '<h3 class="post-title">' + esc(p.title) + '</h3>' + sub
            + '<span class="post-cta"><span>' + esc(t('news.read')) + '</span> <span class="post-arr">→</span></span></a>';
        }).join('');
      } catch (e) {
        list.innerHTML = '<p class="posts-state">' + esc(t('news.empty')) + '</p>';
      }
    }
    loadPosts();
    document.addEventListener('a7c:lang', loadPosts);
  });
})();
