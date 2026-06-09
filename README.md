# A7C — Landing "Capital com alma"

Site estático (HTML/CSS/JS) + **Supabase** para conteúdo dinâmico (newsletter/comentários).
Sem build, sem framework, sem servidor próprio. **Esta pasta (`site/`) é a raiz de deploy.**

---

## Conteúdo da pasta
```
site/
├─ index.html            ← landing long-scroll (a jornada inteira)
├─ post.html             ← leitor de artigo da newsletter (?slug=…)
├─ vercel.json           ← config Vercel (cleanUrls)
├─ README.md             ← este manual
└─ assets/
   ├─ app.css            ← design system + estilos
   ├─ app.js             ← navegação, scrollspy, reveals, newsletter
   ├─ light.js           ← campo de luz âmbar (WebGL, Three via CDN)
   ├─ i18n.js            ← textos em 5 idiomas (IT·PT·EN·ES·LA; padrão IT)
   ├─ nav.js             ← menu mobile (hambúrguer/drawer)
   ├─ supabase.js        ← cliente Supabase (chave pública)
   ├─ portfolio-data.js  ← dados do portfólio (estáticos, multilíngue)
   ├─ portfolio-render.js← grid + filtros do portfólio
   ├─ logo.png
   └─ fonts/             ← General Sans (woff2/woff)
```

> **Dependências externas (precisam de internet):** Three.js e supabase-js são carregados via CDN (jsdelivr). As fontes e o resto são locais.

---

## Opção A — Vercel (recomendado)

O `vercel.json` já está incluído (`cleanUrls: true` → URLs sem `.html`).

### A1. Pelo painel + GitHub (mais comum)
1. Suba o projeto para um repositório no GitHub (veja "GitHub" abaixo).
2. Em **vercel.com → Add New… → Project**, importe o repositório.
3. Em **Configure Project**:
   - **Framework Preset:** `Other`
   - **Root Directory:** `site`  ← (se a pasta `site/` está dentro do repo). Se você subiu **só o conteúdo de `site/`** na raiz do repo, deixe em branco.
   - **Build Command:** deixe vazio · **Output Directory:** deixe vazio (é estático).
4. **Deploy.** Pronto — a Vercel publica e te dá a URL.

### A2. Pela CLI
```bash
npm i -g vercel
cd site
vercel          # responde às perguntas (link/criar projeto); publica um preview
vercel --prod   # publica em produção
```

### A3. Arrastar e soltar (sem repo)
Em **vercel.com/new**, arraste a pasta `site/` inteira para a área de upload. Deploy imediato.

---

## Opção B — GitHub (repositório) e GitHub Pages

### Criar o repositório
```bash
cd site
git init
git add .
git commit -m "A7C landing"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/a7c-site.git
git push -u origin main
```
(Para usar com a Vercel, conecte esse repo no painel — Opção A1.)

### Publicar no GitHub Pages (alternativa à Vercel)
1. No repositório: **Settings → Pages**.
2. **Source:** `Deploy from a branch` → branch `main` → pasta `/ (root)` → **Save**.
3. A URL fica em `https://SEU-USUARIO.github.io/a7c-site/`.

> Observações para o Pages: o `cleanUrls` do `vercel.json` é ignorado (é recurso da Vercel), mas o site funciona normalmente — a navegação usa âncoras (`#tese`, `#manifesto`…) e o leitor de artigo usa `post.html?slug=…`. Se o repo **não** for publicado na raiz do domínio (ex.: `usuario.github.io/a7c-site/`), os caminhos relativos (`assets/…`, `post.html`) continuam funcionando.

---

## Supabase (backend de conteúdo)

- O cliente já está configurado em `assets/supabase.js` com a **chave publishable (pública)** — é seguro versioná-la; a segurança é feita por **RLS** no banco. **Não há variáveis de ambiente a configurar.**
- Tabelas usadas: **`posts`** (newsletter) e **`comments`** (comentários dos artigos).
- O **portfólio é estático** (`assets/portfolio-data.js`) — edite ali para adicionar/alterar empresas.
- Para publicar/editar artigos, use o painel do Supabase (ou o `admin.html` do projeto original, não incluído nesta pasta de deploy).

---

## Domínio próprio
Na Vercel: **Project → Settings → Domains → Add** e aponte o DNS conforme as instruções. No GitHub Pages: **Settings → Pages → Custom domain**.

## Notas
- Idiomas: IT (padrão) · PT · EN · ES · LA — alternáveis no menu; a escolha persiste no navegador.
- Responsivo (desktop/tablet/mobile) e com fallback estático para `prefers-reduced-motion` / dispositivos sem WebGL.
- Pendências conhecidas: `admin.html` (CMS) não incluído aqui; QA fino de copy nos 5 idiomas.
