/* ============================================================
   Achers Games Launcher — сайт
   Данные загружаются напрямую из репозитория данных лаунчера:
   https://github.com/AppleTT5/Achers-Game-Launcher-Data
   (те же games.json и news.json, что использует лаунчер)
   ============================================================ */

'use strict';

// --- Источники данных (как в config.py лаунчера) ---
const DATA_BASE = 'https://raw.githubusercontent.com/AppleTT5/Achers-Game-Launcher-Data/main';
const GAMES_URL = DATA_BASE + '/games.json';
const NEWS_URL = DATA_BASE + '/news.json';

// Ссылка на установщик лаунчера (раздел «Скачать лаунчер»)
const LAUNCHER_DOWNLOAD_URL = 'https://github.com/AppleTT5/Achers-Game-Launcher-Data/releases/download/InstalationFileV1.0.0/InstalerGamesLauncher.exe';

// --- Состояние приложения ---
const state = {
  games: [],
  news: [],
  gamesLoaded: false,
  newsLoaded: false,
};

// ============================================================
// Утилиты
// ============================================================

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatSize(mb) {
  const n = Number(mb);
  if (!isFinite(n) || n <= 0) return '—';
  if (n >= 1024) {
    const gb = n / 1024;
    return (Number.isInteger(gb) ? gb : gb.toFixed(1)) + ' ГБ';
  }
  return (Number.isInteger(n) ? n : n.toFixed(1)) + ' МБ';
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  }).format(d);
}

function isNewNews(iso) {
  if (!iso) return false;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return false;
  return (Date.now() - d.getTime()) < 7 * 24 * 60 * 60 * 1000; // свежее 7 дней
}

function eventTypeLabel(type) {
  switch (type) {
    case 'update': return 'Обновление';
    case 'release': return 'Релиз';
    case 'announcement': return 'Анонс';
    default: return 'Новость';
  }
}

function productName(id) {
  if (!id || id === 'launcher') return 'Лаунчер';
  const game = state.games.find(function (g) { return g.id === id; });
  return game ? game.title.trim() : id;
}

function isOriginalAuthor(author) {
  return String(author || '').trim() === 'Achers';
}

// ============================================================
// Мини-рендерер Markdown для статей новостей
// (заголовки, списки, цитаты, таблицы, картинки, ссылки, **жирный**)
// ============================================================

