const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BASE_URL = 'https://sanplayer.github.io';
const DATA_DIR = path.join(ROOT, 'data', 'playlists');
const INDEX_PATH = path.join(DATA_DIR, 'index.json');
const OUTPUT_DIR = path.join(ROOT, '_site', 'share');

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`JSON inválido: ${path.relative(ROOT, filePath)} (${error.message})`);
  }
}

function normalizeText(value = '') {
  return String(value).trim();
}

function normalizeSlug(value = '') {
  return normalizeText(value)
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[\/\\]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^\.+|\.+$/g, '');
}

function videoShareSlug(videoId) {
  return /^[A-Za-z0-9_-]+$/.test(videoId)
    ? videoId
    : `~${Array.from(videoId, (character) => character.codePointAt(0).toString(16)).join('-')}`;
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  }[character]));
}

function publicFileUrl(relativePath) {
  return `${BASE_URL}/${relativePath.split(path.sep).join('/').replace(/^\/+/, '')}`;
}

function fileExists(relativePath) {
  return fs.existsSync(path.join(ROOT, ...relativePath.split('/')));
}

function normalizeArtistForRouting(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function removeGeneratedOutput(directory) {
  if (!fs.existsSync(directory)) {
    return;
  }

  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      removeGeneratedOutput(entryPath);
    } else {
      fs.unlinkSync(entryPath);
    }
  }

  fs.rmdirSync(directory);
}

function getArtistCover(artistName) {
  const normalized = artistName.toLowerCase().trim().replace(/\s+/g, '-');
  const relativePath = `covers/artists/${normalized}.jpg`;

  if (fileExists(relativePath)) {
    return publicFileUrl(relativePath);
  }

  const defaultPath = 'covers/artists/default.jpg';
  if (fileExists(defaultPath)) {
    return publicFileUrl(defaultPath);
  }

  throw new Error(`Capa padrão ausente: ${defaultPath}`);
}

function getPlaylistCover(coverName) {
  if (coverName) {
    const relativePath = `covers/playlists/${coverName}`;
    if (fileExists(relativePath)) {
      return publicFileUrl(relativePath);
    }
  }

  for (const fallback of ['covers/playlists/playlist.jpg', 'icons/og-image.webp']) {
    if (fileExists(fallback)) {
      return publicFileUrl(fallback);
    }
  }

  throw new Error(`Nenhuma capa de playlist disponível para ${coverName || 'playlist sem capa'}`);
}

function renderPage({
  title,
  description,
  image,
  imageWidth,
  imageHeight,
  fallbackImage,
  fallbackImageWidth,
  fallbackImageHeight,
  canonicalUrl,
  destinationUrl,
}) {
  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);
  const safeImage = escapeHtml(image);
  const safeFallbackImage = fallbackImage ? escapeHtml(fallbackImage) : null;
  const safeCanonical = escapeHtml(canonicalUrl);
  const safeDestination = escapeHtml(destinationUrl);
  const imageDimensions = imageWidth && imageHeight
    ? `  <meta property="og:image:width" content="${imageWidth}">\n  <meta property="og:image:height" content="${imageHeight}">\n`
    : '';
  const fallbackImageTags = safeFallbackImage
    ? `  <meta property="og:image" content="${safeFallbackImage}">\n  <meta property="og:image:secure_url" content="${safeFallbackImage}">\n${fallbackImageWidth && fallbackImageHeight
      ? `  <meta property="og:image:width" content="${fallbackImageWidth}">\n  <meta property="og:image:height" content="${fallbackImageHeight}">\n`
      : ''}`
    : '';

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${safeTitle}</title>
  <meta property="og:site_name" content="SanPlayer">
  <meta property="og:title" content="${safeTitle}">
  <meta property="og:description" content="${safeDescription}">
  <meta property="og:image" content="${safeImage}">
  <meta property="og:image:secure_url" content="${safeImage}">
${imageDimensions}${fallbackImageTags}  <meta property="og:url" content="${safeCanonical}">
  <meta property="og:type" content="website">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${safeTitle}">
  <meta name="twitter:description" content="${safeDescription}">
  <meta name="twitter:image" content="${safeImage}">
</head>
<body>
  <a href="${safeDestination}">${safeTitle}</a>
  <script>window.setTimeout(() => window.location.replace(${JSON.stringify(destinationUrl)}), 700);</script>