function mdInline(text) {
  var s = escapeHtml(text);
  var codeSpans = [];

  // Код `...` защищаем плейсхолдерами, чтобы содержимое не форматировалось
  s = s.replace(/`([^`]+)`/g, function (_, code) {
    codeSpans.push(code);
    return '\u0000C' + (codeSpans.length - 1) + '\u0000';
  });

  // Картинки ![alt](url)
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, function (_, alt, url) {
    return '<img src="' + url + '" alt="' + alt + '" loading="lazy">';
  });

  // Ссылки [text](url)
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, text, url) {
    return '<a href="' + url + '" target="_blank" rel="noopener">' + text + '</a>';
  });

  // Жирный и курсив
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  s = s.replace(/\*([^*\n]+)\*/g, '<i>$1</i>');

  // Восстанавливаем код
  s = s.replace(/\u0000C(\d+)\u0000/g, function (_, idx) {
    return '<code>' + codeSpans[Number(idx)] + '</code>';
  });

  return s;
}

function mdTableRow(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); });
}

function isTableSeparator(line) {
  return /^\s*\|[\s:|-]+\|\s*$/.test(line);
}

function mdToHtml(md) {
  var lines = String(md).replace(/\r\n?/g, '\n').split('\n');
  var out = [];
  var i = 0;

  while (i < lines.length) {
    var line = lines[i];

    // Пустая строка
    if (!line.trim()) { i++; continue; }

    // Горизонтальная линия ---
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { out.push('<hr>'); i++; continue; }

    // Заголовки #
    var h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      var lvl = Math.min(h[1].length + 1, 5); // # статьи -> h2, чтобы не конфликтовать с h1-заголовком
      out.push('<h' + lvl + '>' + mdInline(h[2]) + '</h' + lvl + '>');
      i++;
      continue;
    }

    // Таблица | a | b | с разделителем |---|---|
    if (/^\s*\|.*\|\s*$/.test(line) && (i + 1) < lines.length && isTableSeparator(lines[i + 1])) {
      var head = mdTableRow(line);
      i += 2;
      var rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        rows.push(mdTableRow(lines[i]));
        i++;
      }
      out.push(
        '<table><thead><tr>' +
        head.map(function (c) { return '<th>' + mdInline(c) + '</th>'; }).join('') +
        '</tr></thead><tbody>' +
        rows.map(function (r) {
          return '<tr>' + r.map(function (c) { return '<td>' + mdInline(c) + '</td>'; }).join('') + '</tr>';
        }).join('') +
        '</tbody></table>'
      );
      continue;
    }

    // Цитата >
    if (/^\s*>\s?/.test(line)) {
      var quote = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      out.push('<blockquote>' + mdInline(quote.join(' ')) + '</blockquote>');
      continue;
    }

    // Маркированный список - / *
    if (/^\s*[-*]\s+/.test(line)) {
      var ul = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        ul.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      out.push('<ul>' + ul.map(function (li) { return '<li>' + mdInline(li) + '</li>'; }).join('') + '</ul>');
      continue;
    }

    // Нумерованный список 1. / 1)
    if (/^\s*\d+[.)]\s+/.test(line)) {
      var ol = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        ol.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i++;
      }
      out.push('<ol>' + ol.map(function (li) { return '<li>' + mdInline(li) + '</li>'; }).join('') + '</ol>');
      continue;
    }

    // Абзац: собираем строки до следующей блочной конструкции
    var para = [line];
    i++;
    while (
      i < lines.length && lines[i].trim() &&
      !/^\s*(#{1,6}\s|>|-{3,}|\*{3,})/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^\s*\|/.test(lines[i])
    ) {
      para.push(lines[i]);
      i++;
    }
    out.push('<p>' + mdInline(para.join(' ')) + '</p>');
  }

  return out.join('\n');
}

// ============================================================
// Навигация (hash-роутер: #/catalog, #/news, #/download)
// ============================================================

const VIEWS = ['catalog', 'news', 'download'];

function currentView() {
  var v = (location.hash || '').replace(/^#\/?/, '');
  return VIEWS.indexOf(v) !== -1 ? v : 'catalog';
}

function route() {
  var view = currentView();
  VIEWS.forEach(function (name) {
    document.getElementById('view-' + name).classList.toggle('hidden', name !== view);
  });
  document.querySelectorAll('.nav-btn').forEach(function (btn) {
    btn.classList.toggle('active', btn.getAttribute('data-view') === view);
  });
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', route);

// ============================================================
// Загрузка данных
// ============================================================

function fetchJson(url) {
  return fetch(url).then(function (resp) {
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    return resp.json();
  });
}

function loadCatalog() {
  var loading = document.getElementById('catalog-loading');
  var errorBox = document.getElementById('catalog-error');
  loading.classList.remove('hidden');
  errorBox.classList.add('hidden');

  return fetchJson(GAMES_URL)
    .then(function (data) {
      state.games = (data.games || []).map(function (g) {
        return Object.assign({}, g, { title: String(g.title || '').trim() });
      });
      state.gamesLoaded = true;
      fillDeveloperFilter();
      renderGames();
      document.getElementById('catalog-sub').textContent =
        'Игр в каталоге: ' + state.games.length + ' · данные обновляются вместе с лаунчером';
    })
    .catch(function (err) {
      document.getElementById('catalog-error-text').textContent =
        err && err.message ? err.message + ' — проверьте подключение к интернету' : 'Проверьте подключение к интернету';
      errorBox.classList.remove('hidden');
    })
    .finally(function () {
      loading.classList.add('hidden');
    });
}

function loadNews() {
  var loading = document.getElementById('news-loading');
  var errorBox = document.getElementById('news-error');
  loading.classList.remove('hidden');
  errorBox.classList.add('hidden');

  return fetchJson(NEWS_URL)
    .then(function (data) {
      state.news = data.news || [];
      state.newsLoaded = true;
      renderNews();
      document.getElementById('news-sub').textContent =
        state.news.length > 0
          ? 'Актуальных новостей: ' + state.news.length
          : 'Новостей пока нет';
    })
    .catch(function (err) {
      document.getElementById('news-error-text').textContent =
        err && err.message ? err.message + ' — проверьте подключение к интернету' : 'Проверьте подключение к интернету';
      errorBox.classList.remove('hidden');
    })
    .finally(function () {
      loading.classList.add('hidden');
    });
}

// ============================================================
// Каталог игр
// ============================================================

function fillDeveloperFilter() {
  var select = document.getElementById('filter-dev');
  var devs = [];
  state.games.forEach(function (g) {
    var dev = String(g.developer || '').trim();
    if (dev && devs.indexOf(dev) === -1) devs.push(dev);
  });
  devs.sort(function (a, b) { return a.localeCompare(b, 'ru'); });
  devs.forEach(function (dev) {
    var opt = document.createElement('option');
    opt.value = dev;
    opt.textContent = dev;
    select.appendChild(opt);
  });
}

function filteredGames() {
  var query = document.getElementById('search').value.trim().toLowerCase();
  var dev = document.getElementById('filter-dev').value;
  var onlyOriginal = document.getElementById('filter-original').checked;
  var sort = document.getElementById('sort').value;

  var list = state.games.filter(function (g) {
    if (query && (g.title + ' ' + (g.description || '')).toLowerCase().indexOf(query) === -1) return false;
    if (dev && String(g.developer || '').trim() !== dev) return false;
    if (onlyOriginal && Number(g.original) !== 1) return false;
    return true;
  });

  if (sort === 'name') {
    list.sort(function (a, b) { return a.title.localeCompare(b.title, 'ru'); });
  } else if (sort === 'size-desc') {
    list.sort(function (a, b) { return (b.size_mb || 0) - (a.size_mb || 0); });
  } else if (sort === 'size-asc') {
    list.sort(function (a, b) { return (a.size_mb || 0) - (b.size_mb || 0); });
  }
  return list;
}

function renderGames() {
  var grid = document.getElementById('games-grid');
  var empty = document.getElementById('games-empty');
  var list = filteredGames();

  grid.innerHTML = list.map(function (g) {
    var title = escapeHtml(g.title);
    return (
      '<article class="game-card" data-id="' + escapeHtml(g.id) + '">' +
        '<div class="card-cover">' +
          '<div class="cover-fallback">' + escapeHtml(title.charAt(0) || '?') + '</div>' +
          (g.cover_image_url ? '<img src="' + escapeHtml(g.cover_image_url) + '" alt="' + title + '" loading="lazy">' : '') +
          '<div class="cover-badges">' +
            (Number(g.original) === 1 ? '<span class="badge badge-original">Оригинал Achers</span>' : '<span></span>') +
            (g.version ? '<span class="badge badge-version">v' + escapeHtml(g.version) + '</span>' : '') +
          '</div>' +
        '</div>' +
        '<div class="card-body">' +
          '<h3 class="card-title">' + title + '</h3>' +
          '<p class="card-desc">' + escapeHtml(g.description || '') + '</p>' +
          '<div class="card-meta">' +
            '<span class="dev">' + escapeHtml(g.developer || '—') + '</span>' +
            '<span class="size">' + formatSize(g.size_mb) + '</span>' +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }).join('');

  empty.classList.toggle('hidden', list.length > 0);

  // Скрываем битые обложки — останется плейсхолдер с буквой
  grid.querySelectorAll('img').forEach(function (img) {
    img.addEventListener('error', function () { img.classList.add('hidden'); });
  });
}

function openGameModal(id) {
  var g = state.games.find(function (x) { return String(x.id) === String(id); });
  if (!g) return;
  var title = escapeHtml(g.title);
  var download = g.download_url
    ? '<a class="btn btn-green" href="' + escapeHtml(g.download_url) + '" target="_blank" rel="noopener">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v10m0 0l-4-4m4 4l4-4"/><path d="M4 18h16"/></svg>' +
        'Скачать игру (' + formatSize(g.size_mb) + ')</a>'
    : '';

  showModal(
    '<div class="detail-cover">' +
      '<div class="cover-fallback">' + escapeHtml(title.charAt(0) || '?') + '</div>' +
      (g.cover_image_url ? '<img src="' + escapeHtml(g.cover_image_url) + '" alt="' + title + '">' : '') +
    '</div>' +
    '<div class="detail-body">' +
      '<div class="detail-title-row">' +
        '<h2 class="detail-title">' + title + '</h2>' +
        (Number(g.original) === 1 ? '<span class="badge badge-original">Оригинал Achers</span>' : '<span class="badge badge-type default">Сторонняя игра</span>') +
        (g.version ? '<span class="badge badge-version">v' + escapeHtml(g.version) + '</span>' : '') +
      '</div>' +
      '<p class="detail-dev">Разработчик: ' + escapeHtml(g.developer || '—') + '</p>' +
      '<div class="detail-grid">' +
        '<div class="detail-cell"><div class="label">Версия</div><div class="value">' + escapeHtml(g.version || '—') + '</div></div>' +
        '<div class="detail-cell"><div class="label">Размер</div><div class="value">' + formatSize(g.size_mb) + '</div></div>' +
        '<div class="detail-cell"><div class="label">Разработчик</div><div class="value">' + escapeHtml(g.developer || '—') + '</div></div>' +
        '<div class="detail-cell"><div class="label">Платформа</div><div class="value">Windows</div></div>' +
      '</div>' +
      '<div class="detail-desc"><span class="label">Описание</span>' + escapeHtml(g.description || 'Описание пока не добавлено.') + '</div>' +
      '<div class="detail-actions">' + download +
        '<span class="card-meta">Загрузка откроется напрямую из каталога данных лаунчера</span>' +
      '</div>' +
    '</div>'
  );
}

// ============================================================
// Новости
// ============================================================

function renderNews() {
  var grid = document.getElementById('news-grid');
  var empty = document.getElementById('news-empty');

  grid.innerHTML = state.news.map(function (n) {
    var title = escapeHtml(n.title || '');
    var type = n.event_type || 'news';
    var typeClass = ['update', 'release', 'announcement'].indexOf(type) !== -1 ? type : 'default';
    return (
      '<article class="news-card" data-id="' + escapeHtml(n.id) + '">' +
        '<div class="card-cover">' +
          '<div class="cover-fallback">N</div>' +
          (n.image_url ? '<img src="' + escapeHtml(n.image_url) + '" alt="' + title + '" loading="lazy">' : '') +
        '</div>' +
        '<div class="news-badges">' +
          (isNewNews(n.published_at) ? '<span class="badge badge-new">NEW</span>' : '') +
          '<span class="badge badge-type ' + typeClass + '">' + eventTypeLabel(type) + '</span>' +
        '</div>' +
        (n.product_id ? '<span class="badge badge-product">' + escapeHtml(productName(n.product_id)) + '</span>' : '') +
        '<div class="news-gradient"></div>' +
        '<div class="news-info">' +
          '<h3 class="news-title">' + title + '</h3>' +
          '<div class="news-meta">' +
            '<span class="author">' + escapeHtml(n.author || 'Неизвестно') + '</span>' +
            (isOriginalAuthor(n.author) ? '<span class="verified">&#10003;</span>' : '') +
            '<span>&middot;</span>' +
            '<span>' + escapeHtml(formatDate(n.published_at)) + '</span>' +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }).join('');

  empty.classList.toggle('hidden', state.news.length > 0);

  grid.querySelectorAll('img').forEach(function (img) {
    img.addEventListener('error', function () { img.classList.add('hidden'); });
  });
}

function openNewsModal(id) {
  var n = state.news.find(function (x) { return x.id === id; });
  if (!n) return;
  var type = n.event_type || 'news';
  var typeClass = ['update', 'release', 'announcement'].indexOf(type) !== -1 ? type : 'default';

  var contentId = 'article-content';
  var html =
    (n.image_url ? '<img class="article-cover" src="' + escapeHtml(n.image_url) + '" alt="' + escapeHtml(n.title || '') + '">' : '') +
    '<div class="article-head">' +
      '<div class="news-badges" style="position:static">' +
        '<span class="badge badge-type ' + typeClass + '">' + eventTypeLabel(type) + '</span>' +
        (n.product_id ? '<span class="badge badge-product" style="position:static">' + escapeHtml(productName(n.product_id)) + '</span>' : '') +
      '</div>' +
      '<h2 class="article-title">' + escapeHtml(n.title || '') + '</h2>' +
      '<div class="news-meta">' +
        '<span class="author">' + escapeHtml(n.author || 'Неизвестно') + '</span>' +
        (isOriginalAuthor(n.author) ? '<span class="verified">&#10003;</span>' : '') +
        '<span>&middot;</span>' +
        '<span>' + escapeHtml(formatDate(n.published_at)) + '</span>' +
      '</div>' +
    '</div>' +
    '<div class="article-content" id="' + contentId + '">' +
      '<div class="article-loading"><div class="spinner"></div><p>Загрузка статьи...</p></div>' +
    '</div>';

  showModal(html);

  var content = document.getElementById(contentId);

  function loadArticle() {
    content.innerHTML = '<div class="article-loading"><div class="spinner"></div><p>Загрузка статьи...</p></div>';
    if (!n.content_url) {
      content.innerHTML = '<p><i>Текст статьи не приложен.</i></p>';
      return;
    }
    fetch(n.content_url)
      .then(function (resp) {
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp.text();
      })
      .then(function (md) {
        content.innerHTML = mdToHtml(md);
      })
      .catch(function (err) {
        content.innerHTML =
          '<div class="article-error"><b>Не удалось загрузить текст статьи</b>' +
          '<p>' + escapeHtml(err && err.message ? err.message : '') + ' Проверьте подключение к интернету.</p>' +
          '<button class="btn btn-ghost" id="article-retry">Повторить</button></div>';
        var retry = document.getElementById('article-retry');
        if (retry) retry.addEventListener('click', loadArticle);
      });
  }

  loadArticle();
}

// ============================================================
// Модальное окно
// ============================================================

var modal = document.getElementById('modal');
var modalPanel = document.getElementById('modal-panel');

function showModal(html) {
  modalPanel.innerHTML =
    '<button class="modal-close" id="modal-close" title="Закрыть">&#10005;</button>' + html;
  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  document.getElementById('modal-close').addEventListener('click', closeModal);
  modalPanel.scrollTop = 0;
}

function closeModal() {
  modal.classList.add('hidden');
  modalPanel.innerHTML = '';
  document.body.style.overflow = '';
}

document.getElementById('modal-backdrop').addEventListener('click', closeModal);
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && !modal.classList.contains('hidden')) closeModal();
});

// ============================================================
// Обработчики событий
// ============================================================

// Клик по карточке (делегирование)
document.getElementById('games-grid').addEventListener('click', function (e) {
  var card = e.target.closest('.game-card');
  if (card) openGameModal(card.getAttribute('data-id'));
});
document.getElementById('news-grid').addEventListener('click', function (e) {
  var card = e.target.closest('.news-card');
  if (card) openNewsModal(card.getAttribute('data-id'));
});

// Фильтры каталога
document.getElementById('search').addEventListener('input', renderGames);
document.getElementById('filter-dev').addEventListener('change', renderGames);
document.getElementById('filter-original').addEventListener('change', renderGames);
document.getElementById('sort').addEventListener('change', renderGames);

// Повторная загрузка при ошибке
document.getElementById('catalog-retry').addEventListener('click', loadCatalog);
document.getElementById('news-retry').addEventListener('click', loadNews);

// ============================================================
// Запуск
// ============================================================

route();
loadCatalog();
loadNews();