</body>
</html>
`;
}

function writePage(category, slug, data) {
  const canonicalUrl = `${BASE_URL}/share/${category}/${encodeURIComponent(slug)}/`;
  const outputDir = path.join(OUTPUT_DIR, category, slug);
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(
    path.join(outputDir, 'index.html'),
    renderPage({ ...data, canonicalUrl }),
    'utf8'
  );
}

if (!fs.existsSync(INDEX_PATH)) {
  throw new Error(`Índice não encontrado: ${path.relative(ROOT, INDEX_PATH)}`);
}

const index = readJson(INDEX_PATH);
if (!Array.isArray(index)) {
  throw new Error('data/playlists/index.json deve conter um array');
}

removeGeneratedOutput(OUTPUT_DIR);
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

const jsonFiles = fs.readdirSync(DATA_DIR)
  .filter((fileName) => fileName.toLowerCase().endsWith('.json'))
  .filter((fileName) => fileName !== 'index.json')
  .sort();

const videosById = new Map();
const artistNames = new Set();
const artistVideoCounts = new Map();
const warnings = [];
for (const fileName of jsonFiles) {
  const filePath = path.join(DATA_DIR, fileName);
  const data = readJson(filePath);
  const groups = Array.isArray(data.playlists) ? data.playlists : [];

  for (const group of groups) {
    const videos = Array.isArray(group.videos) ? group.videos : [];

    for (const video of videos) {
      const id = normalizeText(video.id);
      const title = normalizeText(video.title);
      const artist = normalizeText(video.artist);

      if (!id || !title) {
        warnings.push(`Vídeo incompleto ignorado em ${fileName}`);
        continue;
      }

      if (!videosById.has(id)) {
        videosById.set(id, { id, title, artist });
      }

      if (artist) {
        artistNames.add(artist);
        const artistSlug = normalizeSlug(artist);
        artistVideoCounts.set(artistSlug, (artistVideoCounts.get(artistSlug) || 0) + 1);
      }
    }
  }
}

for (const video of [...videosById.values()].sort((a, b) => a.id.localeCompare(b.id))) {
  const image = `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/maxresdefault.jpg`;
  const fallbackImage = `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/mqdefault.jpg`;
  const destinationUrl = `${BASE_URL}/?videoId=${encodeURIComponent(video.id)}`;

  writePage('video', videoShareSlug(video.id), {
    title: artistNameForVideo(video) ? `${video.title} • ${video.artist}` : video.title,
    description: artistNameForVideo(video)
      ? `Escutando: ${video.title} - ${video.artist} no SanPlayer`
      : `Escutando: ${video.title} no SanPlayer`,
    image,
    imageWidth: 1280,
    imageHeight: 720,
    fallbackImage,
    fallbackImageWidth: 320,
    fallbackImageHeight: 180,
    destinationUrl,
  });
}

function artistNameForVideo(video) {
  return normalizeText(video.artist);
}

const playlistSlugs = new Set();
for (const entry of index) {
  const displayName = normalizeText(entry.title || entry.name);
  if (!displayName) {
    warnings.push('Entrada de playlist sem título ou nome ignorada');
    continue;
  }

  const slug = normalizeSlug(entry.title || entry.name) || 'sem-nome';
  if (playlistSlugs.has(slug)) {
    throw new Error(`Colisão de slug de playlist: ${slug}. Os nomes precisam ser diferenciáveis para compartilhamento.`);
  }
  playlistSlugs.add(slug);
  const destinationUrl = `${BASE_URL}/?playlistId=${encodeURIComponent(displayName)}`;
  let videoCount = 0;

  if (entry.url) {
    const relativeUrl = entry.url.replace(/^\.\//, '').replace(/[/\\]/g, path.sep);
    const playlistPath = path.join(ROOT, relativeUrl);
    if (fs.existsSync(playlistPath)) {
      const playlistData = readJson(playlistPath);
      for (const group of Array.isArray(playlistData.playlists) ? playlistData.playlists : []) {
        if (Array.isArray(group.videos)) {
          videoCount += group.videos.length;
        }
      }
    } else {
      warnings.push(`Arquivo da playlist não encontrado: ${entry.url}`);
    }
  }

  writePage('playlist', slug, {
    title: `${displayName} • Playlist`,
    description: `${videoCount} músicas na playlist ${displayName} no SanPlayer`,
    image: getPlaylistCover(entry.cover),
    destinationUrl,
  });
}

const artistsBySlug = new Map();
for (const artistName of [...artistNames].sort()) {
  const slug = normalizeSlug(artistName) || 'sem-nome';
  const existing = artistsBySlug.get(slug);
  if (existing && normalizeArtistForRouting(existing.name) !== normalizeArtistForRouting(artistName)) {
    throw new Error(`Colisão de slug de artista: ${slug}. Os nomes não são equivalentes no roteamento do app.`);
  }

  if (!existing) {
    artistsBySlug.set(slug, {
      name: artistName,
      musicCount: artistVideoCounts.get(slug) || 0,
    });
  }
}

for (const [slug, artist] of artistsBySlug) {
  const artistName = artist.name;
  const destinationUrl = `${BASE_URL}/?artistId=${encodeURIComponent(artistName)}`;
  writePage('artist', slug, {
    title: `${artistName} • Artista`,
    description: `${artist.musicCount} músicas de ${artistName} no SanPlayer`,
    image: getArtistCover(artistName),
    destinationUrl,
  });
}

for (const warning of warnings) {
  console.warn(`[WARN] ${warning}`);
}

console.log(
  `[Share] Geradas ${videosById.size} páginas de vídeo, ${playlistSlugs.size} páginas de playlist e ${artistsBySlug.size} páginas de artista.`
);
