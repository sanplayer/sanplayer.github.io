/**
 * ðŸŽµ SAN PLAYER - APP.JS
 * 
 * âš ï¸ ARCHITECHT PROTECTION ATIVO âš ï¸
 * 
 * Problema RESOLVIDO (5Âª ocorrÃªncia): Indicador ðŸŽµ na posiÃ§Ã£o errada
 * SoluÃ§Ã£o: FunÃ§Ã£o central getCurrentPlayingVideo() como fonte Ãºnica de verdade
 * 
 * ðŸ“– LEIA OBRIGATORIAMENTE:
 * - ARCHITECTURE_PROTECTION.md (documentaÃ§Ã£o completa)
 * - QUICK_REFERENCE.md (guia rÃ¡pido)
 * 
 * âœ… Checklist antes de modificar estado:
 * 1. Usando getCurrentPlayingVideo()? âœ“
 * 2. Chamado updateActivePlaylistItem() apÃ³s mudar Ã­ndice? âœ“
 * 3. Using data-video-id (nunca data-video-index)? âœ“
 * 4. Testei em playlist + favorites? âœ“
 * 
 * Ignorar = Bug volta (NUNCA MAIS!). ðŸ”’
 */

// ============================================================================
// CONFIGURAÃ‡ÃƒO CENTRAL DE INICIALIZAÃ‡ÃƒO
// ============================================================================

/**
 * ðŸ›¡ï¸ TRACK INICIAL FALLBACK - INFRAESTRUTURA CRÃTICA
 * 
 * âš ï¸ NÃƒO Ã© uma "feature visual", Ã© Ãºltima linha de defesa contra:
 * - Estado corrompido
 * - IDs invÃ¡lidos
 * - Falhas de API
 * - Modo anÃ´nimo
 * - Multi-device sem sincronizaÃ§Ã£o
 * 
 * âœ… TRÃŠS RESPONSABILIDADES DISTINTAS:
 * 1. Primeira visita (UX controlada) - via localStorage.hasVisited
 * 2. Estado persistido (prioridade mÃ¡xima) - sempre ganha se vÃ¡lido
 * 3. Fallback tÃ©cnico (erro/edge case) - Ãºltimo recurso
 * 
 * ðŸ”§ Para mudar, altere 'id' para valor existente em playlists.
 * ðŸ’¾ VALIDE MANUALMENTE que o ID existe nos arquivos JSON!
 */

// ============================================================================
// IMPORTS - MÃ³dulos AutÃ´nomos
// ============================================================================

import { shareVideo, sharePlaylist, shareArtist, handleShare, shareMusic, shareItem } from '/adapters/share.js';
import MediaBridge from '/media/MediaBridge.js';

const LANDSCAPE_MOBILE_QUERY = '(orientation: landscape) and (pointer: coarse), ' +
    '(orientation: landscape) and (max-height: 600px) and (hover: none)';

//

const INITIAL_TRACK_FALLBACK = {
    id: "Moiw36LB6oE",              // â­ ID ÃšNICO - MUDE AQUI PARA OUTRA MÃšSICA
    title: "Stefre Roland - You and Me",
    artist: "Rezilienza",
    _description: "Infraestrutura: fallback de integridade do player"
};

/**
 * ðŸ”’ VALIDAÃ‡ÃƒO: Garante que track tem estrutura mÃ­nima vÃ¡lida
 * 
 * Edge cases protegidos:
 * - localStorage corrompido
 * - ID invÃ¡lido
 * - Objeto vazio ou null
 * - Estrutura alterada
 * 
 * @param {Object} track - Track a validar
 * @returns {Boolean} true se track Ã© confiÃ¡vel
 */
function isValidTrack(track) {
    if (!track || typeof track !== 'object') return false;
    if (typeof track.id !== 'string' || track.id.trim() === '') return false;
    if (typeof track.title !== 'string' || track.title.trim() === '') return false;
    if (typeof track.artist !== 'string' || track.artist.trim() === '') return false;
    return true;
}

/**
 * ðŸšª FALLBACK SEGURO: Retorna track vÃ¡lido ou INITIAL_TRACK_FALLBACK
 * 
 * Uso obrigatÃ³rio ANTES de:
 * - Renderizar track
 * - Tocar vÃ­deo
 * - Salvar em localStorage
 * 
 * Garante player NUNCA fica em estado invÃ¡lido.
 * 
 * @param {Object} possibleTrack - Track que pode estar invÃ¡lido
 * @returns {Object} Track vÃ¡lido garantido
 */
function getSafeTrack(possibleTrack) {
    if (isValidTrack(possibleTrack)) {
        return possibleTrack;
    }
    console.warn('[getSafeTrack] âš ï¸ Track invÃ¡lido, usando FALLBACK:', possibleTrack);
    return INITIAL_TRACK_FALLBACK;
}

/**
 * ðŸŽ¯ FLAG DE PRIMEIRA VISITA
 * 
 * Separa claramente:
 * - Primeira vez: UX controlada (INITIAL_TRACK_FALLBACK)
 * - Retorno: estado persistido (localStorage)
 * - Erro: fallback tÃ©cnico (INITIAL_TRACK_FALLBACK)
 * 
 * Inicialmente undefined, definido em resolveInitialTrack()
 */
let hasVisitedBefore = undefined;

/**
 * Feature flag para nova lÃ³gica de inicializaÃ§Ã£o
 * true = Nova lÃ³gica (prioridade: URL â†’ localStorage â†’ fallback)
 * false = LÃ³gica legada (loadLastState â†’ loadDefaultState)
 * 
 * Use para rollback imediato se problemas forem encontrados
 */
const USE_NEW_INIT_LOGIC = true;

/**
 * ðŸ”’ LOCK DE INICIALIZACIÃ“N
 * Garante que o player Ã© inicializado UMA VEZ apenas
 * Previne mÃºltiplos fluxos competindo e sobrescrevendo o estado
 */
let playerInitialized = false;

// ============================================================================
// ðŸ”„ WARM vs COLD START DETECTION (Android Intent Handling)
// ============================================================================
/**
 * WARM START: App jÃ¡ estava em memÃ³ria, apenas retomando
 * - Activity existente Ã© reusada (App Recentes)
 * - OU nova Activity mas app estava rodando (Home Icon)
 * - ytPlayer jÃ¡ existe em memÃ³ria JavaScript
 * - localStorage tem dados vÃ¡lidos
 * - DOM pode ter sido recriado (WebView), mas JS estÃ¡ intacto
 * 
 * COLD START: App sendo iniciado pela primeira vez
 * - Nova Activity criada
 * - Nenhum ytPlayer em memÃ³ria
 * - localStorage vazio ou expirado
 * - Tudo precisa ser inicializado do zero
 */

const isWarmStart = () => {
    // âœ… Sinal 1: sessionStorage foi marcado por Android (onWarmStartResume)
    // Esta Ã© a forma mais confiÃ¡vel pois persiste dentro da mesma janela
    if (sessionStorage.getItem('app-init-marker') === 'warm') {
        console.log('[WarmStart] âœ… Sinal 1: sessionStorage marcado como warm');
        return true;
    }
    
    // âœ… Sinal 2: ytPlayer existe em memÃ³ria (JS preservado)
    if (typeof ytPlayer !== 'undefined' && ytPlayer !== null) {
        console.log('[WarmStart] âœ… Sinal 2: ytPlayer em memÃ³ria');
        return true;
    }
    
    // âœ… Sinal 3: player object tem contexto (SAFE CHECK)
    try {
        if (typeof player !== 'undefined' && player && player.currentPlaylist) {
            console.log('[WarmStart] âœ… Sinal 3: player.currentPlaylist existe');
            return true;
        }
    } catch (e) {
        // player ainda nÃ£o definido, ignorar
    }
    
    // âœ… Sinal 4: localStorage tem estado vÃ¡lido
    const savedState = localStorage.getItem('sanplayer-state');
    if (savedState) {
        try {
            const state = JSON.parse(savedState);
            const age = Date.now() - state.timestamp;
            if (age < 5 * 60 * 1000) {  // Menos de 5 minutos
                console.log('[WarmStart] âœ… Sinal 4: localStorage vÃ¡lido (menos de 5 min)');
                return true;
            }
        } catch (e) {}
    }
    
    // âœ… Sinal 5: Service Worker controller ativo
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        console.log('[WarmStart] âœ… Sinal 5: SW controller ativo');
        return true;
    }
    
    console.log('[WarmStart] âŒ COLD START detectado');
    return false;
};

// âš ï¸ NÃƒO CHAMAR AINDA - player nÃ£o estÃ¡ definido
// SerÃ¡ chamado depois que player for inicializado
let APP_IS_WARM_START = null;

function getVideoIdFromSharePath(pathname) {
    const match = pathname.match(/^\/share\/video\/([^/]+)\/?$/);
    if (!match) return null;

    const slug = match[1];
    if (!slug.startsWith('~')) {
        return /^[A-Za-z0-9_-]+$/.test(slug) ? slug : null;
    }

    const encodedCodePoints = slug.slice(1).split('-');
    if (encodedCodePoints.some(codePoint => !/^[0-9a-f]+$/i.test(codePoint))) {
        return null;
    }

    const codePoints = encodedCodePoints.map(codePoint => parseInt(codePoint, 16));
    if (codePoints.some(codePoint => codePoint > 0x10ffff)) {
        return null;
    }

    return codePoints.map(codePoint => String.fromCodePoint(codePoint)).join('');
}

function getSharedCollectionRoute(pathname) {
    const match = pathname.match(/^\/share\/(playlist|artist)\/([^/]+)\/?$/);
    if (!match) return null;

    return {
        type: match[1],
        slug: decodeURIComponent(match[2])
    };
}

function normalizeShareRouteSlug(value = '') {
    return String(value)
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[\/\\]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^\.+|\.+$/g, '') || 'sem-nome';
}

async function addSharedRouteParams(url, searchParams) {
    const sharedVideoId = getVideoIdFromSharePath(url.pathname);
    if (sharedVideoId && !searchParams.has('videoId')) {
        searchParams.set('videoId', sharedVideoId);
        console.log('[WarmStart] ðŸŽ¬ ID do vÃ­deo extraÃ­do da rota compartilhada:', sharedVideoId);
        return;
    }

    const route = getSharedCollectionRoute(url.pathname);
    if (!route) return;

    if (route.type === 'playlist' && !searchParams.has('playlistId')) {
        if (player.playlistsIndex.length === 0) {
            await loadPlaylistsIndex();
        }

        const playlist = player.playlistsIndex.find(item =>
            normalizeShareRouteSlug(item.title || item.name) === route.slug
        );

        if (!playlist) {
            console.warn('[WarmStart] Playlist compartilhada nÃ£o encontrada:', route.slug);
            showToast(`Playlist compartilhada nÃ£o encontrada: "${route.slug}"`);
            return;
        }

        searchParams.set('playlistId', playlist.title || playlist.name);
        console.log('[WarmStart] ðŸ“š Playlist extraÃ­da da rota compartilhada:', playlist.title || playlist.name);
        return;
    }

    if (route.type === 'artist' && !searchParams.has('artistId')) {
        const allPlaylists = await loadAllPlaylists();
        const artistNames = new Set();

        allPlaylists.forEach(playlist => {
            playlist.videos?.forEach(video => {
                if (video.artist) artistNames.add(video.artist);
            });
        });

        const artistName = Array.from(artistNames)
            .sort()
            .find(name => normalizeShareRouteSlug(name) === route.slug);

        if (!artistName) {
            console.warn('[WarmStart] Artista compartilhado nÃ£o encontrado:', route.slug);
            showToast(`Artista compartilhado nÃ£o encontrado: "${route.slug}"`);
            return;
        }

        searchParams.set('artistId', artistName);
        console.log('[WarmStart] ðŸŽ¤ Artista extraÃ­do da rota compartilhada:', artistName);
    }
}

// ============================================================================
// ðŸŽ¯ CALLBACK DE ANDROID - Chamado em onNewIntent (warm start)
// ============================================================================

/**
 * FunÃ§Ã£o chamada pelo Android quando Activity retorna do background (onNewIntent)
 * âš ï¸ CRÃTICO: Deve ser executada SEM recriar o DOM
 * 
 * ParÃ¢metro newUrl Ã© opcional:
 * - newUrl = null/undefined â†’ warm start vazio, apenas sincronizar UI
 * - newUrl = "index.html?videoId=..." ou "/share/{video|playlist|artist}/{slug}/"
 *   â†’ link compartilhado
 * 
 * Comportamento esperado:
 * - Audio continua tocando (MediaSession API no Android)
 * - JavaScript global scope estÃ¡ intacto
 * - DOM estÃ¡ intacto
 * - Se hÃ¡ URL compartilhada: reprocessar a rota
 * - Se vazio: apenas chamar refreshPlayerUI() para sincronizar UI com estado
 */
window.onWarmStartResume = async function(newUrl = null) {
    console.log('[WarmStart] ðŸŽ¯ onWarmStartResume() chamado pelo Android');
    console.log('[WarmStart] ðŸ“¡ ParÃ¢metro newUrl:', newUrl || '(none)');
    
    // 1. Marcar que Ã© warm start (para detectar em initApp tambÃ©m)
    sessionStorage.setItem('app-init-marker', 'warm');
    APP_IS_WARM_START = true;
    
    // 2. Verificar se app foi inicializado
    if (!playerInitialized) {
        console.log('[WarmStart] âš ï¸ Player ainda nÃ£o foi inicializado - ignorando callback');
        return;
    }
    
    // ðŸŽ¯ NOVO: Se recebeu URL, processar dependendo do tipo
    if (newUrl && typeof newUrl === 'string') {
        console.log('[WarmStart] ðŸ”— URL recebida - analisando tipo...');
        
        try {
            const url = new URL(newUrl, window.location.origin);
            const searchParams = url.searchParams;
            await addSharedRouteParams(url, searchParams);

            const serializedParams = searchParams.toString();
            const newParams = serializedParams ? `?${serializedParams}` : '';
            
            console.log('[WarmStart] ðŸ”§ New routing params:', newParams);
            
            // Extrair parÃ¢metros para anÃ¡lise
            const hasVideoId = searchParams.has('videoId');
            const hasPlaylistId = searchParams.has('playlistId');
            const hasArtistId = searchParams.has('artistId');
            const hasModal = searchParams.has('modal');
            const hasContentParams = hasVideoId || hasPlaylistId || hasArtistId;
            
            console.log('[WarmStart] ðŸ“‹ AnÃ¡lise de parÃ¢metros:', {
                hasVideoId, hasPlaylistId, hasArtistId, hasModal, hasContentParams
            });
            
            // âš ï¸ CRÃTICO: Atualizar window.location.search sem reload
            if (window.history && window.history.replaceState) {
                window.history.replaceState({}, '', window.location.pathname + newParams);
                console.log('[WarmStart] âœ… URL atualizada no history');
            }
            
            // ðŸŽ¯ CASO 1: SHORTCUT MODAL (apenas ?modal=... SEM videoId/playlistId/artistId)
            if (hasModal && !hasContentParams) {
                console.log('[WarmStart] ðŸŽ¨ SHORTCUT MODAL detectado - abrindo modal:', searchParams.get('modal'));
                
                // Carregar mÃºsica anterior (normal) + abrir modal por cima
                // resolveInitialTrack vai ignorar o modal e carregar localStorage/fallback
                console.log('[WarmStart] ðŸ”„ Chamando resolveInitialTrack (carrega mÃºsica anterior)...');
                
                resolveInitialTrack().then(result => {
                    console.log('[WarmStart] ðŸ“Š resolveInitialTrack() retornou:', result);
                    
                    // Garantir que modal serÃ¡ processado
                    console.log('[WarmStart] ðŸŽ¯ Chamando handleHashNavigation() para processar modal...');
                    
                    // Sincronizar UI primeiro
                    refreshPlayerUI();
                    updateNotificationIconState();
                    
                    // Depois processar o modal
                    handleHashNavigation().then(() => {
                        console.log('[WarmStart] âœ… onWarmStartResume com SHORTCUT MODAL - completo!');
                    }).catch(e => {
                        console.error('[WarmStart] âŒ Erro ao processar handleHashNavigation:', e);
                    });
                }).catch(e => {
                    console.error('[WarmStart] âŒ Erro ao processar URL shortcut modal:', e);
                    refreshPlayerUI();
                    updateNotificationIconState();
                });
                
                return; // Sair aqui, processar apenas o modal
            }
            
            // ðŸŽ¯ CASO 2: LINK COMPARTILHADO (tem videoId, playlistId ou artistId)
            if (hasContentParams) {
                console.log('[WarmStart] ðŸŽ¬ LINK COMPARTILHADO detectado');
                
                console.log('[WarmStart] ðŸ”„ Chamando resolveInitialTrack para processar rota nova...');
                
                resolveInitialTrack().then(async result => {
                    console.log('[WarmStart] ðŸ“Š resolveInitialTrack() retornou:', result);
                    
                    // Se hÃ¡ trackId para tocar (nÃ£o Ã© modal-only)
                    if (result && result.trackId && !result.skipTrackPlayback) {
                        console.log('[WarmStart] â–¶ï¸ VÃ­deo compartilhado detectado:', result.trackId);
                        
                        // ðŸ”¥ CRÃTICO: Verificar se Ã© o MESMO vÃ­deo que jÃ¡ estÃ¡ tocando
                        const currentVideoId = getCurrentPlayingVideoId();
                        const isSameVideo = currentVideoId === result.trackId;
                        
                        if (isSameVideo) {
                            // Mesmo vÃ­deo jÃ¡ estÃ¡ tocando - NÃƒO pausar
                            console.log('[WarmStart] âœ… Mesmo vÃ­deo jÃ¡ tocando (' + result.trackId + ') - apenas sincronizar UI');
                            refreshPlayerUI();
                        } else {
                            // VÃ­deo diferente - trocar
                            console.log('[WarmStart] â–¶ï¸ VÃ­deo diferente - trocando para:', result.trackId);
                            playTrackById(result.trackId);
                        }
                    } else if (hasPlaylistId) {
                        const playlistId = searchParams.get('playlistId');
                        const playlistIndex = player.playlistsIndex.findIndex(item => {
                            const name = (item.name || '').trim();
                            const title = (item.title || '').trim();
                            return name.toLowerCase() === playlistId.toLowerCase() ||
                                title.toLowerCase() === playlistId.toLowerCase();
                        });

                        if (playlistIndex >= 0) {
                            await selectPlaylistForVisualization(playlistIndex, false);
                        } else {
                            console.warn('[WarmStart] Playlist nÃ£o encontrada no Ã­ndice:', playlistId);
                            showToast(`Playlist "${playlistId}" nÃ£o encontrada`);
                            refreshPlayerUI();
                        }
                    } else if (hasArtistId) {
                        await selectArtist(searchParams.get('artistId'));
                    } else {
                        // Modal-only ou sem track
                        console.log('[WarmStart] ðŸ“‹ Modal ou sem track - apenas sincronizar UI');
                        refreshPlayerUI();
                    }
                    
                    // Sincronizar UI
                    updateNotificationIconState();
                    console.log('[WarmStart] âœ… onWarmStartResume com LINK COMPARTILHADO - completo!');
                }).catch(e => {
                    console.error('[WarmStart] âŒ Erro ao processar URL compartilhada:', e);
                    refreshPlayerUI();
                    updateNotificationIconState();
                });
                
                return; // Sair aqui
            }
            
            // Se chegou aqui, URL nÃ£o tem parÃ¢metros reconhecidos
            console.log('[WarmStart] â„¹ï¸ URL sem parÃ¢metros reconhecidos - warm start vazio');
            
        } catch (e) {
            console.error('[WarmStart] âŒ Erro ao processar URL:', e);
        }
    }
    
    // 3. Sincronizar UI com estado existente (NUNCA recria DOM) - warm start vazio
    console.log('[WarmStart] ðŸ”„ Sincronizando UI sem recrie de DOM (warm start vazio)...');
    try {
        // Chamar refreshPlayerUI() que jÃ¡ existe em app.js
        if (typeof refreshPlayerUI === 'function') {
            refreshPlayerUI();
            console.log('[WarmStart] âœ… refreshPlayerUI() executado com sucesso');
        } else {
            console.warn('[WarmStart] âš ï¸ refreshPlayerUI nÃ£o estÃ¡ disponÃ­vel');
        }
        
        // Garantir que notificationState estÃ¡ em sync
        updateNotificationIconState();
        console.log('[WarmStart] âœ… NotificaÃ§Ãµes sincronizadas');
        
    } catch (e) {
        console.error('[WarmStart] âŒ Erro ao sincronizar UI:', e);
    }
    
    console.log('[WarmStart] âœ… onWarmStartResume completado - sem visual reload!');
};

// ============================================================================
// GERENCIADOR CENTRAL DE REDE
// ============================================================================

const networkState = {
    online: navigator.onLine,
    reachable: true, // Pode ser refinado com pings

    /**
     * Atualiza o estado de rede e reflete na UI
     * @param {Boolean} isOnline
     */
    update(isOnline) {
        console.log(`[Network] Estado alterado: ${isOnline ? 'ONLINE' : 'OFFLINE'}`);
        this.online = isOnline;

        // ðŸ†• NÃƒO gerenciar banner aqui - deixar o listener de networkchange fazer isso
        // O banner deve ter timeout (showOfflineAlert) e nÃ£o ficar congelado
        // Apenas notifica os listeners que o estado mudou
        
        // RecuperaÃ§Ã£o automÃ¡tica se houver algo pendente
        if (isOnline) {
            this.handleRecovery();
        }

        // Notifica outros componentes se necessÃ¡rio
        document.dispatchEvent(new CustomEvent('networkchange', { detail: { online: isOnline } }));
    },

    /**
     * Tenta retomar o que foi interrompido pela falta de rede
     */
    handleRecovery() {
        console.log('[Network] Iniciando recuperaÃ§Ã£o automÃ¡tica...');

        // Se o player estava tentando carregar e falhou
        if (player.ytReady && ytPlayer && !player.isPlaying && player.shouldPlayOnReady) {
            console.log('[Network] Retomando reproduÃ§Ã£o pendente');
            ytPlayer.playVideo();
        }

        // Se estivermos em uma view vazia por erro de rede, recarregar
        if (player.playlistsIndex.length === 0) {
            loadPlaylists();
        }
    }
};

/**
 * Hook global para o Android notificar mudanÃ§a de rede
 * @param {Boolean} isOnline
 */
window.onNetworkChange = function(isOnline) {
    networkState.update(isOnline);
};

// Listeners padrÃ£o do browser (fallback/redundÃ¢ncia)
window.addEventListener('online', () => networkState.update(true));
window.addEventListener('offline', () => networkState.update(false));

// ============================================================================
// OFFLINE UI HELPERS
// ============================================================================
let offlineBannerTimeout = null;
let previousOnlineState = null;  // Rastreia estado anterior para detectar transiÃ§Ãµes reais
let networkInitializationDone = false;  // Flag para indicar que a inicializaÃ§Ã£o de rede foi concluÃ­da
let offlineAlertShown = false;  // ðŸ†• Rastreia se o banner offline jÃ¡ foi mostrado neste ciclo
let isRestoringPlayerState = false;  // ðŸ†• Flag para indicar que estamos restaurando estado (nÃ£o mostrar toast "Sem conexÃ£o" aqui)

/**
 * Garante que o placeholder do player exista no DOM e retorna o elemento
 */
function ensurePlayerPlaceholder() {
    let placeholder = document.getElementById('player-offline-placeholder');
    if (placeholder) return placeholder;

    const wrapper = document.querySelector('.video-wrapper');
    if (!wrapper) return null;

    placeholder = document.createElement('div');
    placeholder.id = 'player-offline-placeholder';
    placeholder.className = 'offline-player-placeholder';
    // Usamos imagem amigÃ¡vel do assets como background via CSS class
    placeholder.setAttribute('aria-hidden', 'true');
    wrapper.appendChild(placeholder);
    return placeholder;
}

/**
 * Exibe ou oculta o placeholder do player
 * @param {boolean} show
 */
function showPlayerPlaceholder(show) {
    const placeholder = ensurePlayerPlaceholder();
    if (!placeholder) return;
    if (show) placeholder.classList.add('show');
    else placeholder.classList.remove('show');
}

/**
 * Mostra o banner offline e garante que ele suma apÃ³s 5s
 */
function showOfflineAlert() {
    const banner = document.getElementById('offline-banner');
    if (!banner) return;
    banner.classList.add('show');
    // limpar timer anterior
    if (offlineBannerTimeout) clearTimeout(offlineBannerTimeout);
    offlineBannerTimeout = setTimeout(() => {
        banner.classList.remove('show');
        offlineBannerTimeout = null;
    }, 5000);
}

/**
 * Oculta imediatamente o banner offline
 */
function hideOfflineAlert() {
    const banner = document.getElementById('offline-banner');
    if (!banner) return;
    banner.classList.remove('show');
    if (offlineBannerTimeout) {
        clearTimeout(offlineBannerTimeout);
        offlineBannerTimeout = null;
    }
}

// Reage a eventos de rede disparados pelo networkState.update()
document.addEventListener('networkchange', (ev) => {
    const online = ev?.detail?.online === true;
    
    // ðŸ”’ CRÃTICO: Detectar TRANSIÃ‡ÃƒO REAL ou INICIALIZAÃ‡ÃƒO OFFLINE
    if (previousOnlineState === null) {
        // Primeira vez: registrar estado - NÃƒO mostrar feedback aqui
        previousOnlineState = online;
        networkInitializationDone = true;
        
        if (!online) {
            // App inicia OFFLINE: apenas mostrar placeholder silenciosamente
            console.log('[NetworkChange] ðŸ”§ InicializaÃ§Ã£o com OFFLINE - apenas placeholder (sem feedback)');
            showPlayerPlaceholder(true);
            offlineAlertShown = false;  // Reseta flag para mostrar banner se reconectar
        } else {
            // App inicia ONLINE: apenas registrar, sem feedback
            console.log('[NetworkChange] ðŸ”§ Estado inicial registrado: ONLINE (sem feedback)');
        }
        return;
    }
    
    // Houve mudanÃ§a de estado?
    if (previousOnlineState === online) {
        // Nenhuma mudanÃ§a real
        return;
    }
    
    // ðŸ”„ TRANSIÃ‡ÃƒO REAL DETECTADA (apÃ³s inicializaÃ§Ã£o)
    previousOnlineState = online;
    
    if (!online) {
        // OFFLINE: Mostrar banner UMA VEZ (rastreado por offlineAlertShown)
        console.log('[NetworkChange] ðŸ“¶ Desconectado - mostrando banner offline');
        showPlayerPlaceholder(true);
        
        // ðŸ†• Mostrar banner apenas UMA VEZ por ciclo de desconexÃ£o
        if (!offlineAlertShown) {
            showOfflineAlert();
            offlineAlertShown = true;  // Marca que jÃ¡ mostrou
            console.log('[NetworkChange] ðŸ”” Banner offline mostrado (sÃ³ uma vez)');
        }
        // âš ï¸ NÃƒO mostrar feedback aqui - apenas quando TENTA TOCAR um vÃ­deo
    } else {
        // ONLINE: Restaurado - remover placeholder, recarregar vÃ­deo e mostrar feedback
        console.log('[NetworkChange] ðŸŒ Reconectado - recarregando vÃ­deo');
        showPlayerPlaceholder(false);
        hideOfflineAlert();
        offlineAlertShown = false;  // Reseta flag para prÃ³xima desconexÃ£o
        
        // ðŸ”„ CRÃTICO: Recarregar o vÃ­deo no YouTube player para limpar erro de conexÃ£o
        if (ytPlayer && player.ytReady) {
            const video = getCurrentPlayingVideo();
            if (video) {
                console.log('[NetworkChange] ðŸ“¹ Recarregando vÃ­deo:', video.title);
                if (typeof ytPlayer.cueVideoById === 'function') {
                    ytPlayer.cueVideoById(video.id);
                }
                // Se estava tocando antes, retomar
                if (player.isPlaying) {
                    ytPlayer.playVideo();
                }
            }
        }
        // ðŸ”” RESTAURADO: Mostrar feedback de reconexÃ£o ao usuÃ¡rio
        console.log('[NetworkChange] ðŸ“¢ Mostrando feedback de reconexÃ£o');
        showFeedbackModal('ConexÃ£o restaurada', 3000);
    }
});


// ============================================================================
// ESTADO GLOBAL
// ============================================================================

const player = {
    playlistsIndex: [],             // Metadata from index.json only
    playlistsData: [],              // Legacy, now used for cache reference
    searchIndex: {},                // Ãndice prÃ©-processado para busca rÃ¡pida
    currentPlaylist: null,
    currentPlaylistIndex: null,
    currentVideoIndex: 0,
    // ðŸ”’ CONGELADO: SincronizaÃ§Ã£o crÃ­tica entre UI e YouTube player
    // REGRA: isPlaying DEVE refletir EXATAMENTE o estado do YouTube player
    // - true = YouTube.PLAYING (vÃ­deo tocando)
    // - false = Qualquer outro estado (paused, cued, stopped, etc)
    // NÃƒO manipule este valor diretamente exceto em:
    //   â†’ onPlayerStateChange() (YouTube events)
    //   â†’ togglePlayPause() (user action)
    // âš ï¸ Qualquer outra modificaÃ§Ã£o QUEBRARÃ a UI de play/pause
    isPlaying: false,
    isShuffle: false,
    repeatMode: 0,                  // 0: no repeat, 1: repeat all, 2: repeat one
    favorites: [],
    currentDuration: 0,
    currentTime: 0,
    playOrder: [],
    originalOrder: [],
    ytReady: false,
    shouldPlayOnReady: false,
    viewingFavorites: false,
    currentFavoriteId: null,        // ID do favorito quando visualizando favoritos
    isLoadingPlaylist: false,       // Flag para indicar carregamento
    previewVideo: null,             // ðŸŽ¬ Rastreia qual vÃ­deo estÃ¡ em preview na tela (pode nÃ£o estar tocando)
};

// ============================================================================
// ï¿½ AVISO IMPORTANTE: PROTOCOLO DE PROTEÃ‡ÃƒO ATIVO
// ============================================================================
// 
// ðŸš¨ Problema recorrente RESOLVIDO (5Âª ocorrÃªncia):
// Indicador de ðŸŽµ (equalizador) aparecia na posiÃ§Ã£o errada quando navegava
// entre playlists e favoritos.
//
// ðŸ”’ SoluÃ§Ã£o implementada: FunÃ§Ã£o central getCurrentPlayingVideo()
// 
// â­ LEIA OBRIGATORIAMENTE:
// Arquivo: ARCHITECTURE_PROTECTION.md (em ROOT do projeto)
// 
// ContÃ©m:
// âœ… Como usar getCurrentPlayingVideo() (SEMPRE!)
// âœ… Onde adicionar guardrails ao modificar estado crÃ­tico
// âœ… Checklist para adicionar novas features
// âœ… Debugging se algo quebrar
// âœ… CenÃ¡rios crÃ­ticos para testar
//
// Ignorar este protocolo = Bug voltarÃ¡ (ou piores consequences).
//
// ============================================================================

// ============================================================================
// ï¿½ðŸ”’ FUNÃ‡ÃƒO RAINHA: FONTE ÃšNICA DE VERDADE SOBRE QUAL VÃDEO ESTÃ TOCANDO
// ============================================================================
/**
 * âš¡ CRÃTICO: Esta Ã© a ÃšNICA funÃ§Ã£o que deve ser usada para obter o vÃ­deo que estÃ¡ tocando
 * 
 * âŒ NÃƒO FAÃ‡A:
 * - player.currentPlaylist.videos[player.currentVideoIndex]
 * - LÃ³gica condicional baseada em viewingFavorites
 * - Diferentes formas em funÃ§Ãµes diferentes
 * 
 * âœ… SEMPRE FAÃ‡A:
 * - const video = getCurrentPlayingVideo();
 * 
 * RazÃ£o: Protege contra bugs de:
 * - Modo favoritos vs modo playlist (MÃšLTIPLOS contextos de Ã­ndice)
 * - Indicador visual em item errado (5Âº bug relacionado - NUNCA MAIS!)
 * - SincronizaÃ§Ã£o quebrada entre estados
 * - MudanÃ§as futuras em user.viewingFavorites ou player.currentFavoriteId
 * 
 * REGRA: Se vocÃª precisa saber "qual mÃºsica estÃ¡ tocando", use ESTA funÃ§Ã£o.
 * 
 * @returns {Object|null} Objeto video {id, title, artist} ou null se nenhum
 */
function getCurrentPlayingVideo() {
    // PASSO 1: Validar estado bÃ¡sico
    if (!player.currentPlaylist || !player.currentPlaylist.videos) {
        console.warn('[getCurrentPlayingVideo] âŒ Nenhuma playlist carregada');
        return null;
    }
    
    // PASSO 2: Se estamos em modo favoritos, lÃ³gica especial
    if (player.viewingFavorites && player.favorites.length > 0) {
        // Em modo favoritos, o Ã­ndice atual Ã© relativo Ã  PLAYLIST (nÃ£o Ã  view favoritos)
        const video = player.currentPlaylist.videos[player.currentVideoIndex];
        if (!video) return null;
        
        // Validar: a mÃºsica que estÃ¡ tocando Ã© realmente um favorito?
        const isFavorited = player.favorites.some(fav => fav.video.id === video.id);
        if (!isFavorited) {
            // âœ… Caso vÃ¡lido: UsuÃ¡rio favoritou depois de comeÃ§ar a tocar
            return video;
        }
        
        // Caso normal: usar currentFavoriteId como referÃªncia
        if (player.currentFavoriteId !== null) {
            const favorite = player.favorites.find(fav => fav.id === player.currentFavoriteId);
            if (favorite) {
                return favorite.video;
            }
        }
        
        // Fallback: voltar para playlist
        return video;
    }
    
    // PASSO 3: Modo normal (playlist)
    const video = player.currentPlaylist.videos[player.currentVideoIndex];
    if (!video) {
        console.warn('[getCurrentPlayingVideo] âš ï¸ currentVideoIndex invÃ¡lido:', player.currentVideoIndex);
        return null;
    }
    
    return video;
}

/**
 * ðŸŽ¨ HELPER: Obter YouTube ID do vÃ­deo que estÃ¡ tocando
 * Wrapper Ãºtil para encontrar elementos no DOM
 */
function getCurrentPlayingVideoId() {
    const video = getCurrentPlayingVideo();
    return video?.id || null;
}

/**
 * âš¡ FONTE ÃšNICA DE VERDADE: VÃ­deos que DEVEM aparecer na sidebar
 * 
 * Encapsula: "qual view o usuÃ¡rio estÃ¡ vendo agora?"
 * 
 * âœ… SEMPRE use isto em vez de:
 * - navigationContext.currentView?.data?.videos
 * - player.currentPlaylist?.videos
 * - lÃ³gica condicional baseada em viewingFavorites
 * 
 * @returns {Array} Lista de vÃ­deos que a sidebar deve exibir
 */
function getCurrentViewVideos() {
    return navigationContext.currentView?.data?.videos 
        || player.currentPlaylist?.videos 
        || [];
}

// ============================================================================
// NAVEGAÃ‡ÃƒO E CONTEXTO DE VISUALIZAÃ‡ÃƒO
// ============================================================================

/**
 * ðŸ§­ NOVO SISTEMA DE NAVEGAÃ‡ÃƒO
 * 
 * SeparaÃ§Ã£o entre:
 * - Contexto original: A fonte de dados que o usuÃ¡rio escolheu inicialmente (playlist/artista)
 * - VisualizaÃ§Ã£o atual: O que o usuÃ¡rio estÃ¡ vendo AGORA (pode ser favoritos, artista, etc)
 * - Player: COMPLETAMENTE INDEPENDENTE - continua tocando independente da view
 * 
 * FLUXO:
 * 1. UsuÃ¡rio escolhe uma playlist â†’ originalSource = playlist, currentView = playlist
 * 2. UsuÃ¡rio clica em "Favoritos" â†’ originalSource = playlist (PRESERVADO), currentView = favorites
 * 3. UsuÃ¡rio clica "Voltar" â†’ currentView volta a originalSource, mÃºsica continua tocando
 * 
 * âš ï¸ REGRA CRÃTICA: O botÃ£o "Voltar" sÃ³ aparece quando currentView !== originalSource
 */
const navigationContext = {
    originalSource: null,      // { type: 'playlist'|'artist', id?: string|number, data: {...} }
    currentView: null,         // { type: 'favorites'|'artist'|'playlist', data: [...] }
    canGoBack: false,          // Sincronizado: true quando currentView != originalSource
    
    /**
     * Atualizar contexto quando usuÃ¡rio escolhe uma nova visualizaÃ§Ã£o
     * @param {Object} source - Nova fonte { type, id?, data }
     */
    setOriginalSource(source) {
        console.log('[Navigation.setOriginalSource]', source);
        
        this.originalSource = source;
        this.currentView = source;  // Ambos comeÃ§am iguais
        this.canGoBack = false;
        
        console.log('[Navigation.setOriginalSource] Contexto guardado:', {
            originalSource: this.originalSource,
            currentView: this.currentView,
            canGoBack: this.canGoBack
        });
        
        updateBackButtonVisibility();
    },
    
    /**
     * ðŸ”’ REFATORADO: Mudar visualizaÃ§Ã£o para algo diferente (favoritos, artista, etc)
     * @param {Object} view - Nova view { type, data }
     */
    setCurrentView(view) {
        console.log('[Navigation.setCurrentView]', { viewType: view.type, originalType: this.originalSource?.type });
        
        this.currentView = view;
        
        // âš¡ SIMPLIFICADO: ComparaÃ§Ã£o por referÃªncia (mais robusta)
        // Pode voltar APENAS se:
        // 1. originalSource existe
        // 2. currentView Ã© diferente (referÃªncia !== originalSource)
        this.canGoBack = (
            this.originalSource &&
            this.currentView &&
            this.currentView !== this.originalSource
        );
        
        console.log('[Navigation.setCurrentView] canGoBack:', this.canGoBack);
        updateBackButtonVisibility();
    },
    
    /**
     * ðŸ”’ REFATORADO: Voltar para o contexto original
     * Usa referÃªncia direta (sem clone) - mais simples e robusto
     */
    restoreOriginal() {
        if (!this.originalSource) return;
        
        // âš¡ Usar referÃªncia direta (nÃ£o clonar)
        // Evita:
        // - Perda de referÃªncia original
        // - Bugs em comparaÃ§Ã£o (===)
        // - InconsistÃªncia de dados
        this.currentView = this.originalSource;
        this.canGoBack = false;
        
        updateBackButtonVisibility();
    }
};

/**
 * ðŸ”’ ENCODE SEGURO PARA COMPARTILHAMENTO
 * 
 * âš ï¸ CRÃTICO: Esta funÃ§Ã£o FORÃ‡A encode de pontos finais
 * Sem isso: "FÃ¡bio Jr." vira "?artistId=FÃ¡bio%20Jr." (ponto nÃ£o encodado)
 * Com isso: "FÃ¡bio Jr." vira "?artistId=FÃ¡bio%20Jr%2E" (ponto SEMPRE %2E)
 * 
 * Por quÃª:
 * - Navegadores interpretam "." como fim de extensÃ£o
 * - Query string pode truncar se nÃ£o encodado corretamente
 * - normalize() tambÃ©m funciona, mas URL fica limpa
 * 
 * âš ï¸ REGRAS OBRIGATÃ“RIAS:
 * âŒ NUNCA use: encodeURIComponent(str)
 * âœ… SEMPRE use: safeEncode(str)
 * 
 * @param {String} str - Nome de artista/playlist com possÃ­veis pontos
 * @returns {String} String encoded com %2E para pontos
 */
function safeEncode(str) {
    return encodeURIComponent(str)
        .replace(/\.\.\./g, '%2E%2E%2E')  // TrÃªs pontos primeiro
        .replace(/\.\.\./g, '%2E%2E')     // Dois pontos
        .replace(/\./g, '%2E');            // Um ponto
}

/**
 * ðŸ”’ WRAPPER CRÃTICO: Centraliza renderizaÃ§Ã£o apÃ³s mudanÃ§a de visualizaÃ§Ã£o
 * 
 * âš ï¸ REGRA OBRIGATÃ“RIA:
 * Quando vocÃª quiser mudar a visualizaÃ§Ã£o (sidebar):
 * âŒ NUNCA faÃ§a: navigationContext.setCurrentView(...)
 * âœ… SEMPRE faÃ§a: setView(...)
 * 
 * Isso garante que:
 * 1. Contexto Ã© atualizado com formato correto {type, data}
 * 2. Sidebar Ã© re-renderizada
 * 3. Indicador nÃ£o fica desincronizado (persistPlayerState() consegue ler viewType)
 * 
 * ðŸ†• CRÃTICO: Converte automaticamente para formato esperado
 * - Se receber {type, data} â†’ usa direto
 * - Se receber {name, videos} (playlist object) â†’ converte para {type: 'playlist', data: ...}
 * - Isso evita viewType ser undefined e quebrar persistÃªncia!
 */
function setView(view) {
    // ðŸ”¥ CONVERSÃƒO AUTOMÃTICA: Se recebeu objeto de playlist sem type, converter
    // Isso Ã© necessÃ¡rio para compatibilidade com cÃ³digo que chama setView(playlistData)
    let normalizedView = view;
    
    if (view && !view.type && (view.name || view.videos)) {
        // ðŸ†• View recebida em formato de playlist {name, videos}
        // Converter para formato esperado {type, data}
        console.log('[setView] âš ï¸ Convertendo playlist object para view format:', {
            from: view.name,
            type: 'playlist'
        });
        
        normalizedView = {
            type: 'playlist',
            data: view
        };
    }
    
    // ï¿½ NORMALIZAR DADOS DE FAVORITOS para renderizaÃ§Ã£o correta
    // Favoritos vÃªm como [{ id, video: {...} }]
    // Mas loadPlaylistVideos() espera { videos: [...] }
    if (normalizedView.type === 'favorites' && normalizedView.data && Array.isArray(normalizedView.data)) {
        normalizedView.data = {
            name: 'Favoritos',
            videos: normalizedView.data.map(fav => fav.video || fav)
        };
        console.log('[setView] ðŸ“ Dados de favoritos normalizados para renderizaÃ§Ã£o');
    }
    
    // ï¿½ðŸ”’ Usar view normalizada
    navigationContext.setCurrentView(normalizedView);
    loadPlaylistVideos();
    updateActivePlaylistItem?.();
    
    // ðŸ§­ CRÃTICO: Registrar no histÃ³rico de navegaÃ§Ã£o
    // Toda mudanÃ§a de sidebar passa AQUI, garantindo histÃ³rico correto
    // âš ï¸ MAS: NÃ£o registrar quando restaurando do histÃ³rico (evita duplicaÃ§Ã£o)
    if (appInitComplete && !isRestoringFromHistory) {
        sidebarHistory.push({
            type: normalizedView.type,
            data: normalizedView.data,
            name: normalizedView.data?.name || normalizedView.name
        });
        console.log('[setView] ðŸ§­ View registrada no histÃ³rico:', {
            type: normalizedView.type,
            name: normalizedView.data?.name || normalizedView.name
        });
    } else if (isRestoringFromHistory) {
        console.log('[setView] â­ï¸ Restaurando do histÃ³rico - NÃƒO registrando novamente');
    }
}

function openLandscapeTrackPanel() {
    if (!window.matchMedia(LANDSCAPE_MOBILE_QUERY).matches) return;
    document.body.classList.add('landscape-track-panel-open');
    scheduleYouTubePlayerSizeSync();
    document.body.classList.add('landscape-controls-visible');
    clearTimeout(landscapeControlsTimer);
    landscapeControlsTimer = null;
}

function closeLandscapeTrackPanel(showControls = false) {
    document.body.classList.remove('landscape-track-panel-open');
    scheduleYouTubePlayerSizeSync();
    if (showControls) {
        showLandscapeControls();
    } else if (!window.matchMedia(LANDSCAPE_MOBILE_QUERY).matches) {
        hideLandscapeControls();
    }
}

let landscapeControlsTimer = null;

function hideLandscapeControls() {
    if (document.body.classList.contains('landscape-track-panel-open')) return;
    document.body.classList.remove('landscape-controls-visible');
    clearTimeout(landscapeControlsTimer);
    landscapeControlsTimer = null;
}

function showLandscapeControls() {
    if (!window.matchMedia(LANDSCAPE_MOBILE_QUERY).matches) return;

    document.body.classList.add('landscape-controls-visible');
    clearTimeout(landscapeControlsTimer);
    landscapeControlsTimer = document.body.classList.contains('landscape-track-panel-open')
        ? null
        : setTimeout(hideLandscapeControls, 10000);
}


// ============================================================================
// ðŸ’¾ MÃ“DULO DE PERSISTÃŠNCIA (localStorage)
// ============================================================================
/**
 * ðŸ”’ Centralizado: Todas operaÃ§Ãµes com localStorage passam por aqui
 * Evita: strings mÃ¡gicas espalhadas, bugs de serializaÃ§Ã£o
 */
const storage = {
    /**
     * Salva dados em localStorage como JSON
     * @param {string} key - Chave (ex: 'sanplayer:state')
     * @param {*} data - Dados a serializar
     */
    save(key, data) {
        try {
            localStorage.setItem(key, JSON.stringify(data));
            console.log(`[Storage] âœ… Saved "${key}"`);
        } catch (e) {
            console.warn(`[Storage] âš ï¸ Falhou em salvar "${key}":`, e.message);
        }
    },
    
    /**
     * Carrega dados de localStorage e desserializa
     * @param {string} key - Chave
     * @returns {*|null} Dados ou null se nÃ£o existir/falhar
     */
    load(key) {
        try {
            const data = localStorage.getItem(key);
            if (!data) return null;
            return JSON.parse(data);
        } catch (e) {
            console.warn(`[Storage] âš ï¸ Falhou em carregar "${key}":`, e.message);
            return null;
        }
    },

    /**
     * Remove dados de localStorage
     * @param {string} key - Chave
     */
    remove(key) {
        try {
            localStorage.removeItem(key);
            console.log(`[Storage] âœ… Removed "${key}"`);
        } catch (e) {
            console.warn(`[Storage] âš ï¸ Falhou em remover "${key}":`, e.message);
        }
    }
};

// ============================================================================
// ðŸ’¾ FUNÃ‡Ã•ES DE PERSISTÃŠNCIA
// ============================================================================

/**
 * ðŸ”’ Salva estado do player em localStorage
 * 
 * Persiste:
 * - Qual vÃ­deo estÃ¡ tocando (por YouTube ID)
 * - Em qual minuto parou
 * - Se tava tocando ou pausado
 * - Contexto da playlist (nome + tipo)
 * - Contexto da view (se em favoritos, artista, etc)
 */
function persistPlayerState() {
    const video = getCurrentPlayingVideo();
    
    // ðŸ§¨ VALIDAÃ‡ÃƒO CRÃTICA: Se vÃ­deo invÃ¡lido, nÃ£o salvar
    // Evita corromper localStorage com dados invÃ¡lidos
    if (!isValidTrack(video)) {
        console.warn('[persistPlayerState] âš ï¸ Video invÃ¡lido, nÃ£o salvando:', video);
        return;
    }
    
    const stateToSave = {
        // ðŸŽ¬ Video (use ID, nunca objeto)
        currentVideoId: video.id,
        currentVideoTitle: video.title,
        currentVideoArtist: video.artist,
        
        // â±ï¸ Timing - ðŸ”¥ USAR tempo real do YouTube player, nÃ£o player.currentTime
        currentTime: (ytPlayer && typeof ytPlayer.getCurrentTime === 'function') ? ytPlayer.getCurrentTime() : (player.currentTime || 0),
        isPlaying: player.isPlaying,
        
        // ðŸ“‹ Contexto da playlist
        playlistName: player.currentPlaylist?.name,
        
        // ðŸ§­ Contexto COMPLETO da view (nÃ£o apenas tipo, mas dados)
        viewType: navigationContext.currentView?.type,
        viewData: navigationContext.currentView?.data ? {
            id: navigationContext.currentView.data.id,
            name: navigationContext.currentView.data.name
        } : null,
        isFavorites: player.viewingFavorites,
        
        // ðŸ• Timestamp (para validaÃ§Ã£o de age e debug)
        timestamp: Date.now(),
        savedAt: new Date().toISOString()
    };
    
    storage.save('sanplayer:state', stateToSave);
    
    // ï¿½ DEBUG: Logging removido para evitar spam massivo (1630+ messages)
    // Descomentar sÃ³ para troubleshooting
    // console.log('[persistPlayerState] Saved:', stateToSave.currentVideoId);
}

/**
 * ðŸ“‚ Restaura estado do player do localStorage no init
 * 
 * Valida:
 * - Se o vÃ­deo salvo ainda existe nas playlists
 * - Se o tempo salvo Ã© vÃ¡lido
 * 
 * Restaura:
 * - Carrega o vÃ­deo
 * - Resume no tempo certo
 * - Auto-play se estava tocando
 */
async function restorePlayerState() {
    // ðŸ†• Flag para indicar que estamos em modo restore (evita mostrar toast offline aqui)
    isRestoringPlayerState = true;
    
    try {
        const saved = storage.load('sanplayer:state');
        if (!saved) {
            console.log('[Restore] â„¹ï¸ Nenhum estado salvo');
            return false;
        }
    
    console.log('[Restore] ðŸ“‚ Estado encontrado:', {
        videoId: saved.currentVideoId,
        videoTitle: saved.currentVideoTitle,
        currentTime: saved.currentTime,
        wasPlaying: saved.isPlaying,
        savedAt: saved.savedAt
    });
    
    // ðŸ” VALIDAÃ‡ÃƒO: Procurar vÃ­deo em todas as playlists
    let foundVideo = null;
    let foundPlaylist = null;
    let foundPlaylistData = null;  // ðŸ†• Guardar dados completos, nÃ£o apenas metadata
    for (const playlist of player.playlistsIndex) {
        const data = await loadPlaylistByUrl(playlist.url);
        if (data?.videos) {
            foundVideo = data.videos.find(v => v.id === saved.currentVideoId);
            if (foundVideo) {
                foundPlaylist = playlist;
                foundPlaylistData = data;  // ðŸ†• Guardar dados completos
                break;
            }
        }
    }
    
    if (!foundVideo) {
        console.warn('[Restore] âŒ VÃ­deo salvo nÃ£o encontrado nas playlists:', saved.currentVideoId);
        storage.remove('sanplayer:state');
        return false;
    }
    
    console.log('[Restore] âœ… VÃ­deo encontrado:', foundVideo.title);
    
    // ï¿½ RESET: Limpar estado anterior ANTES de restaurar
    // Isso garante que nÃ£o hÃ¡ conflito entre o estado antigo e novo
    player.currentPlaylist = foundPlaylistData;  // Use dados completos, nÃ£o metadata
    
    // ðŸ†• CRÃTICO: Encontrar o Ã­ndice CORRETO do vÃ­deo  na playlist
    player.currentVideoIndex = foundPlaylistData.videos.findIndex(v => v.id === foundVideo.id);
    
    if (player.currentVideoIndex === -1) {
        console.error('[Restore] âŒ VÃ­deo encontrado mas Ã­ndice nÃ£o localizado!');
        return false;
    }
    
    console.log('[Restore] ðŸ§¹ Estado anterior limpo - vÃ­deo restaurado no Ã­ndice:', player.currentVideoIndex);
    
    // ï¿½ðŸ§­ CRÃTICO: Restaurar a view CORRETA (pode ser Artista, Favoritos ou Playlist)
    console.log('[Restore] ðŸ§­ View anterior era:', saved.viewType);
    
    // Restaurar a view ANTES de chamar loadVideo
    // Isso garante que navigationContext estÃ¡ correto
    if (saved.viewType === 'artist' && saved.viewData?.name) {
        // Restaurar vista de artista
        console.log('[Restore] ðŸŽ¨ Restaurando view do artista:', saved.viewData.name);
        const artistName = saved.viewData.name;
        const artistVideos = [];
        
        // Procurar todos os vÃ­deos deste artista
        for (const playlist of player.playlistsIndex) {
            const data = await loadPlaylistByUrl(playlist.url);
            if (data?.videos) {
                const filtered = data.videos.filter(v => normalize(v.artist) === normalize(artistName));
                artistVideos.push(...filtered);
            }
        }
        
        if (artistVideos.length > 0) {
            // Preparar contexto de artista
            navigationContext.setCurrentView({
                type: 'artist',
                data: {
                    name: artistName,
                    videos: artistVideos,
                    id: `artist-${artistName}`
                }
            });
            player.currentPlaylistIndex = -1;
            console.log('[Restore] âœ… Contexto de artista restaurado');
        } else {
            console.warn('[Restore] âš ï¸ Nenhum vÃ­deo encontrado para artista:', artistName);
            // Fallback: restaurar com playlist completa (nÃ£o com formato incorreto)
            navigationContext.setCurrentView({
                type: 'playlist',
                data: foundPlaylistData
            });
        }
    } else if (saved.isFavorites === true) {
        // Restaurar vista de favoritos
        console.log('[Restore] â¤ï¸ Restaurando view de favoritos');
        player.viewingFavorites = true;
        navigationContext.setCurrentView({
            type: 'favorites',
            data: { videos: player.favorites || [] }
        });
    } else {
        // PadrÃ£o: restaurar a playlist que contÃ©m o vÃ­deo
        // ðŸ†• CRÃTICO: Usar formato correto {type: 'playlist', data: ...}
        console.log('[Restore] ðŸ“‹ Restaurando view da playlist:', foundPlaylist.name);
        navigationContext.setCurrentView({
            type: 'playlist',
            data: foundPlaylistData
        });
        player.viewingFavorites = false;  // Garantir que nÃ£o estÃ¡ em modo favoritos
    }
    
    console.log('[Restore] ðŸ§­ View restaurada:', {
        viewType: navigationContext.currentView?.type,
        viewName: navigationContext.currentView?.data?.name || navigationContext.currentView?.data?.id
    });
    
    // Validar tempo salvo (nÃ£o pode ser negativo ou > duraÃ§Ã£o esperada)
    const validTime = saved.currentTime >= 0 ? saved.currentTime : 0;
    
    // ï¿½ CRÃTICO: Restaurar estado interno do player ANTES de chamar loadVideo
    player.currentVideo = foundVideo;
    
    // ï¿½ðŸ”„ Restaurar vÃ­deo via loadVideo (que chama ytPlayer.cueVideoById)
    console.log('[Restore] ðŸŽ¬ Carregando vÃ­deo:', foundVideo.title);
    loadVideo(foundVideo);
    
    // ðŸ’¾ Armazenar tempo restaurado para pedir ao player depois
    // (O seek sÃ³ funciona APÃ“S o vÃ­deo estar CUED, que onPlayerStateChange vai detectar)
    player._restoreTime = validTime;
    player._restoreAutoPlay = saved.isPlaying;
    
    console.log('[Restore] ðŸ’¾ Agendado:', {
        tempo: validTime,
        autoPlay: saved.isPlaying
    });
    
    // ðŸŽ¯ CRÃTICO: Renderizar a sidebar para mostrar os items
    // sem isso o player restaura mas a sidebar fica vazia
    console.log('[Restore] ðŸ“‹ Renderizando sidebar...');
    loadPlaylistVideos();
    updateActivePlaylistItem();
    console.log('[Restore] âœ… Sidebar renderizada');
    
    return true;
    } finally {
        // ðŸ†• CRÃTICO: Sempre resetar a flag apÃ³s restore completar (sucesso ou erro)
        isRestoringPlayerState = false;
        console.log('[Restore] ðŸ”„ Modo restore finalizado - isRestoringPlayerState = false');
    }
}

// ============================================================================
// CACHE E ESTADO DE REQUISIÃ‡Ã•ES
// ============================================================================

const playlistCache = new Map();    // Map<url, playlistData>

let ytPlayer = null;
let ytPlayerInitialized = false;
let updateProgressInterval = null;
let progressDragging = false;
let addingItemToPlaylist = false;   // Flag para indicar se estamos adicionando um item a uma playlist
let pendingCueVideoId = null;
let youtubeApiRetryTimer = null;
let previousPlaylistState = null;   // Guardar estado anterior de playlist
let videoToAdd = null;              // Guardar vÃ­deo a ser adicionado
let youtubePlayerInstanceSequence = 0;
let activeYouTubePlayerInstanceId = null;
const youtubePlayerInstanceIds = new WeakMap();
let youtubeFirstDurationLogged = false;

// PWA Install
let pwaInstallPrompt = null;        // SerÃ¡ preenchido pelo evento beforeinstallprompt
let pwaInstallTimeout = null;       // Timer para mostrar o prompt depois de 30s

// ðŸ”” Service Worker Update
let pendingWorker = null;           // ReferÃªncia ao worker em espera para atualizaÃ§Ã£o

// Keyboard offset throttle & cache
let keyboardOffsetTimeout = null;   // Throttle para updateKeyboardOffset
let lastKeyboardOffset = 0;         // Cache do Ãºltimo offset calculado (evita reflow desnecessÃ¡rio)

// Theme Color Control (Android Navbar - PWA Excellence)
const THEME_COLOR = '#0F0D12';
let metaThemeColor = null;

// ðŸ’¾ PersistÃªncia de estado (localStorage throttle)
let lastPersistTime = 0;            // Throttle: Ãºltima vez que salvou
const PERSIST_THROTTLE_MS = 3000;   // Salvar a cada 3s (timeupdate)

// ðŸš€ Flag de inicializaÃ§Ã£o completa (para nÃ£o registrar primeira carga no histÃ³rico)
let appInitComplete = false;

// ðŸ§­ Flag para indicar que estamos restaurando estado do histÃ³rico
// Quando TRUE, setView() NÃƒO registra novamente no histÃ³rico
let isRestoringFromHistory = false;

// ðŸ§­ NAVEGAÃ‡ÃƒO DA SIDEBAR: HistÃ³rico de views (playlists, artistas, favoritos, etc)
const sidebarHistory = {
    stack: [],                      // Array de estados de view completos
    currentIndex: -1,               // PosiÃ§Ã£o atual no histÃ³rico
    
    /**
     * Captura um snapshot COMPLETO do estado atual
     * Inclui: tipo, dados, scroll, item selecionado, etc
     */
    captureSnapshot(viewState) {
        let dataDeepCopy = null;
        
        try {
            // Tentar fazer deep copy
            dataDeepCopy = JSON.parse(JSON.stringify(viewState.data));
        } catch (e) {
            // Se falhar (referÃªncia circular, etc), usar apenas referÃªncia
            console.warn('[SidebarHistory.captureSnapshot] âš ï¸ Deep copy falhou, usando referÃªncia:', {
                error: e.message,
                type: viewState.type,
                name: viewState.name
            });
            dataDeepCopy = viewState.data;
        }
        
        return {
            type: viewState.type,                    // 'playlist', 'artist', 'favorites'
            data: dataDeepCopy,                      // Deep copy (ou referÃªncia se falhar)
            name: viewState.name,                    // Nome para exibiÃ§Ã£o
            timestamp: Date.now(),                   // Quando foi capturado
            currentVideoIndex: player.currentVideoIndex,  // Qual vÃ­deo estava tocando
            currentPlaylistIndex: player.currentPlaylistIndex,
            scrollPosition: this.captureScrollPosition(),  // PosiÃ§Ã£o de scroll da sidebar
            dataSnapshot: {
                videoCount: viewState.data?.videos?.length || 0,
                hasItems: !!(viewState.data?.videos?.length)
            }
        };
    },
    
    /**
     * Captura a posiÃ§Ã£o de scroll atual da sidebar
     */
    captureScrollPosition() {
        try {
            const itemsContainer = document.querySelector('.playlist-items');
            return itemsContainer ? itemsContainer.scrollTop : 0;
        } catch (e) {
            console.warn('[SidebarHistory.captureScrollPosition] âš ï¸ Erro ao capturar scroll:', e.message);
            return 0;
        }
    },
    
    /**
     * Compara se dois estados sÃ£o EXATAMENTE idÃªnticos (evita duplicata imediata)
     * âš ï¸ CRÃTICO: SÃ³ rejeita se for 100% idÃªntico
     * Permite: mesma playlist visitada 2x (sÃ£o 2 momentos diferentes)
     * Rejeita: chamar push() duas vezes no mesmo frame (race condition)
     */
    isDuplicate(state1, state2) {
        if (!state1 || !state2) return false;
        
        // SÃ³ considera duplicata se:
        // 1. Tipo idÃªntico
        // 2. Name idÃªntico
        // 3. Ambas criadas no mesmo segundo (race condition)
        const sameSec = Math.floor(state1.timestamp / 1000) === Math.floor(state2.timestamp / 1000);
        if (!sameSec) return false;  // Se nÃ£o Ã© no mesmo segundo, Ã© diferente (contexto diferente)
        
        if (state1.type !== state2.type) return false;
        if (state1.name !== state2.name) return false;
        
        // Se Ã© playlist, comparar ID
        if (state1.type === 'playlist' && state2.type === 'playlist') {
            const id1 = state1.data?.id || state1.name;
            const id2 = state2.data?.id || state2.name;
            return id1 === id2;  // Mesmo ID = mesma playlist
        }
        
        return true;  // Mesma view, mesmo segundo = duplicata
    },
    
    /**
     * Adiciona um novo estado ao histÃ³rico
     * Remove qualquer histÃ³rico "forward" se houver
     * ðŸ”¥ CRÃTICO: SÃ³ adiciona apÃ³s a inicializaÃ§Ã£o estar completa
     * ðŸ†• CRÃTICO: Monitora se o estado REALMENTE mudou
     */
    push(viewState) {
        console.log('[SidebarHistory.push] ðŸ“Œ CHAMADO com:', {
            type: viewState?.type,
            name: viewState?.name,
            appInitComplete: appInitComplete,
            stackSize: this.stack.length
        });
        
        // âš ï¸ Durante a inicializaÃ§Ã£o, nÃ£o adicionar ao histÃ³rico
        if (!appInitComplete) {
            console.warn('[SidebarHistory.push] â¸ï¸ REJEITADO - InicializaÃ§Ã£o em progresso (appInitComplete=false)');
            console.log('[SidebarHistory.push] Stack atual:', this.stack.length, 'items');
            return;
        }
        
        console.log('[SidebarHistory.push] âœ… ACEITO - appInitComplete=true, prosseguindo...');
        
        try {
            // Capturar snapshot completo
            const newSnapshot = this.captureSnapshot(viewState);
            console.log('[SidebarHistory.push] âœ… Snapshot capturado com sucesso');
            
            // Verificar se Ã© duplicata (race condition) - MUITO RÃGIDO
            const previousState = this.stack[this.currentIndex];
            if (previousState && this.isDuplicate(previousState, newSnapshot)) {
                console.log('[SidebarHistory] â­ï¸ Duplicata detectada (mesmo estado no mesmo segundo)', {
                    type: newSnapshot.type,
                    name: newSnapshot.name
                });
                return;
            }
            
            // Remover forward history se existir
            if (this.currentIndex < this.stack.length - 1) {
                this.stack = this.stack.slice(0, this.currentIndex + 1);
            }
            
            this.stack.push(newSnapshot);
            this.currentIndex = this.stack.length - 1;
            
            console.log('[SidebarHistory.push] ðŸ“Œ Item adicionado ao stack:', {
                type: newSnapshot.type,
                name: newSnapshot.name,
                newStackSize: this.stack.length,
                newCurrentIndex: this.currentIndex
            });
            
            console.log('[SidebarHistory.push] ðŸ”„ Chamando updateButtons()...');
            this.updateButtons();
            console.log('[SidebarHistory.push] âœ… updateButtons() completado');
            
            console.log('[SidebarHistory] ðŸ“ Adicionado:', {
                type: newSnapshot.type,
                name: newSnapshot.name,
                videosCount: newSnapshot.dataSnapshot.videoCount,
                stackSize: this.stack.length,
                currentIndex: this.currentIndex,
                canGoBack: this.canGoBack(),
                canGoForward: this.canGoForward()
            });
            
            // ðŸ” DEBUG: Mostrar histÃ³rico completo apÃ³s adicionar
            console.log('[SidebarHistory.push] ðŸ“Š Chamando printHistory()...');
            this.printHistory();
            console.log('[SidebarHistory.push] âœ… SequÃªncia completa de push() finalizada');
            
        } catch (e) {
            console.error('[SidebarHistory.push] ðŸ”´ ERRO durante push():', {
                error: e.message,
                stack: e.stack,
                viewState: { type: viewState?.type, name: viewState?.name }
            });
        }
    },
    
    /**
     * Volta para o estado anterior
     */
    goBack() {
        console.log('[SidebarHistory.goBack] Tentando voltar...', {
            canGoBack: this.canGoBack(),
            currentIndex: this.currentIndex,
            stackSize: this.stack.length
        });
        
        try {
            if (this.canGoBack()) {
                this.currentIndex--;
                const targetState = this.stack[this.currentIndex];
                console.log('[SidebarHistory.goBack] âœ… Voltado para:', {
                    newIndex: this.currentIndex,
                    type: targetState?.type,
                    name: targetState?.name
                });
                this.restoreState();
                this.printHistory();
            } else {
                console.warn('[SidebarHistory.goBack] âŒ NÃ£o pode voltar (no inÃ­cio do histÃ³rico)');
            }
        } catch (e) {
            console.error('[SidebarHistory.goBack] ðŸ”´ ERRO:', e.message);
            this.updateButtons();
        }
    },
    
    /**
     * AvanÃ§a para o prÃ³ximo estado (se houver)
     */
    goForward() {
        console.log('[SidebarHistory.goForward] Tentando avanÃ§ar...', {
            canGoForward: this.canGoForward(),
            currentIndex: this.currentIndex,
            stackSize: this.stack.length
        });
        
        try {
            if (this.canGoForward()) {
                this.currentIndex++;
                const targetState = this.stack[this.currentIndex];
                console.log('[SidebarHistory.goForward] âœ… AvanÃ§ado para:', {
                    newIndex: this.currentIndex,
                    type: targetState?.type,
                    name: targetState?.name
                });
                this.restoreState();
                this.printHistory();
            } else {
                console.warn('[SidebarHistory.goForward] âŒ NÃ£o pode avanÃ§ar (no fim do histÃ³rico)');
            }
        } catch (e) {
            console.error('[SidebarHistory.goForward] ðŸ”´ ERRO:', e.message);
            this.updateButtons();
        }
    },
    
    /**
     * Verifica se pode voltar
     */
    canGoBack() {
        return this.currentIndex > 0;
    },
    
    /**
     * Verifica se pode avanÃ§ar
     */
    canGoForward() {
        return this.currentIndex < this.stack.length - 1;
    },
    
    /**
     * Restaura o estado COMPLETO no Ã­ndice atual
     * ðŸ†• Restaura nÃ£o apenas a view, mas tambÃ©m scroll, item selecionado, etc
     */
    restoreState() {
        try {
            if (this.currentIndex >= 0 && this.currentIndex < this.stack.length) {
                const state = this.stack[this.currentIndex];
                
                console.log('[SidebarHistory.restoreState] Restaurando:', {
                    type: state.type,
                    name: state.name,
                    videoIndex: state.currentVideoIndex,
                    scrollPos: state.scrollPosition
                });
                
                // ðŸ”¥ CRÃTICO: Sinalizar que estamos restaurando para nÃ£o registrar no histÃ³rico novamente
                isRestoringFromHistory = true;
                
                try {
                    // ðŸŽ¯ Regra de ouro: APENAS usar setView() durante restore
                    // NÃ£o chamar selectArtist() ou displayFavoritesList() diretamente
                    // para evitar chamadas aninhadas de setView()
                    
                    setView({
                        type: state.type,
                        data: state.data
                    });
                    
                    console.log('[SidebarHistory.restoreState] âœ… View restaurada via setView()');
                } finally {
                    // Resetar flag apÃ³s restauraÃ§Ã£o
                    isRestoringFromHistory = false;
                }
                
                // ðŸ†• Restaurar informaÃ§Ãµes adicionais com DELAY
                // Aguardar renderizaÃ§Ã£o completa antes de restaurar scroll/indicadores
                setTimeout(() => {
                    try {
                        // Restaurar posiÃ§Ã£o de scroll apÃ³s renderizaÃ§Ã£o
                        const itemsContainer = document.querySelector('.playlist-items');
                        if (itemsContainer && state.scrollPosition !== undefined) {
                            itemsContainer.scrollTop = state.scrollPosition;
                            console.log('[SidebarHistory] â†©ï¸ Scroll restaurado para:', state.scrollPosition);
                        }
                        
                        // Sincronizar estado favorito atual apÃ³s renderizaÃ§Ã£o
                        updatePlayingNowIndicator();
                    } catch (e) {
                        console.warn('[SidebarHistory.restoreState] âš ï¸ Erro ao restaurar efeitos:', e.message);
                    }
                }, 150);  // Aguardar 150ms para renderizaÃ§Ã£o completa
                
                this.updateButtons();
            }
        } catch (e) {
            console.error('[SidebarHistory.restoreState] ðŸ”´ ERRO ao restaurar estado:', {
                error: e.message,
                stack: e.stack
            });
            // Tentar pelo menos atualizar botÃµes
            this.updateButtons();
        }
    },
    
    /**
     * Atualiza o estado dos botÃµes de navegaÃ§Ã£o
     * ðŸ†• COM LOGGING DETALHADO para diagnÃ³stico
     */
    updateButtons() {
        try {
            const backBtn = document.getElementById('sidebarBackBtn');
            const forwardBtn = document.getElementById('sidebarForwardBtn');
            
            const canBack = this.canGoBack();
            const canForward = this.canGoForward();
            
            // ðŸ”¥ LOG CRÃTICO - Mostrar SEMPRE, mesmo que encontre os botÃµes
            console.log('[SidebarHistory.updateButtons] ðŸ” DIAGNÃ“STICO:', {
                stackSize: this.stack.length,
                currentIndex: this.currentIndex,
                canGoBack: canBack,
                canGoForward: canForward,
                backBtnFound: !!backBtn,
                forwardBtnFound: !!forwardBtn,
                timestamp: new Date().toLocaleTimeString()
            });
            
            if (!backBtn) {
                console.error('[SidebarHistory.updateButtons] ðŸ”´ ERRO CRÃTICO: sidebarBackBtn nÃ£o encontrado no DOM!');
                console.log('[SidebarHistory.updateButtons] Tentando buscar novamente...');
                const retryBackBtn = document.getElementById('sidebarBackBtn');
                console.log('[SidebarHistory.updateButtons] Resultado da retry:', !!retryBackBtn);
            }
            
            if (!forwardBtn) {
                console.error('[SidebarHistory.updateButtons] ðŸ”´ ERRO CRÃTICO: sidebarForwardBtn nÃ£o encontrado no DOM!');
            }
            
            if (backBtn) {
                // BotÃ£o sempre visÃ­vel (independente de ter histÃ³rico)
                backBtn.classList.remove('hidden');
                // Apenas desabilita se nÃ£o houver para voltar
                backBtn.disabled = !canBack;
                backBtn.classList.toggle('disabled', !canBack);
                const isDisabled = backBtn.disabled;
                console.log(`[SidebarHistory.updateButtons] Back btn: ${isDisabled ? 'disabled' : 'enabled'}`);
            }
            
            if (forwardBtn) {
                // BotÃ£o sempre visÃ­vel (independente de ter histÃ³rico)
                forwardBtn.classList.remove('hidden');
                // Apenas desabilita se nÃ£o houver para avanÃ§ar
                forwardBtn.disabled = !canForward;
                forwardBtn.classList.toggle('disabled', !canForward);
                const isDisabled = forwardBtn.disabled;
                console.log(`[SidebarHistory.updateButtons] Forward btn: ${isDisabled ? 'disabled' : 'enabled'}`);
            }
        } catch (e) {
            console.error('[SidebarHistory.updateButtons] ðŸ”´ ERRO ao atualizar botÃµes:', {
                error: e.message,
                stack: e.stack
            });
        }
    },
    
    /**
     * ðŸ” DEBUG: Mostra estado COMPLETO do histÃ³rico de navegaÃ§Ã£o
     * Ãštil para validar fluxo de voltar/avanÃ§ar
     */
    printHistory() {
        console.log('\nâ•”â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•—');
        console.log('â•‘ ðŸ“ SIDEBAR HISTORY - ESTADO COMPLETO                           â•‘');
        console.log('â• â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•£');
        console.log(`â•‘ Stack Size: ${String(this.stack.length).padEnd(3)}                                             â•‘`);
        console.log(`â•‘ Current Index: ${String(this.currentIndex).padEnd(2)}                                         â•‘`);
        console.log(`â•‘ Can Go Back: ${String(this.canGoBack()).padEnd(5)}                                       â•‘`);
        console.log(`â•‘ Can Go Forward: ${String(this.canGoForward()).padEnd(5)}                                   â•‘`);
        console.log('â• â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•£');
        
        if (this.stack.length === 0) {
            console.log('â•‘ [VAZIO - Nenhuma navegaÃ§Ã£o registrada]                          â•‘');
        } else {
            this.stack.forEach((state, idx) => {
                const isCurrent = idx === this.currentIndex;
                const prefix = isCurrent ? 'â†’ ' : '  ';
                const type = String(state.type).padEnd(10);
                const name = (state.name || 'Unnamed').substring(0, 35).padEnd(35);
                const mark = isCurrent ? ' â—„ ATUAL' : '';
                console.log(`â•‘ ${prefix}[${idx}] ${type} | ${name}${mark} â•‘`);
            });
        }
        
        console.log('â•šâ•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•\n');
    },
    
    /**
     * âœ… VALIDAÃ‡ÃƒO: Verifica se o histÃ³rico estÃ¡ consistente
     */
    validate() {
        const issues = [];
        
        if (this.currentIndex < -1 || this.currentIndex >= this.stack.length) {
            issues.push(`âŒ currentIndex invÃ¡lido: ${this.currentIndex} (stack size: ${this.stack.length})`);
        }
        
        if (this.canGoBack() && this.currentIndex <= 0) {
            issues.push(`âŒ Pode voltar mas estÃ¡ no inÃ­cio (index: ${this.currentIndex})`);
        }
        
        if (this.canGoForward() && this.currentIndex >= this.stack.length - 1) {
            issues.push(`âŒ Pode avanÃ§ar mas estÃ¡ no final (index: ${this.currentIndex})`);
        }
        
        if (issues.length === 0) {
            console.log('âœ… [SidebarHistory] ValidaÃ§Ã£o confirmada!');
            return true;
        } else {
            console.error('âŒ [SidebarHistory] Problemas detectados:');
            issues.forEach(issue => console.error(`   ${issue}`));
            return false;
        }
    },
    
    /**
     * Limpar histÃ³rico (Ãºtil para reset)
     */
    clear() {
        this.stack = [];
        this.currentIndex = -1;
        this.updateButtons();
    }
};


// ============================================================================
// CAMADA DE DADOS - LAZY LOADING COM CACHE
// ============================================================================

/**
 * Carrega o Ã­ndice de playlists (metadados)
 * @returns {Promise<Array>}
 */
async function loadPlaylistsIndex() {
    try {
        const response = await fetch('/data/playlists/index.json');
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const index = await response.json();
        player.playlistsIndex = Array.isArray(index) ? index : [];

        // ðŸ’¾ PersistÃªncia da Biblioteca (Requirement 8)
        storage.save('sanplayer:library_index', player.playlistsIndex);

        return player.playlistsIndex;
    } catch (error) {
        console.error('Erro ao carregar Ã­ndice de playlists:', error);

        // ðŸ“‚ Fallback para dados locais persistidos
        const savedIndex = storage.load('sanplayer:library_index');
        if (savedIndex) {
            console.log('[Library] Usando Ã­ndice persistido offline');
            player.playlistsIndex = savedIndex;
            return savedIndex;
        }

        return [];
    }
}

/**
 * Carrega uma playlist individual usando sua URL
 * @param {String} url - URL da playlist (do index.json)
 * @returns {Promise<Object|null>}
 */
async function loadPlaylistByUrl(url) {
    if (!url) return null;

    // Verificar cache
    if (playlistCache.has(url)) {
        return playlistCache.get(url);
    }

    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        
        // Extrair playlist da estrutura wrapper
        // Estrutura esperada: { playlists: [{ name, coverage, videos }] }
        const playlist = (data.playlists && data.playlists[0]) ? data.playlists[0] : data;

        // ðŸ’¾ PersistÃªncia da Playlist (Requirement 8)
        storage.save(`sanplayer:playlist:${url}`, playlist);

        // Armazenar em cache
        playlistCache.set(url, playlist);
        return playlist;
    } catch (error) {
        console.error(`Erro ao carregar playlist (${url}):`, error);

        // ðŸ“‚ Fallback para dados persistidos
        const savedPlaylist = storage.load(`sanplayer:playlist:${url}`);
        if (savedPlaylist) {
            console.log(`[Library] Usando playlist persistida offline: ${url}`);
            playlistCache.set(url, savedPlaylist);
            return savedPlaylist;
        }

        return null;
    }
}

/**
 * Carrega todas as playlists (para funcionalidades que precisam de todos os dados)
 * Usa cache quando possÃ­vel
 * @returns {Promise<Array>}
 */
async function loadAllPlaylists() {
    if (player.playlistsIndex.length === 0) {
        await loadPlaylistsIndex();
    }

    const playlists = [];
    
    for (const playlistMeta of player.playlistsIndex) {
        if (!playlistMeta.url) continue;
        
        const playlist = await loadPlaylistByUrl(playlistMeta.url);
        if (playlist) {
            playlists.push(playlist);
        }
    }

    return playlists;
}

/**
 * Busca um vÃ­deo por ID em todas as playlists carregadas (cache + index)
 * @param {String} videoId - ID do vÃ­deo
 * @returns {Promise<Object>} {playlist, video, playlistIndex}
 */
async function findVideoById(videoId) {
    // Primeiro, verificar playlists jÃ¡ em cache
    for (const [url, playlist] of playlistCache) {
        if (playlist.videos) {
            for (let i = 0; i < playlist.videos.length; i++) {
                if (playlist.videos[i].id === videoId) {
                    const playlistMeta = player.playlistsIndex.find(p => p.url === url);
                    return {
                        playlist: playlist,
                        video: playlist.videos[i],
                        playlistIndex: player.playlistsIndex.indexOf(playlistMeta),
                        videoIndex: i
                    };
                }
            }
        }
    }

    // Se nÃ£o estiver em cache, carregar todas as playlists
    const allPlaylists = await loadAllPlaylists();
    for (let playlistIndex = 0; playlistIndex < allPlaylists.length; playlistIndex++) {
        const playlist = allPlaylists[playlistIndex];
        if (playlist.videos) {
            for (let i = 0; i < playlist.videos.length; i++) {
                if (playlist.videos[i].id === videoId) {
                    return {
                        playlist: playlist,
                        video: playlist.videos[i],
                        playlistIndex: playlistIndex,
                        videoIndex: i
                    };
                }
            }
        }
    }

    return null;
}

// ============================================================================
// FUNÃ‡Ã•ES DE RENDER REUTILIZÃVEIS
// ============================================================================

/**
 * Renderiza um card para playlist, artista ou mÃºsica
 * @param {Object} data - {src, title, subtitle}
 * @returns {HTMLElement}
 */
function renderCard(data, config = {}) {
    const card = document.createElement('div');
    card.className = 'card';
    
    // ðŸ†• WRAPPER: ContÃªiner para imagem com background placeholder
    // Isso evita que o navegador mostre fundo vermelho enquanto imagem carrega
    const imgWrapper = document.createElement('div');
    imgWrapper.className = 'card-image-wrapper';
    
    const img = document.createElement('img');
    img.src = data.src;
    img.alt = data.title;
    img.className = 'card-image';
    img.addEventListener('error', () => { 
        img.src = '/covers/artists/default.jpg';
        img.classList.add('fallback-image');
    });
    
    imgWrapper.appendChild(img);
    
    const body = document.createElement('div');
    body.className = 'card-body card-overlay';
    
    const titleEl = document.createElement('div');
    titleEl.className = 'card-title';
    titleEl.textContent = data.title;
    
    const subtitleEl = document.createElement('div');
    subtitleEl.className = 'card-subtitle';
    subtitleEl.textContent = data.subtitle;
    
    body.appendChild(titleEl);
    body.appendChild(subtitleEl);
    card.appendChild(imgWrapper);
    card.appendChild(body);
    
    // Adicionar botÃ£o kebab se tipo for fornecido
    if (config.type === 'playlist' || config.type === 'artist') {
        const kebabBtn = document.createElement('button');
        kebabBtn.className = 'card-kebab';
        kebabBtn.setAttribute('aria-label', 'OpÃ§Ãµes');
        kebabBtn.appendChild(createSvgIcon('more-vert-case'));

        // CORREÃ‡ÃƒO: Adicione o evento de clique corretamente
        kebabBtn.addEventListener('click', (event) => {
            // Previne que o clique no botÃ£o ative um evento no card pai (se houver)
            event.stopPropagation(); 
            
            if (config.type === 'playlist') {
                openPlaylistShareModal(config.shareData);
            } else if (config.type === 'artist') {
                openArtistShareModal(config.shareData);
            }
        });
        
        card.appendChild(kebabBtn);
    }
    
    return card;
}

/**
 * Renderiza item de playlist
 * @param {Object} video - {id, title, artist}
 * @param {Number} index - Ã­ndice na lista
 * @returns {HTMLElement}
 */

/**
 * ðŸŽ¨ HELPER: Cria um elemento SVG icon reutilizÃ¡vel
 * PadrÃ£o: <svg><use href="/icons/package.svg#icon-id"></use></svg>
 * 
 * @param {String} iconId - ID do Ã­cone em package.svg (ex: 'menu-case', 'close-case')
 * @param {String} className - Classes CSS adicionais (ex: 'search-icon', 'shuffle-repeat')
 * @returns {SVGElement} SVG element com <use> reference
 */
function createSvgIcon(iconId, className = '') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', `icon ${className}`.trim());
    
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `/icons/package.svg#${iconId}`);
    
    svg.appendChild(use);
    return svg;
}

/**
 * Cria um SVG animado de equalizador (mini-indicador)
 * @returns {SVGElement} Elemento SVG com viewBox="0 0 24 24"
 */
function createEqualizerSVG() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('class', 'equalizer-icon');
    
    // Criar 4 barras do equalizador com cantos arredondados
    // Sem gradiente ou filtro - apenas cor vermelha sÃ³lida
    const barData = [
        { x: 3 },
        { x: 8 },
        { x: 13 },
        { x: 18 }
    ];
    
    barData.forEach((bar, idx) => {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('class', `eq-bar eq-bar-${idx}`);
        g.setAttribute('data-bar-index', idx);
        
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', bar.x);
        rect.setAttribute('y', '8');
        rect.setAttribute('width', '4');
        rect.setAttribute('height', '12');
        rect.setAttribute('rx', '2');
        rect.setAttribute('ry', '2');
        rect.setAttribute('fill', '#9d00ff');  // Cor roxa vibrante
        
        g.appendChild(rect);
        svg.appendChild(g);
    });
    
    return svg;
}

/**
 * Cria o container do indicador com o SVG
 * @returns {HTMLElement} Elemento div com classe playing-now-indicator
 */
function createPlayingIndicator() {
    const indicator = document.createElement('div');
    indicator.className = 'playing-now-indicator';
    indicator.appendChild(createEqualizerSVG());
    return indicator;
}

function renderPlaylistItem(video, index) {
    const item = document.createElement('div');
    item.className = 'playlist-item';
    item.setAttribute('data-video-index', index);
    // ðŸ†• CRÃTICO: Adicionar ID do vÃ­deo para indicador funcionar MESMO quando view muda
    item.setAttribute('data-video-id', video.id);
    
    const img = document.createElement('img');
    img.src = getArtistCoverUrl(video.artist);
    img.alt = video.artist;
    img.className = 'thumb-mini';
    img.addEventListener('error', () => { img.src = '/covers/artists/default.jpg'; });
    
    const info = document.createElement('div');
    info.className = 'playlist-info';
    
    const titleEl = document.createElement('span');
    titleEl.className = 'm-title';
    titleEl.textContent = video.title;
    
    const artistEl = document.createElement('span');
    artistEl.className = 'm-artist';
    artistEl.textContent = video.artist;
    
    info.appendChild(titleEl);
    info.appendChild(artistEl);
    
    // Container para o indicador (preenchido por updateActivePlaylistItem)
    const indicatorContainer = document.createElement('div');
    indicatorContainer.className = 'indicator-container';
    
    const kebabBtn = document.createElement('button');
    kebabBtn.className = 'kebab-btn';
    kebabBtn.setAttribute('data-index', index);
    kebabBtn.setAttribute('title', 'OpÃ§Ãµes');
    kebabBtn.appendChild(createSvgIcon('more-vert-case'));
    
    item.appendChild(img);
    item.appendChild(info);
    item.appendChild(indicatorContainer);
    item.appendChild(kebabBtn);
    
    return item;
}

/**
 * Renderiza header do modal com thumbnail + tÃ­tulo + artista + botÃ£o fechar
 * @param {Object} video - {title, artist}
 * @param {Function} onClose - callback para fechar
 * @returns {HTMLElement}
 */
function renderModalHeader(video, onClose) {
    const header = document.createElement('div');
    header.className = 'modal-header--item';
    
    const img = document.createElement('img');
    img.src = getArtistCoverUrl(video.artist);
    img.alt = video.artist;
    img.className = 'thumb';
    img.addEventListener('error', () => { img.src = 'covers/artists/default.jpg'; });
    
    const meta = document.createElement('div');
    meta.className = 'meta';
    
    const titleEl = document.createElement('div');
    titleEl.className = 'title';
    titleEl.textContent = video.title;
    
    const artistEl = document.createElement('div');
    artistEl.className = 'artist';
    artistEl.textContent = video.artist;
    
    meta.appendChild(titleEl);
    meta.appendChild(artistEl);
    
    const closeBtn = document.createElement('button');
    closeBtn.className = 'modal-close';
    closeBtn.setAttribute('aria-label', 'Fechar');
    closeBtn.appendChild(createSvgIcon('close-case'));
    closeBtn.addEventListener('click', onClose);
    
    header.appendChild(img);
    header.appendChild(meta);
    header.appendChild(closeBtn);
    
    return header;
}

/**
 * Renderiza linha de opÃ§Ã£o do modal (kebab)
 * @param {Object} data - {icon, text, onClick}
 * @returns {HTMLElement}
 */
function renderOptionRow(data) {
    const row = document.createElement('div');
    row.className = 'option-row is-clickable';
    
    const icon = document.createElement('div');
    icon.className = 'option-icon';
    
    // Mapear icon text para IDs de sprite
    const iconMap = {
        'share': 'share-case',
        'close': 'close-case',
        'more_vert': 'more-vert-case',
        'delete': 'delete-case',
        'edit': 'edit-case'
    };
    
    const iconId = iconMap[data.icon] || data.icon;
    icon.appendChild(createSvgIcon(iconId));
    
    const text = document.createElement('div');
    text.className = 'option-text';
    text.textContent = data.text;
    
    row.appendChild(icon);
    row.appendChild(text);
    
    if (data.onClick) {
        row.addEventListener('click', data.onClick);
    }
    
    return row;
}

/**
 * Renderiza separador visual
 * @returns {HTMLElement}
 */
function renderSeparator() {
    const sep = document.createElement('div');
    sep.className = 'option-separator';
    return sep;
}

// ============================================================================
// PERSISTÃŠNCIA DE ESTADO (localStorage)
// ============================================================================

/**
 * Salva o estado atual do player em localStorage
 * Chamado sempre que uma playlist ou artista Ã© carregado
 * 
 * NOVO: Salva tambÃ©m lastTrackId para recuperaÃ§Ã£o robusta
 */
function saveCurrentState() {
    try {
        // Obter vÃ­deo atual
        const currentVideo = player.currentPlaylist?.videos?.[player.currentVideoIndex];
        
        const state = {
            timestamp: Date.now(),
            
            // ðŸ†• Track ID (PRIMARY key para recovery robusto)
            lastTrackId: currentVideo?.id,
            
            // Legacy/Contexto (para retrocompatibilidade + UI recovery)
            playlistIndex: player.currentPlaylistIndex,
            playlistName: player.currentPlaylist?.name || player.currentPlaylist?.title,
            videoIndex: player.currentVideoIndex,
            
            // Contexto
            viewingFavorites: player.viewingFavorites,
            isArtist: player.currentPlaylistIndex === -1 && player.currentPlaylist?.name,
        };
        
        localStorage.setItem('sanplayer-state', JSON.stringify(state));
        
        if (USE_NEW_INIT_LOGIC) {
            console.log('[State] ðŸ’¾ Saved (new format):', {
                lastTrackId: state.lastTrackId,
                playlistIndex: state.playlistIndex,
                videoIndex: state.videoIndex,
            });
        }
    } catch (error) {
        // Persist current state
    }
}

/**
 * Restaura o Ãºltimo estado salvo em localStorage
 * @returns {Promise<Boolean>} true se conseguiu restaurar, false se nÃ£o havia estado salvo
 */
async function loadLastState() {
    try {
        const saved = localStorage.getItem('sanplayer-state');
        if (!saved) return false;
        
        const state = JSON.parse(saved);
        
        // Validar que o estado Ã© vÃ¡lido (nÃ£o muito antigo, etc)
        const age = Date.now() - state.timestamp;
        if (age > 30 * 24 * 60 * 60 * 1000) { // Mais de 30 dias = descartar
            localStorage.removeItem('sanplayer-state');
            return false;
        }
        
        // Se estava vendo favoritos, restaurar
        if (state.viewingFavorites) {
            player.viewingFavorites = true;
            displayFavoritesList();
            return true;
        }
        
        // Se era uma playlist de artista, restaurar
        if (state.isArtist && state.playlistName) {
            await selectArtist(state.playlistName);
            
            // Restaurar posiÃ§Ã£o do vÃ­deo se existir
            if (state.videoIndex >= 0 && state.videoIndex < player.currentPlaylist.videos.length) {
                player.currentVideoIndex = state.videoIndex;
                const video = player.currentPlaylist.videos[state.videoIndex];
                if (video) {
                    loadVideo(video);
                }
            }
            return true;
        }
        
        // Se tinha playlist normal, restaurar
        if (state.playlistIndex !== null && state.playlistIndex !== undefined && state.playlistIndex >= 0) {
            if (state.playlistIndex < player.playlistsIndex.length) {
                await selectPlaylistByIndex(state.playlistIndex);
                
                // Restaurar posiÃ§Ã£o do vÃ­deo se existir
                if (state.videoIndex >= 0 && state.videoIndex < player.currentPlaylist.videos.length) {
                    player.currentVideoIndex = state.videoIndex;
                    const video = player.currentPlaylist.videos[state.videoIndex];
                    if (video) {
                        loadVideo(video);
                    }
                }
                return true;
            }
        }
        
        return false;
    } catch (error) {
        console.warn('Erro ao restaurar estado de localStorage:', error);
        return false;
    }
}

// ============================================================================
// NOVA LÃ“GICA DE INICIALIZAÃ‡ÃƒO (Feature-flagged)
// ============================================================================

/**
 * ðŸ§­ DETERMINA QUAL TRACK DEVE SER CARREGADO - ARQUITETURA DE 3 CAMADAS
 * 
 * Layer 1: Estado Persistido (mÃ¡xima prioridade)
 * Layer 2: Primeira Visita (UX controlada)
 * Layer 3: Fallback TÃ©cnico (erro/edge case)
 * 
 * âš ï¸ NUNCA misture essas camadas. Cada uma tem responsabilidade clara.
 * 
 * ðŸ”’ CONGELADO: ResoluÃ§Ã£o de Track Inicial - LÃ“GICA CRÃTICA
 * 
 * âš ï¸ ATENÃ‡ÃƒO DESENVOLVEDORES: Esta funÃ§Ã£o Ã© fundamental para impedir desastres de UX.
 * 
 * REGRAS OBRIGATÃ“RIAS (NÃƒO QUEBRE):
 * 
 * 1ï¸âƒ£ DIFERENCIAÃ‡ÃƒO CRÃTICA: Params de CONTEÃšDO vs Params de MODAL
 *    - CONTEÃšDO (videoId, playlistId, artistId): Representam o que tocar
 *      â†’ Devem PULAR carregamento normal (deixar handleHashNavigation processar)
 *      â†’ Exemplo: ?videoId=xyz123, ?playlistId=brega, ?artistId=paulo
 *    
 *    - MODAL ONLY (?modal=playlists sem videoId/playlistId/artistId): Apenas UI
 *      â†’ Devem CARREGAR mÃºsica inicial NORMAL primeiro (localStorage/fallback)
 *      â†’ Depois handleHashNavigation() abre o modal POR CIMA
 *      â†’ Exemplo: ?modal=playlists (sem conteÃºdo)
 * 
 * 2ï¸âƒ£ FLUXOS QUE DEVEM CONTINUAR FUNCIONANDO:
 *    
 *    âœ… Shortcut PWA para Playlists:
 *       URL: index.html?modal=playlists
 *       Esperado: Player carrega mÃºsica salva + Modal de Playlists abre por cima
 *       Se quebrar: Player fica vazio, modal nÃ£o abre
 *    
 *    âœ… Shortcut PWA para Artistas:
 *       URL: index.html?modal=artists
 *       Esperado: Player carrega mÃºsica salva + Modal de Artistas abre por cima
 *       Se quebrar: Player fica vazio, modal nÃ£o abre
 *    
 *    âœ… Shortcut PWA para Favoritos:
 *       URL: index.html?modal=favorites
 *       Esperado: Player carrega mÃºsica salva + Lista de Favoritos abre por cima
 *       Se quebrar: Player fica vazio, lista nÃ£o abre
 *    
 *    âœ… Link Compartilhado de VÃ­deo (outro usuÃ¡rio):
 *       URL: index.html?videoId=xyz123
 *       Esperado: Player pula localStorage, toca o vÃ­deo compartilhado
 *       Se quebrar: Player carrega mÃºsica anterior do localStorage, nÃ£o a compartilhada
 *    
 *    âœ… Link Compartilhado de Playlist:
 *       URL: index.html?playlistId=brega
 *       Esperado: Player carrega a playlist "brega" com primeiro vÃ­deo tocando
 *       Se quebrar: Player carrega playlista anterior, nÃ£o a compartilhada
 * 
 * 3ï¸âƒ£ O QUE QUEBRARIA TUDO:
 *    âŒ Tratar ?modal= igual a videoId/playlistId/artistId (retornar skipTrackPlayback)
 *       â†’ Resultado: Player fica VAZIO no init
 *    
 *    âŒ Alterar a condiÃ§Ã£o `if (hasModalParam && !hasContentParams)` 
 *       â†’ Resultado: Shortcuts PWA carregam vazio
 *    
 *    âŒ Remover a diferenciaÃ§Ã£o entre hasContentParams e hasModalParam
 *       â†’ Resultado: Quebra tanto shared links quanto PWA shortcuts
 * 
 * 4ï¸âƒ£ PADRÃƒO DE PAIRING (OBRIGATÃ“RIO):
 *    Esta funÃ§Ã£o trabalha em DUPLA com handleHashNavigation():
 *    
 *    resolveInitialTrack() decide:
 *      â†’ skipTrackPlayback=true â†’ "NÃ£o toque nada, deixe handleHashNavigation() fazer tudo"
 *      â†’ trackId=abc123 â†’ "Toque este track diretamente"
 *      â†’ trackId=null (fluxo normal) â†’ "Carregue localStorage/fallback"
 *    
 *    handleHashNavigation() executa:
 *      â†’ Se params tÃªm videoId â†’ busca e toca o vÃ­deo
 *      â†’ Se params tÃªm playlistId â†’ carrega e toca a playlist
 *      â†’ Se params tÃªm artistId â†’ carrega e toca o artista
 *      â†’ Se params tÃªm modal â†’ abre o modal SOBRE a mÃºsica jÃ¡ carregada
 *    
 *    NUNCA SEPARAR ESSAS DUAS FUNÃ‡Ã•ES!
 * 
 * â›” LIMITE DE MODIFICAÃ‡ÃƒO:
 *    VocÃª pode:
 *      âœ… Adicionar novo tipo de modal (?modal=novo) â†’ certifique de tratar igual a outros
 *      âœ… Adicionar validaÃ§Ãµes de formato de param
 *      âœ… Adicionar logging mais detalhado
 *    
 *    VocÃª NÃƒO PODE:
 *      âŒ Mesclar a lÃ³gica de modal com conteÃºdo
 *      âŒ Alterar o significado de skipTrackPlayback
 *      âŒ Deixar player inicializar sem mÃºsica quando hÃ¡ shortcut
 *      âŒ Ignorar localStorage quando nÃ£o hÃ¡ params de conteÃºdo
 */
async function resolveInitialTrack() {
    const params = getRoutingParams();
    
    // ðŸ”¥ PRIORIDADE 1 (MÃXIMA): External URL Params (contenteful)
    // Se hÃ¡ parÃ¢metros de CONTEÃšDO (videoId, playlistId, artistId), IGNORAR localStorage
    const hasContentParams = params.has('videoId') || params.has('playlistId') || params.has('artistId');
    const hasModalParam = params.has('modal');
    
    if (hasContentParams) {
        console.log('[Init] ðŸ”— URL params de CONTEÃšDO detectados - IGNORANDO localStorage');
        console.log('[Init] ðŸ”— ParÃ¢metros encontrados:', {
            videoId: params.get('videoId'),
            playlistId: params.get('playlistId'),
            artistId: params.get('artistId'),
        });
        
        // Se tem videoId, resolver direto e tocar
        const videoId = params.get('videoId');
        if (videoId) {
            console.log(`[Init] ðŸŽµ Resolvendo track direto da URL: ${videoId}`);
            return {
                trackId: videoId,
                source: 'url',
            };
        }
        
        // Se tem playlistId ou artistId, deixar handleHashNavigation processar
        // Retornar sinal especial para NÃƒO tentar tocar diretamente
        console.log('[Init] ðŸ“‹ playlist/artista detectado - deixar handleHashNavigation processar');
        
        // ðŸ”’ GUARDRAIL: artistId vem JÃ DECODIFICADO do params.get()
        // NUNCA tente decodificar novamente, vai quebrar
        if (params.get('artistId')) {
            console.log(`[Init] ðŸ‘¤ artistId detectado: "${params.get('artistId')}" (jÃ¡ decodificado)`);
        }
        
        return {
            trackId: null,
            source: 'url',
            skipTrackPlayback: true,  // ðŸ”¥ Sinal para pular playTrackById
        };
    }
    
    // ðŸ”¥ CASO ESPECIAL: Se tem APENAS ?modal= (sem conteÃºdo)
    // Isso Ã© um shortcut PWA, nÃ£o um link compartilhado
    // Deve carregar a mÃºsica anterior NORMAL, depois handleHashNavigation abre o modal
    if (hasModalParam && !hasContentParams) {
        console.log('[Init] ðŸŽ¯ Modal shortcut detectado (?modal=...) - carregar track normal, depois abrir modal');
        // NÃƒO retorna aqui, continua fluxo normal de resoluÃ§Ã£o (localStorage/fallback)
    }
    
    // ðŸ”¥ LAYER 1: ESTADO PERSISTIDO (mÃ¡xima prioridade)
    console.log('[Init] ðŸ§­ Layer 1: Tentando restaurar estado persistido...');
    try {
        const saved = storage.load('sanplayer:state');
        if (!saved) throw new Error('No saved state');
        
        // Validar age (descartar se > 30 dias)
        const age = Date.now() - saved.timestamp;
        const MAX_STATE_AGE = 30 * 24 * 60 * 60 * 1000; // 30 dias
        if (age > MAX_STATE_AGE) {
            console.log('[Init] â° Saved state too old (>30 days), discarding');
            storage.remove('sanplayer:state');
            throw new Error('State expired');
        }
        
        // âœ… VALIDAÃ‡ÃƒO: Se tem currentVideoId E Ã© vÃ¡lido, usar isso
        if (saved.currentVideoId && typeof saved.currentVideoId === 'string') {
            console.log(`[Init] âœ… Layer 1 SUCCESS: Resumindo de ${saved.currentVideoId}`);
            return {
                trackId: saved.currentVideoId,
                source: 'localStorage',
                context: saved,
            };
        }
        
        throw new Error('Saved state invalid or corrupted');
    } catch (error) {
        console.warn(`[Init] âš ï¸ Layer 1 FAILED: ${error.message}`);
    }
    
    // ðŸ”¥ LAYER 2: PRIMEIRA VISITA (UX controlada)
    console.log('[Init] ðŸ§­ Layer 2: Verificando se primeira visita...');
    const hasVisited = localStorage.getItem('_san_player_visited');
    if (!hasVisited) {
        console.log('[Init] ðŸŽ¬ Layer 2: PRIMEIRA VISITA detectada â†’ usando INITIAL_TRACK_FALLBACK (UX controlada)');
        localStorage.setItem('_san_player_visited', Date.now().toString());
        hasVisitedBefore = false;
        return {
            trackId: INITIAL_TRACK_FALLBACK.id,
            source: 'first-visit',
        };
    }
    
    hasVisitedBefore = true;
    console.log('[Init] ðŸ“ Layer 2: UsuÃ¡rio jÃ¡ visitou antes');
    
    // ðŸ”¥ LAYER 3: FALLBACK TÃ‰CNICO (Ãºltimo recurso)
    console.log(`[Init] ðŸ§­ Layer 3: Fallback tÃ©cnico final â†’ ${INITIAL_TRACK_FALLBACK.id}`);
    return {
        trackId: INITIAL_TRACK_FALLBACK.id,
        source: 'technical-fallback',
    };
}

/**
 * Valida e carrega um track especÃ­fico pelo ID
 * Busca em cache primeiro, depois em todas as playlists se necessÃ¡rio
 * 
 * NOVO: Logging melhorado para diagnosticar problemas
 * 
 * @param {string} trackId - ID Ãºnico do vÃ­deo
 * @returns {Promise<{video, playlist, playlistIndex, videoIndex}|null>}
 */
async function resolveTrack(trackId) {
    if (!trackId) {
        console.warn('[Init] âŒ resolveTrack: Empty trackId');
        return null;
    }
    
    console.log(`[Init] ðŸ” resolveTrack: Buscando trackId="${trackId}"`);
    
    try {
        // Chamar findVideoById que jÃ¡ verifica cache + todas as playlists
        const result = await findVideoById(trackId);
        
        if (result) {
            console.log(`[Init] âœ… resolveTrack: ENCONTRADO - "${result.video.title}" by ${result.video.artist}`);
            console.log(`[Init] â„¹ï¸ LocalizaÃ§Ã£o: Playlist "${result.playlist.name}", Ã­ndice ${result.videoIndex}`);
            return result;
        }
        
        console.error(`[Init] âŒ resolveTrack: Track NÃƒO ENCONTRADO em nenhuma playlist`);
        console.error(`[Init] âš ï¸ Verifique: O ID "${trackId}" existe em um dos arquivos JSON de playlist?`);
        return null;
    } catch (error) {
        console.error(`[Init] âŒ resolveTrack: EXCEÃ‡ÃƒO ao procurar "${trackId}":`, error);
        return null;
    }
}

/**
 * Restaura o estado de uma playlist salva
 * Usado quando localStorage tem playlistIndex mas nÃ£o tem trackId
 * 
 * @param {object} context - Estado salvo { playlistIndex, videoIndex, ...}
 * @returns {Promise<boolean>} true se conseguiu
 */
async function restorePlaylistState(context) {
    try {
        if (context.playlistIndex >= 0 && context.playlistIndex < player.playlistsIndex.length) {
            console.log(`[Init] ðŸ“‹ Restoring playlist state: index=${context.playlistIndex}, video=${context.videoIndex}`);
            
            await selectPlaylistByIndex(context.playlistIndex);
            
            // Restaurar posiÃ§Ã£o do vÃ­deo se vÃ¡lida
            if (context.videoIndex >= 0 && context.videoIndex < player.currentPlaylist.videos.length) {
                player.currentVideoIndex = context.videoIndex;
                const video = player.currentPlaylist.videos[context.videoIndex];
                if (video) {
                    player.shouldPlayOnReady = true;
                    loadVideo(video);
                }
            }
            
            return true;
        }
    } catch (error) {
        console.error('[Init] Failed to restore playlist state:', error);
    }
    
    return false;
}

/**
 * Toca um track especÃ­fico pelo ID
 * ResponsÃ¡vel por: validar â†’ carregar â†’ configurar player â†’ renderizar
 * 
 * @param {string} trackId - ID Ãºnico do vÃ­deo
 * @returns {Promise<boolean>} true se conseguiu tocar, false caso contrÃ¡rio
 */
async function playTrackById(trackId) {
    if (!trackId) {
        console.warn('[Init] âŒ playTrackById: Empty trackId provided');
        return false;
    }

    // ðŸ“¶ VerificaÃ§Ã£o de Rede para ReproduÃ§Ã£o
    if (!navigator.onLine && !window.Android?.isOnline()) {
        console.warn('[Init] ðŸ“¶ Offline: Impedindo playTrackById de conteÃºdo remoto');
        // Mas permitimos carregar a UI do vÃ­deo (cue) para bootstrap offline
    }
    
    console.log(`[Init] ðŸŽ¯ playTrackById: Tentando tocar trackId="${trackId}"`);
    
    try {
        // [PASSO 1] Validar e carregar track
        const trackData = await resolveTrack(trackId);
        
        if (!trackData) {
            console.error(`[Init] âŒ playTrackById: resolveTrack retornou null/undefined para "${trackId}"`);
            console.warn(`[Init] âš ï¸ Dica: Verifique se o ID "${trackId}" existe em uma das suas playlists JSON`);
            return false;
        }
        
        // âš ï¸ VALIDAÃ‡ÃƒO DEFENSIVA: adaptar ao formato real
        let video = trackData.video;
        let playlist = trackData.playlist;
        let playlistIndex = trackData.playlistIndex;
        let videoIndex = trackData.videoIndex;
        
        if (!video) {
            console.error('[Init] âŒ playTrackById: video Ã© null/undefined');
            console.error('[Init] trackData:', trackData);
            return false;
        }

        // ðŸ”¥ GARANTIR PLAYLIST MESMO SE NÃƒO VIER (fallback playlist wrapper)
        if (!playlist) {
            console.warn('[Init] âš ï¸ playTrackById: Playlist nÃ£o encontrada, criando wrapper');

            playlist = {
                name: 'Single Track',
                videos: [video]
            };

            playlistIndex = -1;
            videoIndex = 0;
        }
        
        // [PASSO 2] VALIDAÃ‡ÃƒO FINAL: Garantir que video Ã© vÃ¡lido
        // âš ï¸ Edge case: playlist data corrupted, video object invalid
        if (!isValidTrack(video)) {
            console.error('[Init] âŒ Video invÃ¡lido apÃ³s resolveTrack:', video);
            const safeVideo = getSafeTrack(video);
            console.log('[Init] ðŸ›¡ï¸ Usando fallback safe track:', safeVideo.id);
            // Recursivamente tentar com o fallback
            return await playTrackById(safeVideo.id);
        }
        
        // [PASSO 3] Configurar estado do player
        player.currentPlaylist = playlist;
        player.currentPlaylistIndex = playlistIndex;
        player.currentVideoIndex = videoIndex;
        player.viewingFavorites = false;
        player.currentFavoriteId = undefined;
        player.shouldPlayOnReady = false;  // ðŸ”¥ INICIALIZACIÃ“N: nÃ£o tocar automaticamente
        player.isPlaying = false;          // ðŸ”¥ INICIALIZACIÃ“N: reset estado de play
        player.playOrder = [...Array(playlist.videos.length).keys()];
        player.originalOrder = [...player.playOrder];
        
        console.log('[Init] ðŸ“ playTrackById: Player state configured', {
            currentVideoIndex: player.currentVideoIndex,
            playlistName: playlist.name,
            videosCount: playlist.videos.length
        });
        
        // [PASSO 4] Renderizar UI
        updateCurrentVideoDisplay();
        loadPlaylistVideos();
        
        console.log('[Init] ðŸŽ¨ playTrackById: UI rendered');
        
        // [PASSO 5] Carregar vÃ­deo no player YouTube
        loadVideo(video);
        console.log('[Init] â–¶ï¸ playTrackById: Video loaded to YouTube player');
        
        // Persist current state
        saveCurrentState();
        
        console.log(`[Init] âœ… playTrackById SUCCESS: "${video.title}" by ${video.artist}`);
        return true;
    } catch (error) {
        console.error(`[Init] âŒ playTrackById EXCEPTION for "${trackId}":`, error);
        console.error('[Init] Stack:', error.stack);
        return false;
    }
}

/**
 * Camada de resiliÃªncia: tenta mÃºltiplas resoluÃ§Ãµes de forma agressiva
 * Se uma falha, tenta a prÃ³xima em sequÃªncia
 * 
 * NOVO: Garante que SEMPRE toca algo - nÃ£o deixa player vazio
 */
async function initializePlayerWithResilience() {
    console.log('[Init] ðŸš€ Starting resilient player initialization...');
    
    // [PASSO 1] Resolver qual track deve soar
    const resolution = await resolveInitialTrack();
    console.log('[Init] ðŸ“ PASSO 1 - Resolution:', { 
        source: resolution.source, 
        trackId: resolution.trackId,
        skipTrackPlayback: resolution.skipTrackPlayback,
        hasSavedContext: !!resolution.context
    });
    
    let played = false;
    
    // ðŸ”¥ CASO ESPECIAL: Se URL tem playlistId/artistId/modal
    // NÃƒO tocar nada aqui, deixar handleHashNavigation() fazer tudo
    // Sincronizar estado favorito atual
    if (resolution.skipTrackPlayback) {
        console.log('[Init] ðŸ“ PASSO 2: PULANDO - SEM o trackId direto (deixar handleHashNavigation() processar)');
        console.log('[Init] â„¹ï¸ handleHashNavigation() serÃ¡ chamado em sequÃªncia para processar playlist/artista/modal');
        console.log('[Init] âœ… initializePlayerWithResilience() OK - handleHashNavigation() tomarÃ¡ conta');
        // Sincronizar estado favorito atual
    }
    // [PASSO 2] Se tem trackId E nÃ£o Ã© skipTrackPlayback, tentar tocar diretamente
    if (resolution.trackId) {
        console.log(`[Init] ðŸ“ PASSO 2: Tentando tocar trackId = "${resolution.trackId}"`);
        played = await playTrackById(resolution.trackId);
        
        if (played) {
            console.log(`[Init] âœ… PASSO 2: SUCCESS - Track playing`);
            // Sincronizar estado favorito atual
        } else {
            console.warn(`[Init] âš ï¸ PASSO 2: FALHOU - playTrackById retornou false`);
        }
    }
    
    // [PASSO 3] Se falhou e tem contexto de playlist, restaurar assim
    if (!played && resolution.context?.playlistIndex >= 0) {
        console.log(`[Init] ðŸ“ PASSO 3: Restaurando playlist salva (index=${resolution.context.playlistIndex})`);
        played = await restorePlaylistState(resolution.context);
        
        if (played) {
            console.log(`[Init] âœ… PASSO 3: SUCCESS - Playlist restored`);
            // Sincronizar estado favorito atual
        } else {
            console.warn(`[Init] âš ï¸ PASSO 3: FALHOU - restorePlaylistState retornou false`);
        }
    }
    
    // [PASSO 4] Se O FALLBACK Ã© diferente do que tentou antes, tentar novamente
    // (Protege contra bugs de fallback ID invÃ¡lido sendo tentado em PASSO 2)
    if (!played && resolution.source !== 'fallback') {
        console.warn(`[Init] ðŸ“ PASSO 4: Fallback direto (source era ${resolution.source}, tentando ${INITIAL_TRACK_FALLBACK.id})`);
        played = await playTrackById(INITIAL_TRACK_FALLBACK.id);
        
        if (played) {
            console.log(`[Init] âœ… PASSO 4: SUCCESS - Fallback playing`);
            return; // ðŸ”¥ CRÃTICO
        } else {
            console.warn(`[Init] âš ï¸ PASSO 4: FALHOU - Fallback ID tambÃ©m nÃ£o encontrado!`);
        }
    }
    
    // [PASSO 5] ÃšLTIMA LINHA DE DEFESA: Carregar primeira playlist
    // Se chegou aqui, significa que:
    // - Fallback ID nÃ£o existe nas playlists
    // - Ou hÃ¡ erro crÃ­tico no sistema
    // âš ï¸ PROTEÃ‡ÃƒO: Se hÃ¡ localStorage com estado, NÃƒO execute este fallback agressivo
    if (storage.load('sanplayer:state')) {
        console.log('[Init] âš ï¸ PASSO 5: Estado salvo detectado - bloqueando fallback agressivo (deixar restorePlayerState() processar)');
        return;
    }
    
    if (player.playlistsIndex.length > 0) {
        console.error('[Init] ðŸ†˜ PASSO 5: CRITICAL - Nenhum track conseguiu tocar. Carregando primeira playlist como Ãºltimo recurso.');
        console.error('[Init] âš ï¸ ISSUE: Invalid INITIAL_TRACK_FALLBACK ID? ID="${INITIAL_TRACK_FALLBACK.id}" nÃ£o encontrado em nenhuma playlist!');
        
        await selectPlaylistByIndex(0);
        played = !!player.currentPlaylist;
    }
    
    // ValidaÃ§Ã£o final
    if (!played || !player.currentPlaylist) {
        // Sincronizar estado favorito atual
        console.error('[Init] âŒ Isso indica falha completa do sistema de inicializaÃ§Ã£o');
    } else {
        console.log('[Init] âœ… Player initialization complete');
    }
}

/**
 * Carrega estado padrÃ£o (primeira playlist)
 * Fallback para quando nÃ£o hÃ¡ histÃ³rico - LÃ“GICA LEGADA
 */
async function loadDefaultState_Legacy() {
    if (player.playlistsIndex.length > 0) {
        await selectPlaylistByIndex(0);
    }
}

/**
 * Wrapper para loadDefaultState() que usa a lÃ³gica apropriada
 * Se USE_NEW_INIT_LOGIC estÃ¡ habilitado, nÃ£o Ã© chamado (usa initializePlayerWithResilience)
 * Mantido para compatibilidade com cÃ³digo mais antigo
 */
async function loadDefaultState() {
    if (USE_NEW_INIT_LOGIC) {
        // NÃ£o deve chegar aqui na nova lÃ³gica
        console.warn('[Init] loadDefaultState() called but USE_NEW_INIT_LOGIC is true');
        await initializePlayerWithResilience();
    } else {
        // Usar lÃ³gica legada
        await loadDefaultState_Legacy();
    }
}

/**
 * ðŸŽ¬ Fecha um modal com animaÃ§Ã£o padrÃ£o de bottom-sheet
 * 
/**
 * ðŸŽ¯ CENTRAL: Abre qualquer modal com configuraÃ§Ã£o unificada
 * 
 * PadrÃ£o Ãºnico para todos os modais:
 * - Sem duplicaÃ§Ã£o de cÃ³digo
 * - Suporta focus automÃ¡tico
 * - Suporta callbacks personalizados
 * - Profissional e escalÃ¡vel
 * 
 * @param {string} modalId - ID do modal (ex: 'createPlaylistModal')
 * @param {object} config - ConfiguraÃ§Ã£o opcional
 *   - focusSelector: Selector do elemento para fazer focus (ex: '#newPlaylistName')
 *   - onOpen: Callback executado apÃ³s abrir
 */
function openModal(modalId, config = {}) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    
    // âœ… GERENCIAMENTO DE STACK: Se hÃ¡ outro modal aberto, fechÃ¡-lo primeiro
    // Modais que podem estar abertos: itemOptionsModal, userPlaylistsModal, createPlaylistModal, etc.
    const openModals = document.querySelectorAll('.modal.show, .input-modal.show');
    openModals.forEach(openModal => {
        if (openModal.id !== modalId) {
            // Fechar o modal anterior sem callback (para nÃ£o interferir)
            closeModalWithAnimation(openModal.id, null, true);
        }
    });
    
    // Abrir scrim se existir (bottom-sheets e input-modals tÃªm scrim)
    const scrimId = modalId + 'Scrim';
    const scrim = document.getElementById(scrimId);
    if (scrim) {
        scrim.classList.add('show');
        // âœ… CRÃTICO: Usar cloneNode() para remover listeners antigos
        const cleanScrim = scrim.cloneNode(true);
        scrim.parentNode.replaceChild(cleanScrim, scrim);
        
        // Adicionar listener NOVO para fechar ao clicar no scrim
        cleanScrim.addEventListener('click', () => closeModalWithAnimation(modalId), { once: true });
    }
    
    // Abrir modal
    modal.classList.add('show');
    
    // Fazer focus em elemento especÃ­fico (para inputs)
    if (config.focusSelector) {
        const input = modal.querySelector(config.focusSelector);
        if (input) {
            input.focus();
            // Para bottom-sheet com input: garantir visibilidade acima do teclado
            // Suporta ambos: .modal-bottom-sheet (modais genÃ©ricos) e .input-modal (input-modals)
            if (modal.classList.contains('modal-bottom-sheet') || modal.classList.contains('input-modal')) {
                ensureInputVisible();
            }
        }
    }
    
    // Callback personalizado
    if (config.onOpen) {
        config.onOpen();
    }
}

/**
 * FunÃ§Ã£o helper para gerenciar fechamento com animaÃ§Ã£o suave
 * AplicÃ¡vel a qualquer modal bottom-sheet futuro
 * 
 * @param {string} modalId - ID do modal a fechar (ex: 'playlistModal')
 * @param {function} callback - FunÃ§Ã£o a executar apÃ³s fechar (ex: restaurar conteÃºdo)
 * @param {boolean} skipAnimation - Se true, fecha sem animaÃ§Ã£o
 */
function closeModalWithAnimation(modalId, callback, skipAnimation = false) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    
    // Fechar scrim se existir
    const scrimId = modalId + 'Scrim';
    const scrim = document.getElementById(scrimId);
    
    // Apenas remover a classe .show - CSS transitions cuidam da animaÃ§Ã£o
    modal.classList.remove('show');
    if (scrim) {
        scrim.classList.remove('show');
        
        // âœ… CRÃTICO: Remover listener do scrim para evitar ghosting
        scrim.replaceWith(scrim.cloneNode(true));
    }
    
    if (callback) callback();
}

// ============================================================================
// ðŸ—ï¸ EXPOR FUNÃ‡Ã•ES PARA ONCLICK NO HTML (MÃ³dulo ES6)
// ============================================================================
// O app.js Ã© carregado como type="module", entÃ£o funÃ§Ãµes nÃ£o sÃ£o globais.
// Precisamos expor explicitamente as funÃ§Ãµes chamadas via onclick no HTML.
window.closeModalWithAnimation = closeModalWithAnimation;
window.closePlaylistsModal = closePlaylistsModal;
window.closeArtistsModal = closeArtistsModal;
window.closeSearchModal = closeSearchModal;
window.closeCreatePlaylistModal = closeCreatePlaylistModal;
window.closeEditPlaylistModal = closeEditPlaylistModal;
window.closeUserMenuModal = closeUserMenuModal;
window.closeUserPlaylistsModal = closeUserPlaylistsModal;
window.closeItemOptionsModal = closeItemOptionsModal;

async function initApp() {
    // ðŸ”’ Proteger contra mÃºltiplas inicializaÃ§Ãµes
    if (playerInitialized) {
        console.warn('[Init] âš ï¸ Player jÃ¡ foi inicializado. Ignorando segunda execuÃ§Ã£o.');
        return;
    }

    console.log('[Init] ðŸ“± Inicializando SanPlayer...');

    // Keep the content area aligned with the actual header and player footer,
    // including the warm-start paths that return before the full initialization.
    setLayoutVars();
    scheduleLayoutVars();
    window.addEventListener('resize', scheduleLayoutVars);
    window.addEventListener('orientationchange', scheduleLayoutVars);
    window.addEventListener('pageshow', scheduleLayoutVars);
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', scheduleLayoutVars);
    }
    
    // ðŸ”„ DETECÃ‡ÃƒO DE WARM/COLD START - PRIMEIRA VEZ AQUI
    if (APP_IS_WARM_START === null) {
        // ðŸŽ¯ Primeiro DOMContentLoaded: marcar cold start
        if (!sessionStorage.getItem('app-init-marker')) {
            sessionStorage.setItem('app-init-marker', 'cold');
            APP_IS_WARM_START = false;
            console.log('[Init] ðŸ†• COLD START - Primeira inicializaÃ§Ã£o');
        } else {
            // PÃ¡gina recarregou mas onWarmStartResume nÃ£o foi chamado
            // (pode acontecer em caso de erro)
            APP_IS_WARM_START = isWarmStart();
            console.log('[Init] ðŸ”„ InicializaÃ§Ã£o:', APP_IS_WARM_START ? 'WARM' : 'COLD');
        }
    }
    
    // âš ï¸ WARM START DETECTION: Se app estava rodando, NÃƒO fazer init pesado
    if (APP_IS_WARM_START) {
        console.log('[Init] ðŸ”„ WARM START DETECTADO - Pulando inicializaÃ§Ã£o pesada');
        console.log('[Init] âœ… Restaurando estado da memÃ³ria (nÃ£o refetch)...');
        
        // Caso 1: Tudo em memÃ³ria, sem recriaÃ§Ã£o DOM
        if (player.currentPlaylist && ytPlayer && getYouTubePlayerIframe()) {
            console.log('[Init] ðŸ“€ Player e playlist jÃ¡ em memÃ³ria - resumindo');
            playerInitialized = true;
            appInitComplete = true;
            
            // Apenas setup mÃ­nimo de listeners
            setupEventListeners();
            updateNotificationIconState();
            setupNotificationButtonListener();
            
            // Sincronizar UI com estado existente
            refreshPlayerUI();
            
            console.log('[Init] âœ… WARM START - App retomado com sucesso (sem reload)');
            return;  // â† EXIT AQUI, nÃ£o continuar init
        }
        
        // Caso 2: JS preservado mas DOM foi recriado (WebView)
        if (player.currentPlaylist && ytPlayer) {
            console.log('[Init] ðŸ”§ DOM recriado detectado - recriando YouTube player');
            // Reset player flags para recriaÃ§Ã£o
            ytPlayerInitialized = false;
            ytPlayer = null;
            
            // Recriar player do YouTube
            onYouTubeIframeAPIReady('warm-start');
            
            playerInitialized = true;
            appInitComplete = true;
            setupEventListeners();
            updateNotificationIconState();
            setupNotificationButtonListener();
            refreshPlayerUI();
            
            console.log('[Init] âœ… WARM START - YouTube player recriado, app retomado');
            return;  // â† EXIT
        }
    }

    console.log('[Init] ðŸ†• COLD START - InicializaÃ§Ã£o completa...');

    // ðŸ“¶ Sincronizar estado inicial de rede (CRÃTICO: deve ser feito ANTES de qualquer fetch)
    console.log('[Init] ðŸ“¶ Verificando estado de rede...');
    if (window.Android && typeof window.Android.isOnline === 'function') {
        const androidOnline = window.Android.isOnline();
        console.log('[Init] ðŸ”— Android Bridge disponÃ­vel - estado:', androidOnline ? 'ONLINE' : 'OFFLINE');
        networkState.update(androidOnline);
    } else {
        const navOnline = navigator.onLine;
        console.log('[Init] ðŸ”— Usando navigator.onLine - estado:', navOnline ? 'ONLINE' : 'OFFLINE');
        networkState.update(navOnline);
    }

    // ðŸŽ¯ BANNER: Fluxo de inicializaÃ§Ã£o
    console.log('');
    console.log('â•”â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•—');
    console.log('â•‘ ðŸŽµ SAN PLAYER - FLUXO DE INICIALIZAÃ‡ÃƒO                        â•‘');
    console.log('â•‘                                                                â•‘');
    console.log('â•‘ 1ï¸âƒ£  Primeira vez â†’ INITIAL_TRACK_FALLBACK (Helios Deep)       â•‘');
    console.log('â•‘ 2ï¸âƒ£  PrÃ³ximas â†’ localStorage (resumir do ponto anterior)       â•‘');
    console.log('â•‘                                                                â•‘');
    console.log('â•‘ ðŸ“š Leia: INITIALIZATION_FLOW.md                               â•‘');
    console.log('â•šâ•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•');
    console.log('');

    initPlayerUI(); // Inicializa UI primeiro

    // Criar o YouTube player uma Ãºnica vez, independentemente dos parÃ¢metros da URL
    onYouTubeIframeAPIReady('init-app');

    // Sincronizar estado favorito atual
    // Assim quando updateFavoriteButton() for chamada, player.favorites jÃ¡ estÃ¡ populado
    loadFavorites();
    
    // ============================================================================
    // NOVA LÃ“GICA DE INICIALIZAÃ‡ÃƒO (Feature-flagged)
    // ============================================================================
    if (USE_NEW_INIT_LOGIC) {
        console.log('[Init] ðŸ†• Using NEW initialization logic (v2)');
        console.log('[Init] Feature flag: USE_NEW_INIT_LOGIC =', USE_NEW_INIT_LOGIC);
        
        // âš ï¸ CRÃTICO: Carregar Ã­ndice ANTES de restaurar (restorePlayerState precisa dele)
        // Mas pular a seleÃ§Ã£o visual para evitar recarregamento
        console.log('[Init] ðŸ“¦ [PASSO 0] Carregando Ã­ndice de playlists...');
        await loadPlaylistsIndex();
        
        // ðŸ”¥ NOVO FLUXO CORRETO: Restaurar PRIMEIRO (ANTES de seleÃ§Ã£o visual), init SÃ“ se restauraÃ§Ã£o falhar
        // âš ï¸ CRÃTICO: Restaurar ANTES de visualizar/selecionar para evitar recarregar lista visual
        console.log('[Init] ðŸ”„ [PASSO 1] Tentando restaurar estado do localStorage...');
        const restored = await restorePlayerState();
        
        if (restored) {
            console.log('[Init] âœ… [PASSO 1] Estado restaurado com sucesso - pulando inicializaÃ§Ã£o normal');
        } else {
            console.log('[Init] ðŸ“ [PASSO 1] Nenhum estado prÃ©vio - continuando fluxo normal');
            console.log('[Init] ðŸŽ¯ [PASSO 2] Executando inicializaÃ§Ã£o com resiliÃªncia...');
            // Usar nova lÃ³gica com resiliÃªncia APENAS se nÃ£o houver estado
            await initializePlayerWithResilience();
        }
        
        // Sincronizar estado favorito atual
        // Garante que o novo track estÃ¡ visÃ­vel na UI
        refreshPlayerUI();
        
        // ï¿½ðŸ”’ MARCA COMO INICIALIZADO (bloqueia overlays)
        playerInitialized = true;
        console.log('[Init] ðŸ”’ Player initialized. Lock acquired.');
        
        if (restored) {
            console.log('[Init] ðŸ“ [RESUMO] 2Âª+ execuÃ§Ã£o â†’ localStorage restaurado');
        } else {
            console.log('[Init] ðŸ“ [RESUMO] 1Âª execuÃ§Ã£o â†’ INITIAL_TRACK_FALLBACK ativado');
        }
    } else {
        // ðŸ”’ LEGADO DESABILITADO: Manter apenas para referÃªncia histÃ³rica
        // Se vocÃª precisar voltar ao sistema antigo, mude USE_NEW_INIT_LOGIC para false
        // MAS: Sistema antigo pode ter conflitos com o novo. Use com cuidado.
        console.log('[Init] ðŸ”´ Using LEGACY initialization logic (v1) - NÃƒO RECOMENDADO');
        
        // âŒ CÃ“DIGO ANTIGO - NÃƒO USE EM PRODUÃ‡ÃƒO
        if (false) {  // Force desabilitar permanentemente
            const restored = await loadLastState();
            if (!restored) {
                await loadDefaultState_Legacy();
            }
        }
        playerInitialized = true;
    }
    
    // ============================================================================
    // RESTO DA INICIALIZACIÃ“N (Comum a ambas as lÃ³gicas)
    // ============================================================================
    
    // âœ¨ Roteamento: processa qualquer parÃ¢metro (?modal=, ?artist=, etc)
    // CRÃTICO para links compartilhados: handleHashNavigation() DEVE ser chamada
    // quando hay playlistId, artistId ou modal, INDEPENDENTE da nova lÃ³gica
    const params = getRoutingParams();
    const hasVideoParam = params.has('videoId');
    const hasPlaylistParam = params.has('playlistId');
    const hasArtistParam = params.has('artistId');
    const hasModalParam = params.has('modal');

    /* ==========================================================================
     @lock - SAFE AREA COMPONENT
     DO NOT MODIFY: This block protects shared-link routing for ?videoId.
     Future edits here may break the app's ability to open shared videos.
     ========================================================================== */
    
    // Sincronizar estado favorito atual
    // ORDEM OBRIGATÃ“RIA:
    // 1ï¸âƒ£ setupEventListeners() PRIMEIRO - registra todos os listeners
    // 2ï¸âƒ£ handleHashNavigation() DEPOIS - processa params e clica nos botÃµes
    // 
    // âš ï¸ SE INVERTER A ORDEM:
    // - btn.click() serÃ¡ chamado ANTES dos listeners existirem
    // - Nada acontece, modais nÃ£o abrem
    // - Player aparenta estar travado
    // - O problema Ã© SILENCIOSO (nenhum erro no console)
    // 
    // ðŸ”’ JAMAIS SEPARAR ESSAS DUAS LINHAS OU INVERTER A ORDEM
    setupEventListeners();
    
    // ðŸ”” Inicializar sistema de notificaÃ§Ãµes (atualizaÃ§Ã£o SW)
    updateNotificationIconState();  // Restaurar estado ao carregar
    setupNotificationButtonListener();  // Setup listener do botÃ£o
    
    if (hasVideoParam || hasPlaylistParam || hasArtistParam || hasModalParam) {
        console.log('[Init] ðŸ”— ParÃ¢metros de navegaÃ§Ã£o detectados, chamando handleHashNavigation()');
        console.log('[Init] Params:', { videoId: params.get('videoId'), playlistId: params.get('playlistId'), artistId: params.get('artistId'), modal: params.get('modal') });
        await handleHashNavigation();
    }
    
    setupMobileSearch();
    buildSearchIndex();
    setupSidbarMobile();

    // Setup do teclado mobile com delay seguro para inicializaÃ§Ã£o
    // Garante que o visualViewport tenha dados precisos
    document.documentElement.style.setProperty('--keyboard-offset', '0px');
    
    setTimeout(() => {
        updateKeyboardOffset();
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', updateKeyboardOffset);
            window.visualViewport.addEventListener('resize', handleViewportChangeForInput);
            window.visualViewport.addEventListener('scroll', updateKeyboardOffset);
            // Detectar zoom
            window.visualViewport.addEventListener('resize', detectZoomChange);
        }
    }, 100);

    // Setup de listeners para inputs/textareas em modais
    // Detecta quando um input ganha/perde foco para controlar scroll
    document.addEventListener('focus', (e) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
            ensureInputVisible();
        }
    }, true);
    
    document.addEventListener('blur', (e) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
            clearActiveInput();
        }
    }, true);

    // Inicializar detecÃ§Ã£o de zoom
    initZoomDetection();

    // Sincronizar estado favorito atual
    // Importante para PWA: manter posiÃ§Ã£o exata quando usuÃ¡rio volta
    window.addEventListener('pagehide', () => {
        saveCurrentState();
    });
    
    // Fallback para navegadores que nÃ£o suportam pagehide
    window.addEventListener('beforeunload', () => {
        saveCurrentState();
    });

    // Registrar Service Worker
    initServiceWorker();
    
    // Inicializar listeners de PWA install
    initPWAInstall();
    
    // âœ¨ EXCELÃŠNCIA PWA: Sincronizar tema de Android
    initThemeColor();

    safeRender();
    
    // ðŸ”’ GARANTIA OFFLINE: Se inicializamos offline, garantir placeholder visÃ­vel
    // Este check ocorre APÃ“S toda a UI estar pronta
    if (!networkState.online) {
        console.log('[Init] ðŸ“¦ App iniciado OFFLINE - garantindo placeholder visÃ­vel');
        showPlayerPlaceholder(true);
        // ðŸ†• NÃƒO mostrar banner aqui - o networkchange listener jÃ¡ gerencia isso
        // A flag previousOnlineState === null garante que nÃ£o mostra na inicializaÃ§Ã£o
    } else {
        console.log('[Init] ðŸ“¡ App iniciado ONLINE - nenhum placeholder necessÃ¡rio');
    }
    
    // âœ… MARCA INICIALIZAÃ‡ÃƒO COMO COMPLETA (agora histÃ³rico pode funcionar)
    appInitComplete = true;
    
    // ðŸ§­ REGISTRAR ESTADO INICIAL NO HISTÃ“RICO
    // ApÃ³s app estar completa, registra a primeira playlist como ponto de partida
    if (player.currentPlaylist) {
        sidebarHistory.push({
            type: 'playlist',
            data: player.currentPlaylist,
            name: player.currentPlaylist?.name
        });
        console.log('[Init] ðŸ§­ Estado inicial registrado no histÃ³rico:', player.currentPlaylist.name);
    }
    
    console.log('[Init] âœ… App initialization complete. Sidebar history tracking ENABLED.');
    console.log('');
    console.log('â•”â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•—');
    console.log('â•‘ âœ¨ SAN PLAYER PRONTO                                          â•‘');
    console.log('â•‘                                                                â•‘');
    console.log('â•‘ ðŸ“š DocumentaÃ§Ã£o: INITIALIZATION_FLOW.md                        â•‘');
    console.log('â•‘ ðŸ› Debug: Verifique console para logs [Init]                  â•‘');
    console.log('â•‘ ðŸ§­ HistÃ³rico: Digite "navHistory()" no console               â•‘');
    console.log('â•‘                                                                â•‘');
    console.log('â•šâ•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•');
    console.log('');
    
    // ðŸ” DEBUG GLOBAL: FunÃ§Ã£o para inspecionar histÃ³rico a qualquer momento
    window.navHistory = function() {
        console.log('[DEBUG] navHistory() chamado');
        sidebarHistory.printHistory();
        sidebarHistory.validate();
    };
    
    // Alias para print apenas
    window.navStack = function() {
        console.log('[DEBUG] navStack() chamado');
        sidebarHistory.printHistory();
    };
    
    console.log('[Init] ðŸ§­ FunÃ§Ãµes de debug globais configuradas:');
    console.log('[Init]    - window.navHistory() : Mostra histÃ³rico completo + validaÃ§Ã£o');
    console.log('[Init]    - window.navStack() : Mostra apenas o histÃ³rico');
}

document.addEventListener('DOMContentLoaded', initApp);

function safeRender() {
    requestAnimationFrame(() => {
        refreshPlayerUI();
    });
}


let layoutVarsFrameId = null;

function scheduleLayoutVars() {
    if (layoutVarsFrameId !== null) return;

    layoutVarsFrameId = requestAnimationFrame(() => {
        layoutVarsFrameId = null;
        setLayoutVars();
    });
}

// Sincroniza as variÃ¡veis CSS de altura do header/footer com os valores reais do DOM
function setLayoutVars() {
    const root = document.documentElement;
    const footer = document.querySelector('.app-player-footer');
    const header = document.querySelector('.app-header');

    const footerHeight = footer ? Math.ceil(footer.getBoundingClientRect().height) : 0;
    const headerHeight = header ? Math.ceil(header.getBoundingClientRect().height) : 0;

    if (footer) root.style.setProperty('--footer-height', `${footerHeight}px`);
    if (header) root.style.setProperty('--header-height', `${headerHeight}px`);

    // Usar ResizeObserver apenas para footer (header nÃ£o muda de altura dinamicamente)
    if (typeof ResizeObserver !== 'undefined' && footer && !footer.__observing) {
        try {
            const ro = new ResizeObserver(scheduleLayoutVars);
            ro.observe(footer);
            footer.__observing = true;
        } catch (e) {
            // ignore
        }
    }
}

// Atualiza offset do teclado mobile usando visualViewport (com throttle)
function updateKeyboardOffset() {
    // Throttle: sÃ³ atualiza a cada 100ms mÃ¡ximo (evita flutuar em mobile)
    if (keyboardOffsetTimeout) return;
    
    keyboardOffsetTimeout = setTimeout(() => {
        keyboardOffsetTimeout = null;
    }, 100);
    
    const vv = window.visualViewport;
    if (!vv) return;  // Fallback: browser sem visualViewport

    // Calcula o offset do teclado
    const offset = window.innerHeight - (vv.height + vv.offsetTop);
    
    // Valida se o offset Ã© razoÃ¡vel (nÃ£o pode ser maior que 50% da tela)
    // Para evitar valores absurdos na inicializaÃ§Ã£o
    const maxReasonableOffset = window.innerHeight * 0.5;
    const validOffset = Math.max(0, Math.min(offset, maxReasonableOffset));
    
    // âœ¨ OtimizaÃ§Ã£o: sÃ³ atualiza CSS se o offset realmente mudou
    // Evita reflows desnecessÃ¡rios que causam jank
    if (validOffset !== lastKeyboardOffset) {
        lastKeyboardOffset = validOffset;
        document.documentElement.style.setProperty(
            '--keyboard-offset',
            `${validOffset}px`
        );
        
        // Sincroniza altura do viewport quando teclado abre/fecha
        setLayoutVars();
    }
}

// ============================================================================
// DETECÃ‡ÃƒO DE ZOOM (ACESSIBILIDADE)
// ============================================================================

let previousZoomLevel = 1;
let zoomAlertShown = false; // Flag para evitar mÃºltiplos alertas

function initZoomDetection() {
    // Detector inicial via visualViewport
    if (window.visualViewport) {
        previousZoomLevel = window.visualViewport.scale;
    } else {
        previousZoomLevel = 1;
    }
}

function detectZoomChange() {
    if (!window.visualViewport) return;
    
    const currentZoom = window.visualViewport.scale;
    
    // Detectar qualquer zoom acima do threshold (independente de velocidade)
    if (currentZoom > 1.01 && !zoomAlertShown) {
        // Mostrar alert apenas uma vez atÃ© o zoom ser cancelado
        showZoomAlert();
        zoomAlertShown = true;
    }
    // Se voltou ao normal (zoom = 1), resetar a flag
    else if (currentZoom <= 1.01) {
        zoomAlertShown = false;
    }
    
    previousZoomLevel = currentZoom;
}

function showZoomAlert() {
    const modal = document.getElementById('zoomAlertModal');
    const understandBtn = document.getElementById('zoomUnderstandBtn');
    
    if (!modal || !understandBtn) return;
    
    // Exibir modal
    modal.classList.add('show');
    
    // Handler para botÃ£o "Entendi" - usar 'once: true' para evitar mÃºltiplos listeners
    understandBtn.addEventListener('click', closeZoomAlert, { once: true });
}

function closeZoomAlert() {
    const modal = document.getElementById('zoomAlertModal');
    if (modal) {
        modal.classList.remove('show');
    }
    
    // Sincronizar estado favorito atual
    // Caso contrÃ¡rio, modais subsequentes ficam deslocados para baixo
    document.documentElement.style.setProperty('--keyboard-offset', '0px');
    if (typeof lastKeyboardOffset !== 'undefined') {
        lastKeyboardOffset = 0;
    }
}

// ============================================================================
// ðŸ“± KEYBOARD INPUT HANDLING (PROFISSIONAL)
// Garante que inputs ficam visÃ­veis acima do teclado virtual
// ============================================================================

let activeInputElement = null;
let inputScrollTimeout = null;

/**
 * ForÃ§a o input/textarea a ficar visÃ­vel acima do teclado
 * TÃ©cnica profissional: scroll suave para centro da Ã¡rea visÃ­vel
 */
function ensureInputVisible() {
    const activeElement = document.activeElement;
    
    // Verifica se Ã© um input ou textarea
    if (!activeElement || (activeElement.tagName !== 'INPUT' && activeElement.tagName !== 'TEXTAREA')) {
        return;
    }
    
    activeInputElement = activeElement;
    
    // Limpar timeout anterior para evitar scrolls conflitantes
    if (inputScrollTimeout) clearTimeout(inputScrollTimeout);
    
    // Delay: aguarda a animaÃ§Ã£o do modal terminar (400ms) + tempo para o teclado aparecer
    // Total: 500ms garante que tudo estÃ¡ posicionado antes do scroll
    inputScrollTimeout = setTimeout(() => {
        if (activeInputElement && activeInputElement.offsetParent !== null) {
            // ScrollIntoView com comportamento suave e centralizado
            activeInputElement.scrollIntoView({
                behavior: 'smooth',
                block: 'center'
            });
            
            // Extra safety: focar novamente para garantir que o input estÃ¡ ativo
            activeInputElement.focus();
        }
        inputScrollTimeout = null;
    }, 500);
}

/**
 * Monitora mudanÃ§as no viewport (abertura/fechamento do teclado)
 * Refaz o scroll se necessÃ¡rio
 */
function handleViewportChangeForInput() {
    // Se hÃ¡ um input ativo, garantir que ele continua visÃ­vel
    if (activeInputElement && activeInputElement.offsetParent !== null) {
        // Usar requestAnimationFrame para nÃ£o bloquear a thread de render
        requestAnimationFrame(() => {
            activeInputElement.scrollIntoView({
                behavior: 'auto',
                block: 'center'
            });
        });
    }
}

/**
 * Reseta o rastreamento de input
 */
function clearActiveInput() {
    activeInputElement = null;
    if (inputScrollTimeout) clearTimeout(inputScrollTimeout);
}

// ============================================================================
// PWA - SERVICE WORKER REGISTRATION
// ============================================================================

function initServiceWorker() {
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./service-worker.js').then((registration) => {
            console.log('[App] âœ… Service Worker registrado:', registration.scope);
            
            // Escuta por novas atualizaÃ§Ãµes sendo instaladas
            registration.addEventListener('updatefound', () => {
                const newWorker = registration.installing;
                console.log('[App] ðŸ” updatefound: novo worker detectado');
                
                newWorker.addEventListener('statechange', () => {
                    console.log('[App] Worker state changed:', newWorker.state);
                    
                    // Quando o novo worker termina de instalar e fica 'waiting'
                    if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                        console.log('[App] ðŸ“¢ Novo worker estÃ¡ waiting, mostrando banner');
                        showUpdateBanner(newWorker);
                    }
                });
            });

            // Verificar atualizaÃ§Ãµes a cada 1 minuto
            setInterval(() => {
                console.log('[App] ðŸ”„ Verificando atualizaÃ§Ãµes do Service Worker...');
                registration.update();
            }, 60 * 1000);
        }).catch((error) => {
            console.warn('[App] Erro ao registrar Service Worker:', error);
        });
    }
}

// ============================================================================
// SERVICE WORKER UPDATE - HANDLERS DOS BOTÃ•ES
// ============================================================================
// ============================================================================

// ============================================================================
// SERVICE WORKER UPDATE - HANDLERS DOS BOTÃ•ES
// ============================================================================

/**
 * Handler para botÃ£o "ATUALIZAR AGORA"
 * Executa o skipWaiting e recarrega a pÃ¡gina
 * 
 * ðŸ§  LÃ³gica robusta:
 * - Se registration.waiting existe: enviar SKIP_WAITING
 * - Se nÃ£o existe: o worker jÃ¡ foi promovido, fazer reload simples
 * - Resultado: funciona sempre
 */
async function handleUpdateNow(event) {
    event.preventDefault();
    event.stopPropagation();
    
    console.log('[Update] â±ï¸ handleUpdateNow disparado');
    
    try {
        const registration = await navigator.serviceWorker.getRegistration();
        
        console.log('[Update] Registration:', {
            scope: registration?.scope,
            waiting: registration?.waiting?.state,
            active: registration?.active?.state,
            installing: registration?.installing?.state
        });
        
        if (registration?.waiting) {
            console.log('[Update] âœ… Waiting worker encontrado, enviando SKIP_WAITING');
            
            // Limpar localStorage ANTES de atualizar
            localStorage.removeItem('hasUpdatePending');
            updateNotificationIconState();
            
            // Enviar mensagem ao worker para pular a fase de "waiting"
            registration.waiting.postMessage({ type: 'SKIP_WAITING' });
            
            console.log('[Update] ðŸ‘‚ Aguardando controllerchange...');
            
            // Aguardar o novo controller assumir controle
            let refreshing = false;
            const controllerChangeHandler = () => {
                console.log('[Update] ðŸ”„ controllerchange disparado!');
                if (!refreshing) {
                    console.log('[Update] ðŸ”„ Recarregando pÃ¡gina...');
                    window.location.reload();
                    refreshing = true;
                }
            };
            
            navigator.serviceWorker.addEventListener('controllerchange', controllerChangeHandler);
            
            // Timeout de seguranÃ§a: se o controllerchange nÃ£o disparar em 3s, reload mesmo assim
            setTimeout(() => {
                console.log('[Update] â° Timeout atingido, refreshing:', refreshing);
                if (!refreshing) {
                    console.log('[Update] ðŸ”„ Recarregando pÃ¡gina (timeout)...');
                    window.location.reload();
                    refreshing = true;
                }
                navigator.serviceWorker.removeEventListener('controllerchange', controllerChangeHandler);
            }, 3000);
            
        } else {
            // Caso B: waiting foi promovido para active (browser atualizou sozinho)
            // SoluÃ§Ã£o: reload simples carrega a versÃ£o nova
            console.warn('[Update] âš ï¸ Nenhum waiting encontrado (browser pode ter atualizado)');
            console.log('[Update] ðŸ”„ ForÃ§ando reload para carregar versÃ£o atualizada...');
            
            localStorage.removeItem('hasUpdatePending');
            updateNotificationIconState();
            
            // Reload simples = carrega nova versÃ£o
            window.location.reload();
        }
        
    } catch (error) {
        console.error('[Update] âŒ Erro ao atualizar:', error);
        alert('Erro ao atualizar. Tentando novamente...');
    }
}

/**
 * Handler para botÃ£o "DEPOIS"
 * Salva o estado e fecha o banner
 */
function handleUpdateLater(event) {
    event.preventDefault();
    event.stopPropagation();
    
    localStorage.setItem('hasUpdatePending', 'true');
    
    const banner = document.getElementById('update-banner');
    banner.classList.remove('show');
    
    updateNotificationIconState();
}

// FunÃ§Ã£o para exibir o banner e configurar os botÃµes
function showUpdateBanner(worker) {
    console.log('[Update] ðŸ“¢ Mostrando banner de atualizaÃ§Ã£o');
    
    const banner = document.getElementById('update-banner');
    const btnNow = document.getElementById('btn-update-now');
    const btnLater = document.getElementById('btn-update-later');
    
    if (!banner || !btnNow || !btnLater) {
        console.error('[Update] âŒ Elementos do banner nÃ£o encontrados');
        return;
    }

    // ðŸ”’ Guardar referÃªncia do worker (pode ser perdida depois)
    pendingWorker = worker;

    // ðŸ”„ Remover listeners anteriores
    btnNow.removeEventListener('click', handleUpdateNow);
    btnLater.removeEventListener('click', handleUpdateLater);

    // âœ… Adicionar listeners frescos
    btnNow.addEventListener('click', handleUpdateNow);
    btnLater.addEventListener('click', handleUpdateLater);

    // Mostrar banner
    banner.classList.add('show');
    console.log('[Update] âœ… Banner aberto');
}

// ============================================================================
// SERVICE WORKER - GERENCIAMENTO DE ESTADO DE NOTIFICAÃ‡ÃƒO
// ============================================================================

/**
 * Atualiza o estado visual do Ã­cone de notificaÃ§Ãµes no header
 * Verifica localStorage para saber se hÃ¡ atualizaÃ§Ã£o pendente
 */
function updateNotificationIconState() {
    const notificationBtn = document.getElementById('btn-notifications');
    const hasUpdatePending = localStorage.getItem('hasUpdatePending') === 'true';

    if (hasUpdatePending) {
        notificationBtn.classList.add('unread');
    } else {
        notificationBtn.classList.remove('unread');
    }
}

/**
 * Listener para botÃ£o de notificaÃ§Ãµes
 * Se hÃ¡ atualizaÃ§Ã£o pendente, reabre o banner
 */
function setupNotificationButtonListener() {
    const notificationBtn = document.getElementById('btn-notifications');
    
    notificationBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        
        const hasUpdatePending = localStorage.getItem('hasUpdatePending') === 'true';
        console.log('[Update] ðŸ”” Ãcone clicado, hasUpdatePending:', hasUpdatePending);
        
        if (hasUpdatePending) {
            console.log('[Update] ðŸ“‹ Reabrindo banner de atualizaÃ§Ã£o');
            
            // Reabrir banner
            const banner = document.getElementById('update-banner');
            banner.classList.add('show');
            
            // Registrar listeners novamente
            const btnNow = document.getElementById('btn-update-now');
            const btnLater = document.getElementById('btn-update-later');
            
            console.log('[Update] ðŸ”„ Re-registrando listeners dos botÃµes');
            
            btnNow.removeEventListener('click', handleUpdateNow);
            btnLater.removeEventListener('click', handleUpdateLater);
            
            btnNow.addEventListener('click', handleUpdateNow);
            btnLater.addEventListener('click', handleUpdateLater);
        }
    });
}

// ============================================================================
// PWA - INSTALL PROMPT HANDLER
// ============================================================================

function initPWAInstall() {
    // Capturar o evento beforeinstallprompt
    window.addEventListener('beforeinstallprompt', (event) => {
        console.log('[App] beforeinstallprompt disparado');
        
        // Prevenir o prompt nativo padrÃ£o
        event.preventDefault();
        
        // Guardar o evento para usar depois
        pwaInstallPrompt = event;
        
        // Mostrar o prompt customizado apÃ³s 30 segundos
        pwaInstallTimeout = setTimeout(() => {
            showPWAInstallPrompt();
        }, 60000); // 60 segundos
    });

    // Capturar quando o app for instalado
    window.addEventListener('appinstalled', () => {
        console.log('[App] PWA instalado com sucesso!');
        pwaInstallPrompt = null;
        closePWAInstallPrompt();
    });

    // Configurar botÃµes do modal
    const cancelBtn = document.getElementById('pwaInstallCancelBtn');
    const confirmBtn = document.getElementById('pwaInstallConfirmBtn');
    
    if (cancelBtn) {
        cancelBtn.addEventListener('click', closePWAInstallPrompt);
    }
    
    if (confirmBtn) {
        confirmBtn.addEventListener('click', triggerPWAInstall);
    }

    // ============================================================================
    // MODAIS: ABOUT, AUTHOR, PRIVACY, TERMS
    // ============================================================================

    // Modal Sobre
    const linkSobre = document.getElementById('link-sobre');
    if (linkSobre) {
        linkSobre.addEventListener('click', (e) => {
            e.preventDefault();
            openAboutModal();
        });
    }

    // Modal Sobre - BotÃ£o de fechar no rodapÃ©
    const aboutModalElement = document.getElementById('aboutModal');
    if (aboutModalElement) {
        aboutModalElement.addEventListener('click', (e) => {
            if (e.target === e.currentTarget) {
                closeModalWithAnimation('aboutModal');
            }
        });
    }

    // Links do modal About
    const privacyLink = document.getElementById('privacyLink');
    if (privacyLink) {
        privacyLink.addEventListener('click', (e) => {
            e.preventDefault();
            closeModalWithAnimation('aboutModal');
            setTimeout(() => openPrivacyModal(), 200);
        });
    }

    const termsLink = document.getElementById('termsLink');
    if (termsLink) {
        termsLink.addEventListener('click', (e) => {
            e.preventDefault();
            closeModalWithAnimation('aboutModal');
            setTimeout(() => openTermsModal(), 200);
        });
    }

    const creditsLink = document.getElementById('creditsLink');
    if (creditsLink) {
        creditsLink.addEventListener('click', (e) => {
            e.preventDefault();
            closeModalWithAnimation('aboutModal');
            setTimeout(() => openAuthorModal(), 200);
        });
    }

    // Modal Autor (com navegaÃ§Ã£o de volta para About)
    const closeAuthorModal = document.getElementById('closeAuthorModal');
    if (closeAuthorModal) {
        closeAuthorModal.addEventListener('click', () => {
            goBackToAboutModal('authorModal');
        });
    }

    const authorModalElement = document.getElementById('authorModal');
    if (authorModalElement) {
        authorModalElement.addEventListener('click', (e) => {
            if (e.target === e.currentTarget) {
                goBackToAboutModal('authorModal');
            }
        });
    }

    // Modal PolÃ­tica de Privacidade (com navegaÃ§Ã£o de volta para About)
    const closePrivacyModal = document.getElementById('closePrivacyModal');
    if (closePrivacyModal) {
        closePrivacyModal.addEventListener('click', () => {
            goBackToAboutModal('privacyModal');
        });
    }

    const privacyModalElement = document.getElementById('privacyModal');
    if (privacyModalElement) {
        privacyModalElement.addEventListener('click', (e) => {
            if (e.target === e.currentTarget) {
                goBackToAboutModal('privacyModal');
            }
        });
    }

    // Modal Termos de ServiÃ§os (com navegaÃ§Ã£o de volta para About)
    const closeTermsModal = document.getElementById('closeTermsModal');
    if (closeTermsModal) {
        closeTermsModal.addEventListener('click', () => {
            goBackToAboutModal('termsModal');
        });
    }

    const termsModalElement = document.getElementById('termsModal');
    if (termsModalElement) {
        termsModalElement.addEventListener('click', (e) => {
            if (e.target === e.currentTarget) {
                goBackToAboutModal('termsModal');
            }
        });
    }
}

function openAboutModal() {
    openModal('aboutModal');
}

function openAuthorModal() {
    openModal('authorModal');
}

function openPrivacyModal() {
    openModal('privacyModal');
}

function openTermsModal() {
    openModal('termsModal');
}

// ============================================================================
// NavegaÃ§Ã£o entre Modals do About
// ============================================================================
// Quando o usuÃ¡rio estÃ¡ em Privacy/Terms/Author e clica em Voltar,
// deve voltar para o modal About em vez de fechar tudo
function goBackToAboutModal(currentModalId) {
    // Fechar modal atual com limpeza correta de scrim e listeners
    closeModalWithAnimation(currentModalId, () => {
        // ApÃ³s fechar, reabrir o modal About
        openAboutModal();
    });
}

function showPWAInstallPrompt() {
    if (!pwaInstallPrompt) return;
    
    const modal = document.getElementById('pwaInstallPromptModal');
    if (modal) {
        modal.classList.add('show');
        console.log('[App] Modal de instalaÃ§Ã£o PWA exibido');
    }
}

function closePWAInstallPrompt() {
    const modal = document.getElementById('pwaInstallPromptModal');
    if (modal) {
        modal.classList.remove('show');
    }
    
    // Limpar timer
    if (pwaInstallTimeout) {
        clearTimeout(pwaInstallTimeout);
        pwaInstallTimeout = null;
    }
}

function triggerPWAInstall() {
    if (!pwaInstallPrompt) return;
    
    // Disparar o prompt nativo
    pwaInstallPrompt.prompt();
    
    // Esperar o resultado do usuÃ¡rio
    pwaInstallPrompt.userChoice.then((choiceResult) => {
        if (choiceResult.outcome === 'accepted') {
            console.log('[App] UsuÃ¡rio aceitou a instalaÃ§Ã£o PWA');
        } else {
            console.log('[App] UsuÃ¡rio rejeitou a instalaÃ§Ã£o PWA');
        }
        
        pwaInstallPrompt = null;
        closePWAInstallPrompt();
    });
}

// ============================================================================
// THEME COLOR CONTROL - Android Navbar Excellence
// ============================================================================

function initThemeColor() {
    // Obter a tag meta de theme-color
    metaThemeColor = document.querySelector('meta[name="theme-color"]');
    
    if (!metaThemeColor) {
        console.warn('[App] Meta tag theme-color nÃ£o encontrada');
        return;
    }
    
    // Aplicar tema na inicializaÃ§Ã£o
    setThemeColor(THEME_COLOR);
    
    // Aplicar quando app entra em foco (voltando do background)
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
            // App voltou do background
            setTimeout(() => {
                setThemeColor(THEME_COLOR);
            }, 10);
        }
    });
    
    // ðŸ”„ WEBVIEW RETOMANDO: Detectar quando o DOM foi recriado (WebView return)
    // O evento 'pageshow' dispara quando a pÃ¡gina retorna de suspensÃ£o (bfcache ou WebView resume)
    window.addEventListener('pageshow', (event) => {
        if (event.persisted) {
            // evento.persisted = true significa que voltou de bfcache/suspensÃ£o
            console.log('[pageshow] ðŸ”„ PÃ¡gina retomada do bfcache/suspensÃ£o (WebView Android)');
            
            // âš ï¸ CRÃTICO: Se o ytPlayer estÃ¡ Ã³rfÃ£o (DOM foi recriado)
            // Resetar para permitir recriaÃ§Ã£o
            if (ytPlayer && !getYouTubePlayerIframe()) {
                console.log('[pageshow] ðŸ”§ Detectado iframe ausente - resetando ytPlayer');
                ytPlayerInitialized = false;
                ytPlayer = null;
            }
        }
    });
    
    // Verificar se estÃ¡ em modo standalone (PWA instalado)
    if (window.matchMedia('(display-mode: standalone)').matches) {
        console.log('[App] Executando em modo PWA standalone');
        setThemeColor(THEME_COLOR);
    }
    
    // Listener para mudanÃ§as de display mode (em caso de instalaÃ§Ã£o/desinstalaÃ§Ã£o)
    window.matchMedia('(display-mode: standalone)').addListener((e) => {
        if (e.matches) {
            console.log('[App] PWA agora em modo standalone');
            setThemeColor(THEME_COLOR);
        }
    });
    
    console.log('[App] Theme color initialized:', THEME_COLOR);
}

function setThemeColor(color) {
    if (!metaThemeColor) return;
    
    const currentColor = metaThemeColor.getAttribute('content');
    
    // SÃ³ atualizar se diferente (evita reflow desnecessÃ¡rio)
    if (currentColor !== color) {
        metaThemeColor.setAttribute('content', color);
        console.log('[App] Theme color atualizada para:', color);
    }
}

// ============================================================================
// UI Template Initialization
// ============================================================================

// Criar UI template uma Ãºnica vez
function initPlayerUI() {
    const blockInfo = document.querySelector('.block-info');
    
    // Limpar apenas se necessÃ¡rio (primeira vez)
    blockInfo.innerHTML = '';
    
    const img = document.createElement('img');
    img.className = 'current-thumb';
    img.src = 'covers/artists/default.jpg';
    img.addEventListener('error', () => { img.src = '/covers/artists/default.jpg'; });
    
    const currentDetails = document.createElement('div');
    currentDetails.className = 'current-details';
    
    const titleEl = document.createElement('span');
    titleEl.className = 'c-title';
    titleEl.textContent = '';
    
    const artistEl = document.createElement('span');
    artistEl.className = 'c-artist';
    artistEl.textContent = '';
    
    // ðŸŽ¯ CLICÃVEL: Tornar nome do artista navegÃ¡vel
    // quando clica no artista, abre a view do artista
    artistEl.style.cursor = 'pointer';
    artistEl.addEventListener('click', (e) => {
        const artistName = e.target.textContent?.trim();
        if (artistName) {
            selectArtist(artistName);
        }
    });
    
    currentDetails.appendChild(titleEl);
    currentDetails.appendChild(artistEl);
    
    const currentActions = document.createElement('div');
    currentActions.className = 'current-actions';
    
    const favButton = document.createElement('button');
    favButton.id = 'favButton';
    favButton.className = 'favorite-btn';
    favButton.setAttribute('aria-label', 'Adicionar aos favoritos');
    favButton.setAttribute('aria-pressed', 'false');
    favButton.type = 'button';
    favButton.appendChild(createSvgIcon('favorite-outlined-case'));
    const favIcon = favButton.querySelector('svg use');
    
    const shareButton = document.createElement('button');
    shareButton.id = 'shareButton';
    shareButton.className = 'share-btn';
    shareButton.setAttribute('aria-label', 'Compartilhar');
    shareButton.appendChild(createSvgIcon('share-case'));
    
    currentActions.appendChild(favButton);
    currentActions.appendChild(shareButton);
    
    blockInfo.appendChild(img);
    blockInfo.appendChild(currentDetails);
    blockInfo.appendChild(currentActions);
    
    document.getElementById('favButton').addEventListener('click', toggleFavorite);
    document.getElementById('shareButton').addEventListener('click', () => {
        const video = getCurrentPlayingVideo();
        shareMusic(video);
    });
}

// ðŸ” Extrai parÃ¢metros de rota de AMBOS query string e hash
// Suporta:  ?param=value e #param=value
function getRoutingParams() {
    // Tenta query string primeiro (?modal=playlists) - mais confiÃ¡vel em PWA
    let params = new URLSearchParams(window.location.search);
    if (params.has('modal') || params.has('videoId') || params.has('playlistId') || params.has('artistId')) {
        return params;
    }
    
    // Fallback para hash (#modal=playlists) - retrocompatibilidade
    params = new URLSearchParams(window.location.hash.replace('#', ''));
    return params;
}

/**
 * ðŸ”’ CONGELADO: Roteamento de NavegaÃ§Ã£o - PAIRING CRÃTICO COM resolveInitialTrack()
 * 
 * âš ï¸ ATENÃ‡ÃƒO DESENVOLVEDORES: Esta funÃ§Ã£o Ã© a SEGUNDA METADE de um sistema de duas partes.
 * 
 * RELAÃ‡ÃƒO OBRIGATÃ“RIA COM resolveInitialTrack():
 * 
 * resolveInitialTrack() DECIDE o que fazer:
 * â”œâ”€ skipTrackPlayback=true â†’ "NÃƒO toque nada, deixe handleHashNavigation() fazer tudo"
 * â”œâ”€ trackId=videoId â†’ "Toque este vÃ­deo direto"
 * â””â”€ trackId=null (normal) â†’ "Carregue localStorage/fallback, depois handleHashNavigation() processa modais"
 * 
 * handleHashNavigation() EXECUTA a decisÃ£o:
 * â”œâ”€ ?videoId=xyz â†’ busca e toca o vÃ­deo
 * â”œâ”€ ?playlistId=brega â†’ carrega e toca a playlist
 * â”œâ”€ ?artistId=paulo â†’ carrega e toca o artista
 * â””â”€ ?modal=playlists â†’ abre modal POR CIMA da musica jÃ¡ carregada
 * 
 * PAIRING CRÃTICO - O QUE NÃƒO QUEBRAR:
 * 
 * 1ï¸âƒ£ ORDEM DE EXECUÃ‡ÃƒO OBRIGATÃ“RIA:
 *    1. resolveInitialTrack() â†’ decide o que fazer
 *    2. initializePlayerWithResilience() â†’ carrega musik ou pula
 *    3. handleHashNavigation() â†’ processa rutas e abre modais
 *    
 *    Se trocar a ordem â†’ Modais abrem antes do player estar pronto, player fica vazio, etc.
 * 
 * 2ï¸âƒ£ BUTTON LISTENERS DEVEM EXISTIR:
 *    Quando handleHashNavigation() chama btn.click(), os event listeners
 *    devem JÃ estar registrados via setupEventListeners()
 *    
 *    Se removerem setupEventListeners() ANTES de handleHashNavigation()
 *    â†’ btn.click() nÃ£o dispara nada, modal fica fechado
 * 
 * 3ï¸âƒ£ MODAIS DEVEM ESTAR NO DOM:
 *    document.getElementById('link-playlists')
 *    document.getElementById('link-artistas')
 *    document.getElementById('link-favoritos')
 *    
 *    Se mudarem os IDs:
 *    â†’ getElementById retorna null
 *    â†’ btn.click() nÃ£o funciona
 *    â†’ Modais nÃ£o abrem
 * 
 * 4ï¸âƒ£ FLUXO CORRETO ESPERADO:
 *    
 *    CenÃ¡rio A - Shortcut PWA (?modal=playlists):
 *    â”œâ”€ resolveInitialTrack() â†’ trackId=null, continue normal
 *    â”œâ”€ playTrackById(fallback) â†’ carrega mÃºsica padrÃ£o
 *    â”œâ”€ handleHashNavigation() â†’ deteccta modal=playlists
 *    â”œâ”€ btn.click() â†’ abre modal SOBRE a mÃºsica
 *    â””â”€ Resultado: âœ… MÃºsica toca + Modal aberto
 *    
 *    CenÃ¡rio B - Link compartilhado (?videoId=xyz123):
 *    â”œâ”€ resolveInitialTrack() â†’ trackId=xyz123
 *    â”œâ”€ playTrackById(xyz123) â†’ carrega vÃ­deo compartilhado
 *    â”œâ”€ handleHashNavigation() â†’ deteccta videoId, busca e toca
 *    â””â”€ Resultado: âœ… VÃ­deo compartilhado toca imediatamente
 * 
 * â›” REGRA DE OURO:
 *    NUNCA separar esta funÃ§Ã£o de resolveInitialTrack()
 *    Se alguÃ©m disser "vou remover handleHashNavigation()",
 *    os shortcuts PWA quebram IMEDIATAMENTE
 * 
 * âœ… VocÃª pode:
 *    âœ… Adicionar novo tipo de modal (?modal=novo)
 *    âœ… Adicionar mais validaÃ§Ãµes
 *    âœ… Melhorar o logging
 * 
 * âŒ VocÃª NÃƒO PODE:
 *    âŒ Mudar IDs dos botÃµes sem atualizar aqui
 *    âŒ Remover a chamada a setupEventListeners() ANTES desta funÃ§Ã£o
 *    âŒ Trocar a ordem de execuÃ§Ã£o em initApp()
 *    âŒ Remover a verificaÃ§Ã£o de params.has('modal')
 */
async function handleHashNavigation() {
    const params = getRoutingParams();
    const hash = window.location.hash;
    
    const videoId = params.get('videoId');
    const playlistId = params.get('playlistId');
    const artistId = params.get('artistId');
    const modal = params.get('modal');
    
    // âœ¨ Suporte a atalhos de modais (PWA shortcuts) - via query string OU hash
    if (modal === 'playlists') {
        const btn = document.getElementById('link-playlists');
        if (btn) btn.click();
        return;
    } else if (modal === 'artists') {
        const btn = document.getElementById('link-artistas');
        if (btn) btn.click();
        return;
    } else if (modal === 'favorites') {
        const btn = document.getElementById('link-favoritos');
        if (btn) btn.click();
        return;
    }
    
    // Roteamento de conteÃºdo (mÃºsica, playlist, artista) - suporta ambos formatos
    // (Nota: videoId, playlistId, artistId jÃ¡ foram extraÃ­dos acima)
    
    if (videoId) {
        
        try {
            // Buscar vÃ­deo em cache e playlists
            const result = await findVideoById(videoId);
            if (result) {
                player.currentPlaylist = result.playlist;
                player.currentPlaylistIndex = result.playlistIndex;
                player.currentVideoIndex = result.videoIndex;
                player.viewingFavorites = false;
                
                loadPlaylistVideos();
                loadVideo(result.video);
                player.shouldPlayOnReady = true;
                refreshPlayerUI();
            }
        } catch (error) {
            console.error('Erro ao navegar para vÃ­deo:', error);
        }
    } else if (playlistId) {
        
        try {
            // Encontrar Ã­ndice da playlist com matching robusto (case-insensitive)
            const index = player.playlistsIndex.findIndex(p => {
                const pName = (p.name || '').trim();
                const pTitle = (p.title || '').trim();
                return pName.toLowerCase() === playlistId.toLowerCase() || 
                       pTitle.toLowerCase() === playlistId.toLowerCase();
            });
            
            if (index !== -1) {
                await selectPlaylistByIndex(index);
            } else {
                console.warn(`Playlist nÃ£o encontrada: "${playlistId}". DisponÃ­veis:`, 
                    player.playlistsIndex.map(p => p.name || p.title));
                // Feedback ao usuÃ¡rio e fallback para home com limpeza de URL
                showToast(`Playlist "${playlistId}" nÃ£o encontrada`);
                await loadHome();
                // Limpar URL invÃ¡lida (remove tanto ? quanto #)
                window.location.replace(window.location.pathname);
            }
        } catch (error) {
            console.error('Erro ao navegar para playlist:', error);
            showToast('Erro ao carregar playlist');
            await loadHome();
            window.location.replace(window.location.pathname);
        }
    } else if (artistId) {
        
        try {
            // ðŸ”’ GUARDRAIL: artistId jÃ¡ estÃ¡ DECODIFICADO
            // âŒ NUNCA faÃ§a: selectArtist(decodeURIComponent(artistId))
            // âœ… SEMPRE: selectArtist(artistId) direto
            console.log('[handleHashNavigation] ðŸ‘¤ Carregando artista:', {
                artistId: artistId,
                length: artistId.length,
                hasPoints: artistId.includes('.')
            });
            
            await selectArtist(artistId);
        } catch (error) {
            console.error('Erro ao navegar para artista:', error);
        }
    }
}

// Listeners para alteraÃ§Ãµes de rota
// âœ¨ Hashchange: quando usuÃ¡rio muda #hash manualmente
window.addEventListener('hashchange', async () => {
    // ðŸ”’ GUARDRAIL: NÃ£o processar roteamento durante inicializaÃ§Ã£o
    if (!appInitComplete) {
        console.log('[hashchange] ðŸ”„ Ignorando - app ainda estÃ¡ inicializando');
        return;
    }
    
    // Garantir que playlistsIndex estÃ¡ disponÃ­vel antes de navegar
    if (player.playlistsIndex.length === 0) {
        await loadPlaylistsIndex();
    }
    
    // ðŸ’¾ CRÃTICO: Se vai processar artistId, carregar TODAS as playlists
    const params = getRoutingParams();
    if (params.has('artistId') && playlistCache.size === 0) {
        console.log('[hashchange] ðŸ“¦ PrÃ©-carregando playlists antes de selectArtist()...');
        await loadAllPlaylists();
    }
    
    await handleHashNavigation();
});

// ðŸ”¥ Load: fallback robusto para acesso direto via URL (?modal=playlists)
// Alguns cenÃ¡rios de PWA/shortcuts nÃ£o disparam hashchange no init
// 
// âš ï¸ CRÃTICO WEBVIEW: Flag para evitar execuÃ§Ã£o dupla do load event
// Em WebView Android, o evento 'load' dispara novamente ao retomar do background
// Esta flag garante que a navegaÃ§Ã£o sÃ³ executa UMA VEZ
let loadEventProcessed = false;

window.addEventListener('load', async () => {
    // ðŸ”’ GUARDRAIL: WebView Android - Pular se load jÃ¡ foi processado
    // (WebView dispara load event novamente ao retomar do background)
    if (loadEventProcessed) {
        console.log('[load] â„¹ï¸ Load event jÃ¡ foi processado (WebView Android retomando do background) - pulando');
        return;
    }
    
    // ðŸ”’ GUARDRAIL: NÃ£o processar roteamento durante inicializaÃ§Ã£o
    if (!appInitComplete) {
        console.log('[load] ðŸ”„ Ignorando - app ainda estÃ¡ inicializando (appInitComplete=false)');
        return;
    }
    
    const params = getRoutingParams();
    // Se houver parÃ¢metros de rota, garantir que foram processados
    if (params.has('modal') || params.has('videoId') || params.has('playlistId') || params.has('artistId')) {
        console.log('[load] ðŸ” ParÃ¢metros de rota detectados:', {
            modal: params.get('modal'),
            videoId: params.get('videoId'),
            playlistId: params.get('playlistId'),
            artistId: params.get('artistId')
        });
        
        if (player.playlistsIndex.length === 0) {
            await loadPlaylistsIndex();
        }
        
        // ðŸ’¾ CRÃTICO: Se vai processar artistId, carregar TODAS as playlists
        if (params.has('artistId') && playlistCache.size === 0) {
            console.log('[load] ðŸ“¦ PrÃ©-carregando playlists antes de selectArtist()...');
            await loadAllPlaylists();
        }
        
        // handleHashNavigation() jÃ¡ foi chamada em initApp(), mas chamar novamente garante
        // que PWA shortcuts diretos funcionam mesmo em casos edge
        await handleHashNavigation();
    }
    
    // âœ… Marcar como processado (impede re-execuÃ§Ã£o ao retomar do background)
    loadEventProcessed = true;
    console.log('[load] âœ… Load event processado - flag marcada (bloquearÃ¡ re-execuÃ§Ã£o)');
});

// Garantir refresh ao focar na janela (reentrar no player)
window.addEventListener('focus', () => {
    if (player.currentPlaylist && player.ytReady) {
        updateProgressBar();
    }
});

// Atualiza UI completa de player sem fazer novo fetch pesado
function refreshPlayerUI() {
    updateCurrentVideoDisplay();
    updatePlayPauseButton();
    updateProgressBar();
    updateFavoriteButton();
    updateActivePlaylistItem();
    updateShuffleButton();
    updateRepeatButton();
    if (ytPlayer && player.ytReady &&
        typeof ytPlayer.getCurrentTime === 'function' &&
        typeof ytPlayer.getDuration === 'function') {
        player.currentTime = ytPlayer.getCurrentTime();
        player.currentDuration = ytPlayer.getDuration();
    }
}

// ============================================================================
// CARREGAR DADOS (LAZY LOADING)
// ============================================================================

async function loadPlaylists() {
    try {
        // 1. Carregar Ã­ndice de playlists (MANDATORY)
        await loadPlaylistsIndex();

        if (player.playlistsIndex.length === 0) {
            console.warn('Nenhuma playlist encontrada no Ã­ndice');
            return;
        }

        // Sincronizar estado favorito atual
        // Deixar `initializePlayerWithResilience()` fazer o trabalho
        if (USE_NEW_INIT_LOGIC) {
            console.log('[Init] â„¹ï¸ loadPlaylists: Pulando seleÃ§Ã£o (USE_NEW_INIT_LOGIC=true), deixar para initializePlayerWithResilience()');
            return;
        }

        // 2. Verificar tipo de navegaÃ§Ã£o (query params OU hash para retrocompatibilidade)
        const params = getRoutingParams();
        if (params.has('videoId') || params.has('playlistId') || params.has('artistId') || params.has('modal')) {
            // Router suporta todos os 4 tipos
            await handleHashNavigation();
        } else {
            // 3. Sem parÃ¢metros de rota: carregar primeira playlist como padrÃ£o
            await selectPlaylistByIndex(0);
        }

        refreshPlayerUI();
    } catch (error) {
        console.error('Erro ao carregar playlists:', error);
    }
}

/**
 * Carrega o estado "home" padrÃ£o (primeira playlist)
 * Garante sempre um estado visual vÃ¡lido
 */
async function loadHome() {
    // Iniciar transiÃ§Ã£o visual
    document.body.classList.add('is-routing');
    
    try {
        await selectPlaylistForVisualization(0, false);
        refreshPlayerUI();
    } catch (error) {
        console.error('Erro ao carregar home:', error);
    } finally {
        // Completar transiÃ§Ã£o no prÃ³ximo frame
        requestAnimationFrame(() => {
            document.body.classList.remove('is-routing');
        });
    }
}

/**
 * ðŸ”’ FUNÃ‡ÃƒO CRÃTICA: Seleciona playlist apenas para VISUALIZAÃ‡ÃƒO na sidebar
 * 
 * âš ï¸ IMPORTANTE: NÃƒO afeta player.currentPlaylist (o que estÃ¡ tocando)
 * 
 * Fluxo:
 * 1. UsuÃ¡rio estÃ¡ ouvindo mÃºsica da Playlist A
 * 2. Clica em Playlist B
 * 3. Esta funÃ§Ã£o carrega Playlist B e mostra na sidebar
 * 4. âœ… MÃºsica de A CONTINUA tocando (player.currentPlaylist nÃ£o muda)
 * 
 * @param {Number} index - Ã­ndice no playlistsIndex
 * @param {Boolean} startPlaying - se true, inicia reproduÃ§Ã£o ao clicar (APENAS se nada tocando)
 */
async function selectPlaylistForVisualization(index, startPlaying = false) {
    console.log('[SelectPlaylist] INICIADO - index:', index, 'startPlaying:', startPlaying);
    console.log('[SelectPlaylist] playlistsIndex.length:', player.playlistsIndex.length);
    console.log('[SelectPlaylist] isLoadingPlaylist:', player.isLoadingPlaylist);
    
    // âš ï¸ CRÃTICO: ValidaÃ§Ã£o de Ã­ndice
    if (index < 0 || index >= player.playlistsIndex.length) {
        console.error('[SelectPlaylist] âŒ RETORNOU CEDO: Ãndice invÃ¡lido', {
            index,
            length: player.playlistsIndex.length,
            validRange: `0-${player.playlistsIndex.length - 1}`
        });
        return;
    }

    const playlistMeta = player.playlistsIndex[index];
    console.log('[SelectPlaylist] Playlist metadata:', { index, nome: playlistMeta.name, url: playlistMeta.url });
    
    if (!playlistMeta.url) {
        console.error('[SelectPlaylist] âŒ RETORNOU CEDO: URL nÃ£o encontrada');
        return;
    }

    console.log('[SelectPlaylist] Carregando playlist apenas para visualizaÃ§Ã£o');

    // âš ï¸ CRÃTICO: Impedir carregamento simultÃ¢neo
    if (player.isLoadingPlaylist) {
        console.warn('[SelectPlaylist] âš ï¸ CARREGAMENTO JÃ EM PROGRESSO - ignorando');
        return;
    }

    player.isLoadingPlaylist = true;
    try {
        console.log('[SelectPlaylist] Chamando loadPlaylistByUrl...');
        const playlist = await loadPlaylistByUrl(playlistMeta.url);
        
        if (!playlist) {
            console.error('[SelectPlaylist] âŒ loadPlaylistByUrl retornou null/undefined');
            return;
        }
        
        console.log('[SelectPlaylist] Playlist carregada com sucesso:', { 
            videos: playlist.videos?.length,
            name: playlist.name 
        });
        
        // ðŸ”’ CRITICAMENTE IMPORTANTE: 
        // Se estÃ¡ tocando algo, NÃƒO mudamos player.currentPlaylist
        // Se nÃ£o estÃ¡ tocando, podemos mudar para reproduzir
        
        const estaTocanduAlgo = player.isPlaying || (player.shouldPlayOnReady && player.currentPlaylist);
        console.log('[SelectPlaylist] Estado de reproduÃ§Ã£o:', {
            isPlaying: player.isPlaying,
            shouldPlayOnReady: player.shouldPlayOnReady,
            temPlaylistAtual: !!player.currentPlaylist,
            estaTocanduAlgo
        });
        
        if (!estaTocanduAlgo) {
            // Nada tocando â†’ OK mudar contexto de reproduÃ§Ã£o
            console.log('[SelectPlaylist] Nada tocando - pode mudar contexto de reproduÃ§Ã£o');
            player.currentPlaylist = playlist;
            player.currentPlaylistIndex = index;
            player.currentVideoIndex = 0;
            player.playOrder = [...Array(playlist.videos.length).keys()];
            player.originalOrder = [...player.playOrder];
            
            if (startPlaying) {
                player.shouldPlayOnReady = true;
            }
        } else {
            // Algo tocando â†’ NUNCA muda player.currentPlaylist
            console.log('[SelectPlaylist] âœ… MÃºsica tocando - player.currentPlaylist PRESERVADO');
        }
        
        player.viewingFavorites = false;
        player.currentFavoriteId = undefined;

        // Guardar novo contexto original
        console.log('[SelectPlaylist] Setando view para esta playlist...');
        // ðŸ§­ Centralizar mudanÃ§a de sidebar com setView() para registrar automaticamente no histÃ³rico
        setView({
            type: 'playlist',
            data: playlist
        });
        
        console.log('[SelectPlaylist] View atualizada e histÃ³rico registrado automaticamente');

        // âš ï¸ REMOVIDO: updatePlaylistCardsInModal() Ã© chamado AUTOMATICAMENTE por preloadPlaylistsInBackground()
        // NÃ£o precisa chamar aqui tambÃ©m - evita race conditions
        
        // Fechar modal ANTES de atualizar sidebar
        console.log('[SelectPlaylist] Fechando modal...');
        closePlaylistsModal();
        openLandscapeTrackPanel();
        
        // Se era primeira vez (no init), carregar primeiro vÃ­deo
        if (!player.ytReady) {
            console.log('[SelectPlaylist] YouTube ainda nÃ£o estÃ¡ pronto, carregando primeiro vÃ­deo...');
            loadFirstVideo();
        }
        
        // Salvar estado
        console.log('[SelectPlaylist] Salvando estado...');
        saveCurrentState();
        
        console.log('[SelectPlaylist] âœ… COMPLETO - VisualizaÃ§Ã£o atualizada (mÃºsica continua tocando se estava)');
    } catch (error) {
        console.error('[SelectPlaylist] âŒ ERRO CRÃTICO:', error, {
            message: error.message,
            stack: error.stack
        });
    } finally {
        player.isLoadingPlaylist = false;
        console.log('[SelectPlaylist] Flag isLoadingPlaylist resetada para false');
    }
}

/**
 * ðŸ”’ ORIGINAL: Seleciona playlist PARA INICIALIZAÃ‡ÃƒO
 * 
 * NUNCA usar em resposta a clique do usuÃ¡rio em playlist!
 * Use apenas em selectPlaylistForVisualization() ou em inicializaÃ§Ã£o do app
 * 
 * @param {Number} index - Ã­ndice no playlistsIndex
 */
async function selectPlaylistByIndex(index) {
    if (index < 0 || index >= player.playlistsIndex.length) return;

    const playlistMeta = player.playlistsIndex[index];
    if (!playlistMeta.url) return;

    player.isLoadingPlaylist = true;
    try {
        const playlist = await loadPlaylistByUrl(playlistMeta.url);
        if (playlist) {
            player.currentPlaylist = playlist;
            player.currentPlaylistIndex = index;
            player.currentVideoIndex = 0;
            player.playOrder = [...Array(playlist.videos.length).keys()];
            player.originalOrder = [...player.playOrder];
            player.shouldPlayOnReady = true;
            player.viewingFavorites = false;
            
            // Sincronizar estado favorito atual
            // Caso contrÃ¡rio, syncFavoriteState() usa ID antigo e botÃ£o fica com estado errado
            player.currentFavoriteId = undefined;

            console.log('[SelectPlaylistByIndex] Setando view para esta playlist...');
            // ðŸ§­ Centralizar mudanÃ§a de sidebar com setView() para registrar automaticamente no histÃ³rico
            setView({
                type: 'playlist',
                data: playlist
            });
            
            console.log('[SelectPlaylistByIndex] View atualizada e histÃ³rico registrado automaticamente');

            // ðŸ”„ Atualizar os cards do modal com o novo dado cacheado
            updatePlaylistCardsInModal();
            
            closePlaylistsModal();
            sidebarHistory.updateButtons();
            
            loadFirstVideo();
            
            // Persist current state
            saveCurrentState();
        }
    } catch (error) {
        console.error('Erro ao selecionar playlist:', error);
    } finally {
        player.isLoadingPlaylist = false;
    }
}

// ============================================================================
// ðŸ§­ NAVEGAÃ‡ÃƒO - SISTEMA DE CONTEXTO
// ============================================================================

/**
 * ðŸ”’ CONGELADO: Atualizar visibilidade do botÃ£o "Voltar"
 * 
 * âš ï¸ DEPRECATED: Este botÃ£o foi substituÃ­do pelo novo sistema de navegaÃ§Ã£o sidebar
 * (sidebarHistory.goBack/goForward)
 * 
 * Mantido para compatibilidade com navigationContext, mas sem efeito visual
 */
function updateBackButtonVisibility() {
    // âœ… Sistema novo: sidebarHistory.updateButtons() jÃ¡ cuida da visibilidade
    // Esta funÃ§Ã£o agora Ã© apenas um placeholder para compatibilidade
    // Se houver elemento #backButton, atualizar; se nÃ£o, apenas retornar silenciosamente
    
    const backButton = document.getElementById('backButton');
    if (!backButton) {
        // Normal - elemento nÃ£o existe mais, usar novo sistema
        return;
    }
    
    // Se chegou aqui, elemento legado existe - manter funcionando
    if (navigationContext.canGoBack) {
        backButton.classList.remove('hidden');
    } else {
        backButton.classList.add('hidden');
    }
}

/**
 * ðŸŽ¯ Restaurar contexto original (FUNÃ‡ÃƒO CRÃTICA)
 * 
 * FLUXO:
 * 1. Restaurar navigationContext para originalSource
 * 2. Re-renderizar sidebar com dados originais
 * 3. NUNCA afetar o player (isPlaying, currentTrack, tempo, etc)
 * 4. BotÃ£o voltar desaparece automaticamente
 * 
 * EXEMPLOS DE USO:
 * - UsuÃ¡rio abriu "Favoritos" â†’ clica voltar â†’ volta Ã  playlist original
 * - UsuÃ¡rio abriu "Artista X" â†’ clica voltar â†’ volta Ã  playlist original
 * 
 * âš ï¸ INVARIANTES (CRÃTICO):
 * âŒ NÃƒO resetar player.currentVideoIndex
 * âŒ NÃƒO parar a mÃºsica em execuÃ§Ã£o
 * âŒ NÃƒO resetar favorites ou playOrder
 * âœ… SIM: Restaurar sidebar Ã  visualizaÃ§Ã£o original
 * âœ… SIM: Sincronizar indicador de "agora tocando" com nova lista
 */
function restoreViewContext() {
    console.log('[Navigation] restoreViewContext() CHAMADO');
    
    if (!navigationContext.originalSource) {
        console.warn('[Navigation] Nenhum contexto original para restaurar', navigationContext);
        return;
    }
    
    console.log('[Navigation] Contexto original existente:', navigationContext.originalSource);
    
    // Restaurar navegaÃ§Ã£o (volta ao original)
    navigationContext.restoreOriginal();
    
    // ðŸ”’ IMPORTANTE: NÃƒO mudamos player.currentPlaylist
    // Se algo estÃ¡ tocando, continue tocando da origem
    // Apenas atualizamos a VISUALIZAÃ‡ÃƒO (sidebar)
    
    // Se a mÃºsica que estÃ¡ tocando Ã© da playlist original, tudo OK
    // Se Ã© de outro contexto, ela continua tocando mas mostramos a playlist original
    
    const { type, data } = navigationContext.originalSource;
    
    if (type === 'playlist' && data) {
        // APENAS mostrar a playlist original na sidebar
        console.log('[Navigation] Restaurando visualizaÃ§Ã£o da playlist:', data.name);
        
        // NÃƒO mudar player.currentPlaylist - deixar tocar
        // Apenas atualizar sidebar para mostrar a playlist original
        
        // Mostrar a playlist na sidebar (sem afetar reproduÃ§Ã£o)
        player.viewingFavorites = false;
        loadPlaylistVideos();
        
        // Sincronizar indicador de "agora tocando" 
        updatePlayingNowIndicator();
        
        console.log('[Navigation] âœ… VisualizaÃ§Ã£o restaurada - mÃºsica continua tocando');
    } else if (type === 'artist' && data) {
        // Voltar de artista para... playlist original? NÃ£o, volta para o artista
        // Mas isso raramente acontece, deixar assim por simplicidade
        console.log('[Navigation] Voltando de artista (edge case)');
        
        player.viewingFavorites = false;
        loadPlaylistVideos();
        updatePlayingNowIndicator();
    }
    
    // Guardar estado
    saveCurrentState();
}

// ============================================================================
// UTILITÃRIOS
// ============================================================================

function getArtistCoverUrl(artistName) {
    // Preserva & e hÃ­fens para compatibilidade com arquivos jÃ¡ existentes
    const normalized = artistName.toLowerCase().trim().replace(/\s+/g, '-');
    return `/covers/artists/${normalized}.jpg`;
}

// ============================================================================
// MODAL DE PLAYLISTS
// ============================================================================

// ============================================================================
// MODAL DE PLAYLISTS
// ============================================================================

function openPlaylistsModal() {
    const modal = document.getElementById('playlistModal');
    const container = document.getElementById('playlistCardsContainer');
    
    console.log('[openPlaylistsModal] Abrindo modal de playlists');
    
    // ðŸ”„ Mostrar skeletons enquanto carrega (6 cards)
    const skeletonFragment = document.createDocumentFragment();
    for (let i = 0; i < 6; i++) {
        skeletonFragment.appendChild(createCardSkeleton());
    }
    container.innerHTML = '';
    container.appendChild(skeletonFragment);
    // Usar openModal() para gerenciar scrim automaticamente
    openModal('playlistModal');
    
    // ðŸ”’ Marcar que o modal foi aberto nesta chamada
    modal.dataset.openTime = Date.now();
    
    // Agora carregar dados reais em background
    setTimeout(() => {
        // âš ï¸ CRÃTICO: Verificar se o modal ainda estÃ¡ visÃ­vel
        // Se foi fechado/reaberto, NÃƒO processar este setTimeout
        if (!modal.classList.contains('show')) {
            console.log('[openPlaylistsModal] Modal foi fechado antes do setTimeout executar');
            return;
        }
        
        const fragment = document.createDocumentFragment();
        
        console.log('[openPlaylistsModal] Criando cards para', player.playlistsIndex.length, 'playlists');
        
        player.playlistsIndex.forEach((playlistMeta, index) => {
            // Tentar obter count do cache, se disponÃ­vel
            let videoCount = '';
            if (playlistCache.has(playlistMeta.url)) {
                const playlist = playlistCache.get(playlistMeta.url);
                videoCount = `${playlist.videos?.length || 0} mÃºsicas`;
            } else {
                videoCount = 'Carregando...';
            }

            const card = renderCard({
                src: `covers/playlists/${playlistMeta.cover}`,
                title: playlistMeta.title || playlistMeta.name,
                subtitle: videoCount
            }, {
                type: 'playlist',
                shareData: playlistMeta
            });
            
            // ðŸ”’ NOVO: Usar closure para capturar o Ã­ndice correto
            card.addEventListener('click', () => {
                console.log('[Card Click] Playlist clicado - index:', index, 'nome:', playlistMeta.name);
                selectPlaylistForVisualization(index, true);
            });
            
            fragment.appendChild(card);
        });
        
        // âš ï¸ CRÃTICO: Verificar NOVAMENTE antes de atualizar DOM
        if (!modal.classList.contains('show')) {
            console.log('[openPlaylistsModal] Modal foi fechado durante criaÃ§Ã£o de cards');
            return;
        }
        
        container.innerHTML = '';
        container.appendChild(fragment);
        
        console.log('[openPlaylistsModal] Cards criados e renderizados com sucesso');
        
        // ðŸ”„ PrÃ©-carregar playlists em background para atualizar contagens
        preloadPlaylistsInBackground();
    }, 50);
}

/**
 * PrÃ©-carrega playlists nÃ£o-cacheadas em background
 * Isso permite que os cards sejam atualizados conforme as playlists sÃ£o carregadas
 */
function preloadPlaylistsInBackground() {
    console.log('[preloadPlaylistsInBackground] Iniciando prÃ©-carregamento de playlists');
    
    const modal = document.getElementById('playlistModal');
    const openTimeSnapshot = modal.dataset.openTime; // Capturar timestamp AGORA
    
    // NÃ£o bloqueia a execuÃ§Ã£o principal
    let countToLoad = 0;
    player.playlistsIndex.forEach((playlistMeta) => {
        // Se jÃ¡ estÃ¡ em cache, pular
        if (playlistCache.has(playlistMeta.url)) {
            console.log('[preloadPlaylistsInBackground] Pulando', playlistMeta.name, '(jÃ¡ em cache)');
            return;
        }
        
        countToLoad++;
        console.log('[preloadPlaylistsInBackground] Carregando', playlistMeta.name, '(' + playlistMeta.url + ')');
        
        // Carregar em background (nÃ£o awaitar aqui)
        loadPlaylistByUrl(playlistMeta.url).then(() => {
            // âš ï¸ CRÃTICO: Verificar se modal foi fechado/reaberto enquanto carregÃ¡vamos
            if (modal.dataset.openTime !== openTimeSnapshot) {
                console.log('[preloadPlaylistsInBackground] âš ï¸ Modal foi fechado/reaberto - ignorando atualizaÃ§Ã£o');
                return;
            }
            
            // ApÃ³s carregar, atualizar os cards do modal
            console.log('[preloadPlaylistsInBackground] âœ… Playlist carregada:', playlistMeta.name, '- Atualizando cards');
            updatePlaylistCardsInModal();
        }).catch((error) => {
            console.warn('[preloadPlaylistsInBackground] âŒ Erro ao prÃ©-carregar playlist (' + playlistMeta.url + '):', error);
        });
    });
    
    console.log('[preloadPlaylistsInBackground] Total de playlists para carregar:', countToLoad);
}

/**
 * Atualiza os cards de playlists no modal com dados cacheados
 * Chamado apÃ³s carregar uma nova playlist para refletir o novo dados
 */
function updatePlaylistCardsInModal() {
    const modal = document.getElementById('playlistModal');
    
    // Se o modal nÃ£o estÃ¡ visÃ­vel, nÃ£o precisa atualizar
    if (!modal.classList.contains('show')) {
        console.log('[updatePlaylistCardsInModal] Modal nÃ£o estÃ¡ visÃ­vel - ignorando');
        return;
    }
    
    console.log('[updatePlaylistCardsInModal] Atualizando cards com contagens do cache');
    
    const container = document.getElementById('playlistCardsContainer');
    const fragment = document.createDocumentFragment();
    
    console.log('[updatePlaylistCardsInModal] Recreando', player.playlistsIndex.length, 'cards');
    
    player.playlistsIndex.forEach((playlistMeta, index) => {
        // Tentar obter count do cache
        let videoCount = '';
        if (playlistCache.has(playlistMeta.url)) {
            const playlist = playlistCache.get(playlistMeta.url);
            videoCount = `${playlist.videos?.length || 0} mÃºsicas`;
        } else {
            videoCount = 'Carregando...';
        }

        const card = renderCard({
            src: `/covers/playlists/${playlistMeta.cover}`,
            title: playlistMeta.title || playlistMeta.name,
            subtitle: videoCount
        }, {
            type: 'playlist',
            shareData: playlistMeta
        });
        
        // ðŸ”’ Usar closure para capturar Ã­ndice correto
        card.addEventListener('click', () => {
            console.log('[Card Click] Playlist clicado via updatePlaylistCardsInModal - index:', index, 'nome:', playlistMeta.name);
            selectPlaylistForVisualization(index, true);
        });
        
        fragment.appendChild(card);
    });
    
    container.innerHTML = '';
    container.appendChild(fragment);
    
    console.log('[updatePlaylistCardsInModal] âœ… Cards atualizados com sucesso');
}

function closePlaylistsModal() {
    // Limpar filtro de busca
    const searchInput = document.getElementById('playlistSearchInput');
    if (searchInput) searchInput.value = '';
    
    closeModalWithAnimation('playlistModal');
}

// ============================================================================
// UTILITÃRIO: NORMALIZAÃ‡ÃƒO DE STRINGS PARA BUSCA (Remove acentos)
// ============================================================================

/**
 * ðŸ”’ CONGELADO: Normaliza strings removendo diacrÃ­ticos (acentos)
 * 
 * Permite buscar "fabio" e encontrar "FÃ¡bio", "paulo" encontra "PaulÃ´", etc.
 * 
 * âš ï¸ TÃ‰CNICA:
 * 1. .normalize('NFD') - DecompÃµe caracteres acentuados em base + diacrÃ­trico
 * 2. .replace(/[\u0300-\u036f]/g, '') - Remove os diacrÃ­ticos (acentos)
 * 3. .toLowerCase() - Converte para minÃºsculas
 * 4. .trim() - Remove espaÃ§os extras
 * 
 * Exemplos:
 * - "FÃ¡bio" â†’ "fabio"
 * - "JosÃ©" â†’ "jose"
 * - "SÃ£o Paulo" â†’ "sao paulo"
 * - "Frida Kahlo" â†’ "frida kahlo"
/**
 * ðŸ”§ NormalizaÃ§Ã£o robusta para comparaÃ§Ã£o de strings e filtragem
 * Remove acentos, trata encoding Unicode, lowercase e trim
 * 
 * Resolve:
 * - "FÃ¡bio Jr." === "FÃ¡bio Jr." (mesmo com variaÃ§Ãµes)
 * - Busca "fabio" encontra "FÃ¡bio"
 * - "SÃ£o Paulo" === "sao paulo"
 * 
 * Se remover esta funÃ§Ã£o, BUSCA e COMPARAÃ‡ÃƒO DE ARTISTA quebram
 */
function normalize(str) {
    if (!str) return '';
    return str
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

// ============================================================================
// FILTRO DE PLAYLISTS - BUSCA EM TEMPO REAL
// ============================================================================

/**
 * ðŸ”’ CONGELADO: Filtra cards de playlists em tempo real
 * 
 * âš ï¸ LÃ“GICA CRÃTICA:
 * - Itera sobre cada card no container
 * - Normaliza query e tÃ­tulos (remove acentos via normalize())
 * - Oculta/mostra cards usando display: none
 * - NÃ£o reordena ou remove cards do DOM
 * 
 * â›” O QUE QUEBRARIA:
 * âŒ Remover normalize() â†’ busca com acentos quebra
 * âŒ Usar `.remove()` em vez de `display: none` â†’ quebra re-filtragem
 * âŒ Comparar com title.toLowerCase() ao invÃ©s de normalize() â†’ acentos quebram
 */
function filterPlaylistCards(query) {
    const container = document.getElementById('playlistCardsContainer');
    if (!container) return;
    
    const normalizedQuery = normalize(query);
    const cards = container.querySelectorAll('.card');
    
    // Se query vazia, mostrar todos os cards
    if (!normalizedQuery) {
        cards.forEach(card => card.style.display = '');
        return;
    }
    
    // Filtrar baseado no tÃ­tulo da playlist (contido no primeiro elemento .card-title)
    cards.forEach(card => {
        const titleEl = card.querySelector('.card-title');
        const subtitleEl = card.querySelector('.card-subtitle');
        
        if (!titleEl) {
            card.style.display = 'none';
            return;
        }
        
        // Normalizar tÃ­tulo e subtÃ­tulo (remove acentos para comparaÃ§Ã£o)
        const normalizedTitle = normalize(titleEl.textContent);
        const normalizedSubtitle = subtitleEl ? normalize(subtitleEl.textContent) : '';
        
        const matches = normalizedTitle.includes(normalizedQuery) || normalizedSubtitle.includes(normalizedQuery);
        card.style.display = matches ? '' : 'none';
    });
}

/**
 * ðŸ”’ CONGELADO: Filtra cards de artistas em tempo real
 * 
 * âš ï¸ LÃ“GICA CRÃTICA:
 * - Itera sobre cada card no container
 * - Normaliza query e nomes (remove acentos via normalize)
 * - Oculta/mostra cards usando display: none
 * - Permite buscar "paulo" e encontrar "Paulo", "jose" encontra "JosÃ©"
 */
function filterArtistCards(query) {
    const container = document.getElementById('artistsCardsContainer');
    if (!container) return;
    
    const normalizedQuery = normalize(query);
    const cards = container.querySelectorAll('.card');
    
    // Se query vazia, mostrar todos os cards
    if (!normalizedQuery) {
        cards.forEach(card => card.style.display = '');
        return;
    }
    
    // Filtrar baseado no nome do artista (contido no primeiro elemento .card-title)
    cards.forEach(card => {
        const titleEl = card.querySelector('.card-title');
        const subtitleEl = card.querySelector('.card-subtitle');
        
        if (!titleEl) {
            card.style.display = 'none';
            return;
        }
        
        // Normalizar nome do artista e contagem de mÃºsicas (remove acentos)
        const normalizedTitle = normalize(titleEl.textContent);
        const normalizedSubtitle = subtitleEl ? normalize(subtitleEl.textContent) : '';
        
        const matches = normalizedTitle.includes(normalizedQuery) || normalizedSubtitle.includes(normalizedQuery);
        card.style.display = matches ? '' : 'none';
    });
}

// ============================================================================
// MODAL DE ARTISTAS
// ============================================================================

/**
 * Cria um card skeleton para loading
 * @returns {HTMLElement}
 */
function createCardSkeleton() {
    const card = document.createElement('div');
    card.className = 'card skeleton-card';
    
    // Image skeleton
    const imgSkeleton = document.createElement('div');
    imgSkeleton.className = 'skeleton skeleton-card-image';
    imgSkeleton.style.paddingBottom = '100%';
    
    // Body skeleton
    const bodySkeleton = document.createElement('div');
    bodySkeleton.className = 'card-body';
    
    const titleSkeleton = document.createElement('div');
    titleSkeleton.className = 'skeleton skeleton-card-title';
    
    const subtitleSkeleton = document.createElement('div');
    subtitleSkeleton.className = 'skeleton skeleton-card-subtitle';
    
    bodySkeleton.appendChild(titleSkeleton);
    bodySkeleton.appendChild(subtitleSkeleton);
    card.appendChild(imgSkeleton);
    card.appendChild(bodySkeleton);
    
    return card;
}

async function openArtistsModal() {
    const modal = document.getElementById('artistsModal');
    const container = document.getElementById('artistsCardsContainer');
    
    console.log('[openArtistsModal] Abrindo modal de artistas');
    
    // ï¿½ Marcar que este modal foi aberto AGORA
    modal.dataset.openTime = Date.now();
    const openTimeSnapshot = modal.dataset.openTime;
    
    // ðŸ”„ Mostrar skeletons enquanto carrega
    container.innerHTML = '';
    const skeletonContainer = document.createDocumentFragment();
    for (let i = 0; i < 8; i++) {
        skeletonContainer.appendChild(createCardSkeleton());
    }
    container.appendChild(skeletonContainer);
    // Usar openModal() para gerenciar scrim automaticamente
    openModal('artistsModal');

    try {
        // Carregar todas as playlists (necessÃ¡rio para listar todos os artistas)
        const allPlaylists = await loadAllPlaylists();

        // âš ï¸ CRÃTICO: Se este modal foi fechado e reabierto, cancelar
        if (modal.dataset.openTime !== openTimeSnapshot) {
            console.log('[openArtistsModal] Modal foi reabierto, cancelando renderizaÃ§Ã£o anterior');
            return;
        }

        // Coletar artistas com contagem de mÃºsicas
        const artistsMap = new Map();
        allPlaylists.forEach(playlist => {
            playlist.videos?.forEach(video => {
                if (video.artist) {
                    if (!artistsMap.has(video.artist)) {
                        artistsMap.set(video.artist, 0);
                    }
                    artistsMap.set(video.artist, artistsMap.get(video.artist) + 1);
                }
            });
        });

        // Converter para array e ordenar
        const artists = Array.from(artistsMap.entries())
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => a.name.localeCompare(b.name));

        console.log('[openArtistsModal] Artistas carregados:', artists.length);

        // âš ï¸ CRÃTICO: Verificar NOVAMENTE antes de renderizar
        if (modal.dataset.openTime !== openTimeSnapshot) {
            console.log('[openArtistsModal] Modal foi reabierto, cancelando renderizaÃ§Ã£o');
            return;
        }

        // Usar DocumentFragment para melhor performance
        const fragment = document.createDocumentFragment();

        artists.forEach(({ name: artist, count }) => {
            const artistCover = getArtistCoverUrl(artist);
            const coverFileName = artistCover.replace('/covers/artists/', '').replace('.jpg', '');
            const card = renderCard({
                src: artistCover,
                title: artist,
                subtitle: `${count} mÃºsicas`
            }, {
                type: 'artist',
                shareData: { name: artist, cover: coverFileName }
            });
            
            // ðŸ”’ NOVO: Usar closure para capturar o nome do artista correto
            card.addEventListener('click', () => {
                console.log('[Card Click] Artista clicado:', artist);
                selectArtist(artist);
            });
            
            fragment.appendChild(card);
        });

        container.innerHTML = '';
        container.appendChild(fragment);
        
        console.log('[openArtistsModal] Cards de artistas criados com sucesso');
    } catch (error) {
        console.error('[openArtistsModal] Erro ao carregar artistas:', error);
        container.innerHTML = '<div style="padding: 2rem; text-align: center; color: var(--text-dim);">Erro ao carregar artistas</div>';
    }
}

function closeArtistsModal() {
    // Limpar filtro de busca
    const searchInput = document.getElementById('artistSearchInput');
    if (searchInput) searchInput.value = '';
    
    closeModalWithAnimation('artistsModal');
}

function closeSearchModal() {
    const searchInput = document.getElementById('searchInput');
    const searchModalInput = document.getElementById('searchModalInput');
    if (searchInput) searchInput.value = '';
    if (searchModalInput) searchModalInput.value = '';
    
    closeModalWithAnimation('searchModal');
}

// ----------------------
// GestÃ£o de Playlists do UsuÃ¡rio
// ----------------------

function openCreatePlaylistModal() {
    openModal('createPlaylistModal', {
        focusSelector: '#newPlaylistName'
    });
}

function closeCreatePlaylistModal() {
    closeModalWithAnimation('createPlaylistModal', () => {
        document.getElementById('createPlaylistForm').reset();
    });
}

function closeEditPlaylistModal() {
    closeModalWithAnimation('editPlaylistModal');
}

function getUserPlaylists() {
    const saved = localStorage.getItem('sanplayerUserPlaylists');
    return saved ? JSON.parse(saved) : [];
}

function saveUserPlaylists(list) {
    localStorage.setItem('sanplayerUserPlaylists', JSON.stringify(list));
}

function submitCreatePlaylist(e) {
    e.preventDefault();
    const name = document.getElementById('newPlaylistName').value.trim();
    if (!name) return;
    const list = getUserPlaylists();
    const newPlaylist = { name, cover: 'playlist.jpg', videos: [] };
    list.push(newPlaylist);
    saveUserPlaylists(list);
    closeCreatePlaylistModal();
    // abrir lista de playlists do usuÃ¡rio
    openUserPlaylistsModal();
}

function openUserMenuModal() {
    openModal('userMenuModal');
}

function closeUserMenuModal() {
    closeModalWithAnimation('userMenuModal');
}

function openUserPlaylistsModal() {
    const container = document.getElementById('userPlaylistsContainer');
    const list = getUserPlaylists();
    
    // Se estÃ¡ em modo de adicionar item e nÃ£o tem playlist, abrir modal de criar
    if (addingItemToPlaylist && list.length === 0) {
        closeUserPlaylistsModal();
        openCreatePlaylistModal();
        return;
    }
    
    // Atualizar tÃ­tulo dependendo do contexto
    const headerTitle = document.querySelector('#userPlaylistsModal h2');
    if (addingItemToPlaylist && videoToAdd) {
        headerTitle.textContent = `Adicionar "${videoToAdd.title}" a:`;
    } else {
        headerTitle.textContent = 'Minhas Playlists';
    }
    
    container.innerHTML = '';
    if (list.length === 0) {
        // Sem playlist e em modo normal (nÃ£o estÃ¡ adicionando)
        showFeedbackModal('Nenhuma playlist criada. Use "Criar Playlist" para adicionar.');
        document.getElementById('userPlaylistsModal').classList.remove('show');
        return;
    }
    
    // Usar DocumentFragment para melhor performance
    const fragment = document.createDocumentFragment();
    
    list.forEach((pl, idx) => {
        const row = renderUserPlaylistRow(pl, idx, addingItemToPlaylist);
        fragment.appendChild(row);
    });
    
    container.appendChild(fragment);
    // âœ… CRÃTICO: Usar openModal() para gerenciar stack de modais
    // Isso garante que se houver outro modal aberto (ex: itemOptionsModal),
    // ele serÃ¡ fechado corretamente e nÃ£o deixarÃ¡ scrim preso
    openModal('userPlaylistsModal');
}

/**
 * Abre modal para editar nome da playlist
 * @param {Number} idx - Ã­ndice da playlist
 * @param {String} currentName - nome atual
 */
function openEditPlaylistModal(idx, currentName) {
    const inputEl = document.getElementById('editPlaylistNameInput');
    const saveBtn = document.getElementById('editPlaylistSaveBtn');
    const cancelBtn = document.getElementById('editPlaylistCancelBtn');
    
    openModal('editPlaylistModal', {
        focusSelector: '#editPlaylistNameInput',
        onOpen: () => {
            // Preencher com nome atual
            inputEl.value = currentName;
            inputEl.select();
            
            // Limpar listeners anteriores
            const newSaveBtn = saveBtn.cloneNode(true);
            const newCancelBtn = cancelBtn.cloneNode(true);
            saveBtn.parentNode.replaceChild(newSaveBtn, saveBtn);
            cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);
            
            // Adicionar novo listener para salvar
            newSaveBtn.addEventListener('click', () => {
                const newName = inputEl.value.trim();
                if (newName && newName !== currentName) {
                    const list = getUserPlaylists();
                    list[idx].name = newName;
                    saveUserPlaylists(list);
                    showFeedbackModal(`Playlist renomeada para "${newName}"`);
                    
                    // ðŸ”¥ CRITICAL: Fechar editPlaylistModal e esperar feedback fechar antes de reabrir userPlaylistsModal
                    closeModalWithAnimation('editPlaylistModal');
                    setTimeout(() => {
                        // Aguardar feedback fechar (3s por padrÃ£o em showFeedbackModal)
                        setTimeout(() => {
                            openUserPlaylistsModal();
                        }, 3200); // Feedback duration (3000) + buffer (200)
                    }, 400); // closeModalWithAnimation duration (400ms)
                } else {
                    // Se nome nÃ£o mudou, apenas fecha o modal
                    closeModalWithAnimation('editPlaylistModal', () => {
                        setTimeout(() => openUserPlaylistsModal(), 300);
                    });
                }
            });
            
            // Fechar ao cancelar
            newCancelBtn.addEventListener('click', () => {
                closeModalWithAnimation('editPlaylistModal', () => {
                    setTimeout(() => openUserPlaylistsModal(), 300);
                });
            });
            
            // Enter para salvar
            inputEl.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    newSaveBtn.click();
                }
            });
            
            // Escape para cancelar
            inputEl.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    newCancelBtn.click();
                }
            });
        }
    });
}

/**
 * Deleta uma playlist do usuÃ¡rio
 * @param {Number} idx - Ã­ndice da playlist
 */
function deleteUserPlaylist(idx) {
    const list = getUserPlaylists();
    const playlistName = list[idx].name;
    
    if (confirm(`Tem certeza que deseja remover a playlist "${playlistName}"? Esta aÃ§Ã£o nÃ£o pode ser desfeita.`)) {
        list.splice(idx, 1);
        saveUserPlaylists(list);
        showFeedbackModal(`Playlist "${playlistName}" removida`);
        // Reabrir modal de playlists
        setTimeout(() => openUserPlaylistsModal(), 300);
    }
}

/**
 * Renderiza linha de playlist do usuÃ¡rio com botÃµes de aÃ§Ãµes
 * @param {Object} pl - {name, videos, cover}
 * @param {Number} idx - Ã­ndice na lista
 * @param {Boolean} isAddingMode - se estÃ¡ em modo de adicionar item
 * @returns {HTMLElement}
 */
function renderUserPlaylistRow(pl, idx, isAddingMode) {
    const row = document.createElement('div');
    row.className = 'playlist-item-row';
    
    // Nome + Badge
    const contentWrapper = document.createElement('div');
    contentWrapper.className = 'playlist-content-wrapper';
    
    const name = document.createElement('span');
    name.className = 'playlist-name';
    name.textContent = pl.name;
    
    const badge = document.createElement('span');
    badge.className = 'playlist-count-badge';
    badge.textContent = pl.videos.length;
    
    contentWrapper.appendChild(name);
    contentWrapper.appendChild(badge);
    
    // Wrapper para aÃ§Ãµes (quando NÃƒO estÃ¡ em modo de adicionar item)
    if (!isAddingMode) {
        const actionsWrapper = document.createElement('div');
        actionsWrapper.className = 'playlist-actions-wrapper';
        
        // BotÃ£o Editar
        const editBtn = document.createElement('button');
        editBtn.className = 'icon-btn icon-btn-edit';
        editBtn.setAttribute('aria-label', 'Editar playlist');
        editBtn.setAttribute('title', 'Editar');
        editBtn.appendChild(createSvgIcon('edit-case'));
        editBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            openEditPlaylistModal(idx, pl.name);
        });
        
        // BotÃ£o Remover
        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'icon-btn icon-btn-delete';
        deleteBtn.setAttribute('aria-label', 'Remover playlist');
        deleteBtn.setAttribute('title', 'Remover');
        deleteBtn.appendChild(createSvgIcon('delete-case'));
        deleteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            deleteUserPlaylist(idx);
        });
        
        actionsWrapper.appendChild(editBtn);
        actionsWrapper.appendChild(deleteBtn);
        
        row.appendChild(contentWrapper);
        row.appendChild(actionsWrapper);
    } else {
        row.appendChild(contentWrapper);
    }
    
    // Evento click para selecionar (apenas quando nÃ£o estÃ¡ em modo aÃ§Ãµes)
    row.addEventListener('click', () => {
        if (isAddingMode) {
            addItemToUserPlaylist(idx);
        } else {
            // Carregar a playlist
            const list = getUserPlaylists();
            const selectedPl = list[idx];
            player.currentPlaylist = JSON.parse(JSON.stringify(selectedPl));
            player.currentPlaylistIndex = -1;
            player.currentVideoIndex = 0;
            player.playOrder = [...Array(player.currentPlaylist.videos.length).keys()];
            player.originalOrder = [...player.playOrder];
            
            // ðŸ”¥ CRÃTICO: Resetar navigationContext para usar player.currentPlaylist
            // Se nÃ£o fazer isso, loadPlaylistVideos() vai usar navigationContext.currentView (dados antigos)
            navigationContext.currentView = null;
            
            closeUserPlaylistsModal();
            closeUserMenuModal();
            loadPlaylistVideos();
            if (player.currentPlaylist.videos.length > 0) {
                loadFirstVideo();
            }
            refreshPlayerUI();
            
            // ðŸ”„ CRÃTICO: Adicionar ao histÃ³rico de navegaÃ§Ã£o da sidebar
            // (Faltava aqui - playlist do usuÃ¡rio nÃ£o era rastreada!)
            sidebarHistory.push({
                type: 'playlist',
                data: selectedPl,
                name: selectedPl.name || 'Playlist'
            });
            sidebarHistory.updateButtons();
        }
    });
    
    return row;
}

/**
 * Atualizar o contador de uma playlist no modal de playlists
 * @param {Number} playlistIdx - Ã­ndice da playlist
 * @param {Number} newCount - novo contador
 */
function updatePlaylistBadge(playlistIdx, newCount) {
    const container = document.getElementById('userPlaylistsContainer');
    if (!container) return;
    
    const rows = container.querySelectorAll('.playlist-item-row');
    if (rows[playlistIdx]) {
        const badge = rows[playlistIdx].querySelector('.playlist-count-badge');
        if (badge) {
            badge.textContent = newCount;
        }
    }
}

function closeUserPlaylistsModal() {
    closeModalWithAnimation('userPlaylistsModal', () => {
        // Resetar modo de adicionar item
        if (addingItemToPlaylist) {
            addingItemToPlaylist = false;
            videoToAdd = null;
            // Restaurar estado anterior de playlist
            if (previousPlaylistState) {
                player.currentPlaylist = previousPlaylistState.playlist;
                player.currentPlaylistIndex = previousPlaylistState.playlistIndex;
                player.currentVideoIndex = previousPlaylistState.videoIndex;
                player.viewingFavorites = previousPlaylistState.viewingFavorites;
                player.currentFavoriteId = previousPlaylistState.currentFavoriteId;
                previousPlaylistState = null;
                
                // ðŸ”¥ Garantir que sidebar Ã© atualizada com o estado restaurado
                if (player.currentPlaylist && !player.viewingFavorites) {
                    loadPlaylistVideos();
                } else if (player.viewingFavorites) {
                    displayFavoritesList();
                }
            }
        }
    });
}

// ----------------------
// Modal opÃ§Ãµes do item (kebab)
// ----------------------

let currentKebabIndex = null;

function openItemOptionsModal(index) {
    currentKebabIndex = index;
    // ðŸ”¥ CRÃTICO: Usar getCurrentViewVideos() para pegar o vÃ­deo CORRETO da view atual
    // Se estamos em artista/favoritos, o Ã­ndice Ã© relativo Ã quela view, nÃ£o ao playlist original
    const viewVideos = getCurrentViewVideos();
    const video = viewVideos[index];
    
    if (!video) {
        console.error('[openItemOptionsModal] âŒ VÃ­deo nÃ£o encontrado no Ã­ndice:', index, 'views videos:', viewVideos.length);
        return;
    }
    
    const modal = document.getElementById('itemOptionsModal');
    const headerEl = modal.querySelector('.modal-header');
    
    // Limpar header anterior
    headerEl.innerHTML = '';
    
    // Renderizar novo header
    const header = renderModalHeader(video, closeItemOptionsModal);
    headerEl.appendChild(header);

    const body = document.getElementById('itemOptionsBody');
    body.innerHTML = '';

    const userList = getUserPlaylists();
    const isInAnyPlaylist = userList.some(pl => pl.videos.some(v => v.id === video.id));

    // Usar DocumentFragment para melhor performance
    const fragment = document.createDocumentFragment();

    // OpÃ§Ã£o: Adicionar/Remover da playlist
    const playlistRow = renderOptionRow({
        icon: isInAnyPlaylist ? 'remove-case' : 'add-case',
        text: isInAnyPlaylist ? 'Remover da Playlist' : 'Adicionar a playlist',
        onClick: () => {
            if (isInAnyPlaylist) {
                // Remover de todas as playlists onde estÃ¡
                userList.forEach((pl, idx) => {
                    if (pl.videos.some(v => v.id === video.id)) {
                        removeItemFromUserPlaylist(idx);
                    }
                });
            } else {
                // Adicionar Ã  primeira playlist, ou abrir modal se mÃºltiplas
                if (userList.length === 0) {
                    // Sem playlists: abrir modal para criar
                    addingItemToPlaylist = true;
                    videoToAdd = video;
                    previousPlaylistState = {
                        playlist: player.currentPlaylist,
                        playlistIndex: player.currentPlaylistIndex,
                        videoIndex: player.currentVideoIndex,
                        viewingFavorites: player.viewingFavorites,
                        currentFavoriteId: player.currentFavoriteId
                    };
                    openCreatePlaylistModal();
                } else if (userList.length === 1) {
                    addItemToUserPlaylist(0);
                } else {
                    // Abrir modal de playlists para escolher
                    addingItemToPlaylist = true;
                    videoToAdd = video;
                    previousPlaylistState = {
                        playlist: player.currentPlaylist,
                        playlistIndex: player.currentPlaylistIndex,
                        videoIndex: player.currentVideoIndex,
                        viewingFavorites: player.viewingFavorites,
                        currentFavoriteId: player.currentFavoriteId
                    };
                    openUserPlaylistsModal();
                }
            }
            closeItemOptionsModal();
        }
    });
    fragment.appendChild(playlistRow);
    fragment.appendChild(renderSeparator());

    // OpÃ§Ã£o: Favoritar
    const isFavorite = player.favorites.some(fav => fav.id === video.id);
    const favoriteRow = renderOptionRow({
        icon: isFavorite ? 'remove-case' : 'add-case',
        text: isFavorite ? 'Remover de Favoritos' : 'Adicionar a Favoritos',
        onClick: () => {
            // Toggle favorito para este vÃ­deo
            const favoriteId = video.id;
            const favIndex = player.favorites.findIndex(fav => fav.id === favoriteId);
            
            if (favIndex > -1) {
                // Remover de favoritos
                player.favorites.splice(favIndex, 1);
                console.log('[Favoritos] Removendo favorito do modal:', favoriteId);
            } else {
                // Adicionar a favoritos
                const alreadyExists = player.favorites.some(fav => fav.id === favoriteId);
                if (!alreadyExists) {
                    player.favorites.push({
                        id: favoriteId,
                        videoId: video.id,
                        title: video.title,
                        artist: video.artist || 'Desconhecido',
                        video: video,
                        playlist: player.currentPlaylist.name,
                    });
                    console.log('[Favoritos] Adicionando favorito do modal:', favoriteId);
                }
            }
            
            saveFavorites();
            
            // Re-renderizar sidebar se necessÃ¡rio
            if (player.viewingFavorites) {
                displayFavoritesList();
            } else if (player.currentPlaylist) {
                loadPlaylistVideos();
            }
            
            // Se o vÃ­deo que foi favoritado Ã© o que estÃ¡ tocando, atualizar botÃ£o de controle
            if (player.currentPlaylist?.videos?.[player.currentVideoIndex]?.id === video.id) {
                updateFavoriteButton();
            }
            
            closeItemOptionsModal();
        }
    });
    fragment.appendChild(favoriteRow);
    fragment.appendChild(renderSeparator());

    // OpÃ§Ã£o: Compartilhar
    const shareRow = renderOptionRow({
        icon: 'share',
        text: 'Compartilhar',
        onClick: () => {
            shareItem(currentKebabIndex, getCurrentViewVideos);
            closeItemOptionsModal();
        }
    });
    fragment.appendChild(shareRow);

    body.appendChild(fragment);
    // Usar openModal() para gerenciar scrim automaticamente
    openModal('itemOptionsModal');
}

/**
 * ðŸ”¥ NOVO: Abre opÃ§Ãµes do item a partir do player (overlay kebab)
 * 
 * âœ… SIMPLES E CORRETO:
 * - Recebe o vÃ­deo diretamente (jÃ¡ foi setado em player.previewVideo)
 * - Renderiza o modal com esse vÃ­deo
 * - Sem lÃ³gica complexa de videoToAdd ou busca na view
 * - Funciona 100% independente da sidebar
 * 
 * @param {Object} video - Objeto vÃ­deo { id, title, artist }
 */
function openItemOptionsModalFromPlayer(video) {
    if (!video || !video.id) {
        console.error('[openItemOptionsModalFromPlayer] âŒ VÃ­deo invÃ¡lido');
        return;
    }
    
    const modal = document.getElementById('itemOptionsModal');
    const headerEl = modal.querySelector('.modal-header');
    
    // Limpar header anterior
    headerEl.innerHTML = '';
    
    // Renderizar novo header com o vÃ­deo do player
    const header = renderModalHeader(video, closeItemOptionsModal);
    headerEl.appendChild(header);

    const body = document.getElementById('itemOptionsBody');
    body.innerHTML = '';

    const userList = getUserPlaylists();
    const isInAnyPlaylist = userList.some(pl => pl.videos.some(v => v.id === video.id));

    // Usar DocumentFragment para melhor performance
    const fragment = document.createDocumentFragment();

    // OpÃ§Ã£o: Adicionar/Remover da playlist
    const playlistRow = renderOptionRow({
        icon: isInAnyPlaylist ? 'remove-case' : 'add-case',
        text: isInAnyPlaylist ? 'Remover da Playlist' : 'Adicionar a playlist',
        onClick: () => {
            if (isInAnyPlaylist) {
                // JÃ¡ estÃ¡ em playlist: remover
                const userList = getUserPlaylists();
                userList.forEach(pl => {
                    pl.videos = pl.videos.filter(v => v.id !== video.id);
                });
                saveUserPlaylists(userList);
                showFeedbackModal('Removido da Playlist');
                closeItemOptionsModal();
            } else {
                // NÃ£o estÃ¡ em playlist: abrir modal para adicionar
                const userList = getUserPlaylists();
                if (userList.length === 0) {
                    // Sem playlists: abrir modal para criar
                    addingItemToPlaylist = true;
                    videoToAdd = video;
                    openCreatePlaylistModal();
                } else if (userList.length === 1) {
                    // Uma playlist: adicionar direto
                    userList[0].videos.push(video);
                    saveUserPlaylists(userList);
                    showFeedbackModal(`Adicionado a "${userList[0].name}"`);
                    closeItemOptionsModal();
                } else {
                    // MÃºltiplas: abrir modal para escolher
                    addingItemToPlaylist = true;
                    videoToAdd = video;
                    openUserPlaylistsModal();
                }
            }
        }
    });
    fragment.appendChild(playlistRow);
    fragment.appendChild(renderSeparator());

    // OpÃ§Ã£o: Favoritar
    const isFavorite = player.favorites.some(fav => fav.id === video.id);
    const favoriteRow = renderOptionRow({
        icon: isFavorite ? 'remove-case' : 'add-case',
        text: isFavorite ? 'Remover de Favoritos' : 'Adicionar a Favoritos',
        onClick: () => {
            // Toggle favorito para este vÃ­deo
            const favoriteId = video.id;
            const favIndex = player.favorites.findIndex(fav => fav.id === favoriteId);
            
            if (favIndex > -1) {
                player.favorites.splice(favIndex, 1);
                showFeedbackModal('Removido de Favoritos');
            } else {
                player.favorites.push(video);
                showFeedbackModal('Adicionado a Favoritos');
                // Criar partÃ­culas de coraÃ§Ã£o no botÃ£o
                const favButtonOnOverlay = document.getElementById('favButton');
                if (favButtonOnOverlay) {
                    createParticleExplosion(favButtonOnOverlay);
                }
            }
            saveFavorites();
            updateFavoriteButton();
            closeItemOptionsModal();
        }
    });
    fragment.appendChild(favoriteRow);
    fragment.appendChild(renderSeparator());

    // OpÃ§Ã£o: Compartilhar
    const shareRow = renderOptionRow({
        icon: 'share',
        text: 'Compartilhar',
        onClick: () => {
            shareItem(player.currentVideoIndex, getCurrentViewVideos);
            closeItemOptionsModal();
        }
    });
    fragment.appendChild(shareRow);

    body.appendChild(fragment);
    // Usar openModal() para gerenciar scrim automaticamente
    openModal('itemOptionsModal');
}

function closeItemOptionsModal() {
    closeModalWithAnimation('itemOptionsModal', () => {
        // Limpar estado de "adicionando item"
        addingItemToPlaylist = false;
        videoToAdd = null;
        
        // Se nÃ£o estamos em modo de adicionar item, sincronizar sidebar
        if (player.currentPlaylist && !player.viewingFavorites) {
            loadPlaylistVideos();
        } else if (player.viewingFavorites) {
            displayFavoritesList();
        }
    });
    
    // âœ… Garantir que o scrim seja removido (mesmo se houver mÃºltiplos modais)
    const scrim = document.getElementById('itemOptionsModalScrim');
    if (scrim && scrim.classList.contains('show')) {
        scrim.classList.remove('show');
    }
}

/**
 * Abre modal de compartilhamento para playlist
 * @param {String} playlistName - Nome da playlist
 */
function openPlaylistShareModal(playlist) {
    const modal = document.getElementById('itemOptionsModal');
    const headerEl = modal.querySelector('.modal-header');
    
    headerEl.innerHTML = '';
    
    const title = document.createElement('h2');
    title.textContent = playlist.title || playlist.name;
    
    const closeBtn = document.createElement('button');
    closeBtn.className = 'modal-close';
    closeBtn.setAttribute('aria-label', 'Fechar');
    closeBtn.appendChild(createSvgIcon('close-case'));
    closeBtn.addEventListener('click', closeItemOptionsModal);
    
    headerEl.appendChild(title);
    headerEl.appendChild(closeBtn);
    
    const body = document.getElementById('itemOptionsBody');
    body.innerHTML = '';
    
    const fragment = document.createDocumentFragment();
    
    const shareRow = renderOptionRow({
        icon: 'share',
        text: 'Compartilhar',
        onClick: () => {
            sharePlaylist(playlist);
            closeItemOptionsModal();
        }
    });
    fragment.appendChild(shareRow);
    fragment.appendChild(renderSeparator());
    
    const cancelRow = renderOptionRow({
        icon: 'close',
        text: 'Cancelar',
        onClick: closeItemOptionsModal
    });
    fragment.appendChild(cancelRow);
    
    body.appendChild(fragment);
    // Usar openModal() para gerenciar scrim automaticamente
    openModal('itemOptionsModal');
}

/**
 * Abre modal de compartilhamento para artista
 * @param {Object} artist - Objeto artist com { name, id, cover }
 */
function openArtistShareModal(artist) {
    const modal = document.getElementById('itemOptionsModal');
    const headerEl = modal.querySelector('.modal-header');
    
    headerEl.innerHTML = '';
    
    const title = document.createElement('h2');
    title.textContent = artist.name;
    
    const closeBtn = document.createElement('button');
    closeBtn.className = 'modal-close';
    closeBtn.setAttribute('aria-label', 'Fechar');
    closeBtn.appendChild(createSvgIcon('close-case'));
    closeBtn.addEventListener('click', closeItemOptionsModal);
    
    headerEl.appendChild(title);
    headerEl.appendChild(closeBtn);
    
    const body = document.getElementById('itemOptionsBody');
    body.innerHTML = '';
    
    const fragment = document.createDocumentFragment();
    
    const shareRow = renderOptionRow({
        icon: 'share',
        text: 'Compartilhar',
        onClick: () => {
            shareArtist(artist);
            closeItemOptionsModal();
        }
    });
    fragment.appendChild(shareRow);
    fragment.appendChild(renderSeparator());
    
    const cancelRow = renderOptionRow({
        icon: 'close',
        text: 'Cancelar',
        onClick: closeItemOptionsModal
    });
    fragment.appendChild(cancelRow);
    
    body.appendChild(fragment);
    // Usar openModal() para gerenciar scrim automaticamente
    openModal('itemOptionsModal');
}

function addItemToUserPlaylist(playlistIdx) {
    const list = getUserPlaylists();
    
    // Determinar qual vÃ­deo adicionar
    let video;
    if (addingItemToPlaylist && videoToAdd) {
        // Estamos em modo "adicionar item a playlist"
        video = videoToAdd;
    } else {
        // Estamos em outro contexto (removendo, etc.)
        // ðŸ”¥ CRÃTICO: Usar getCurrentViewVideos() para pegar o vÃ­deo CORRETO da view atual
        const viewVideos = getCurrentViewVideos();
        if (!viewVideos || currentKebabIndex < 0 || currentKebabIndex >= viewVideos.length) {
            console.error('[addItemToUserPlaylist] âŒ VÃ­deo nÃ£o encontrado no Ã­ndice:', currentKebabIndex);
            return;
        }
        video = viewVideos[currentKebabIndex];
    }
    
    // Evitar duplicatas (simples)
    const target = list[playlistIdx];
    if (!target) return;
    const exists = target.videos.some(v => v.id === video.id);
    if (!exists) {
        target.videos.push(video);
        saveUserPlaylists(list);
        showToast(`Adicionado a "${target.name}"`);
        
        // âœ… ATUALIZAR BADGE IMEDIATAMENTE
        updatePlaylistBadge(playlistIdx, target.videos.length);
    } else {
        showToast(`Ja esta em "${target.name}"`);
    }
    
    // Se estÃ¡vamos em modo adicionar item a playlist
    if (addingItemToPlaylist) {
        addingItemToPlaylist = false;
        videoToAdd = null;
        closeUserPlaylistsModal();
        // Restaurar estado anterior de playlist
        if (previousPlaylistState) {
            player.currentPlaylist = previousPlaylistState.playlist;
            player.currentPlaylistIndex = previousPlaylistState.playlistIndex;
            player.currentVideoIndex = previousPlaylistState.videoIndex;
            player.viewingFavorites = previousPlaylistState.viewingFavorites;
            player.currentFavoriteId = previousPlaylistState.currentFavoriteId;
            previousPlaylistState = null;
        }
        closeItemOptionsModal();
    } else {
        closeItemOptionsModal();
    }
}

function removeItemFromUserPlaylist(playlistIdx) {
    const list = getUserPlaylists();
    // ðŸ”¥ CRÃTICO: Usar getCurrentViewVideos() para pegar o vÃ­deo CORRETO da view atual
    const viewVideos = getCurrentViewVideos();
    if (!viewVideos || currentKebabIndex < 0 || currentKebabIndex >= viewVideos.length) {
        console.error('[removeItemFromUserPlaylist] âŒ VÃ­deo nÃ£o encontrado no Ã­ndice:', currentKebabIndex);
        return;
    }
    const video = viewVideos[currentKebabIndex];
    const target = list[playlistIdx];
    if (!target) return;
    target.videos = target.videos.filter(v => v.id !== video.id);
    saveUserPlaylists(list);
    closeItemOptionsModal();
}

// Feedback Modal Bottom-Sheet
function showFeedbackModal(message, duration = 3000) {
    const modal = document.getElementById('feedbackModal');
    const content = document.getElementById('feedbackContent');
    
    // Renderizar conteÃºdo do feedback
    const icon = document.createElement('div');
    icon.className = 'feedback-icon';
    icon.textContent = 'âœ“';
    
    const messageEl = document.createElement('div');
    messageEl.className = 'feedback-message';
    messageEl.textContent = message;
    
    content.innerHTML = '';
    content.appendChild(icon);
    content.appendChild(messageEl);
    
    // Usar openModal() para gerenciar scrim automaticamente
    openModal('feedbackModal');
    
    // âœ… Fechar CORRETAMENTE usando closeModalWithAnimation para remover scrim tambÃ©m
    setTimeout(() => {
        closeModalWithAnimation('feedbackModal', null, true);
    }, duration + 50); // +50ms de buffer para animaÃ§Ã£o
}

// Alias para compatibilidade (showToast vira showFeedbackModal)
function showToast(message) {
    showFeedbackModal(message);
}

// ============================================================================
// ðŸ”¥ FUNÃ‡ÃƒO CENTRAL DE COMPARTILHAMENTO
// ============================================================================
// Centraliza TODA a lÃ³gica de share:
// - Android WebView (window.Android?.share)
// - Web Share API (navigator.share)
// - Fallback: Clipboard
// ============================================================================










/**
 * ðŸ”’ CONGELADO: Busca e carrega vÃ­deos de um artista
 * 
 * âš ï¸ CRÃTICO: Esta funÃ§Ã£o Ã© chamada em 2 contextos:
 * 1. Via params: selectArtist(params.get('artistId')) - JÃ decodificado
 * 2. Via histÃ³rico: selectArtist(historicoSalvo) - normal
 * 
 * REGRA OBRIGATÃ“RIA:
 * âŒ NUNCA: const artist_decoded = decodeURIComponent(artist);
 * âŒ NUNCA: normalize(decodeURIComponent(artist))
 * âœ… SEMPRE: Usar artist diretamente (jÃ¡ vem decodificado)
 * 
 * Por quÃª:
 * - params.get() JÃ decodifica automaticamente
 * - Dupla decodificaÃ§Ã£o quebra nomes com %
 * - normalize() funciona direto com "FÃ¡bio Jr."
 * 
 * Exemplo de fluxo correto:
 * URL: ?artistId=F%C3%A1bio%20Jr%2E
 *   â†“ params.get('artistId')
 * "FÃ¡bio Jr." â† JÃ decodificado!
 *   â†“ selectArtist("FÃ¡bio Jr.")
 * normalize("FÃ¡bio Jr.") === normalize(video.artist) âœ…
 * 
 * Se vocÃª ver: decodeURIComponent em selectArtist() â†’ REMOVA IMEDIATAMENTE
 */
async function selectArtist(artist) {
    console.log('[SelectArtist] ðŸŽ¯ INICIADO', { 
        artist,
        appInitComplete,
        playlistCacheSize: playlistCache.size,
        playlistsIndexLength: player.playlistsIndex.length
    });
    
    try {
        console.log('[SelectArtist] ðŸ“‚ Carregando todas as playlists...');
        // Carregar todas as playlists para filtrar por artista
        const allPlaylists = await loadAllPlaylists();
        console.log('[SelectArtist] âœ… Playlists carregadas:', {
            total: allPlaylists.length,
            cacheSize: playlistCache.size
        });
        
        // ðŸ” DEBUG: Listar primeiros artistas para validar dados
        const allArtists = new Set();
        allPlaylists.forEach(pl => {
            pl.videos?.forEach(v => allArtists.add(v.artist));
        });
        console.log('[SelectArtist] ðŸŽ¤ Artistas Ãºnicos no sistema:', Array.from(allArtists).slice(0, 10));

        // ðŸ”’ MATCHING ROBUSTO: Usa normalize() para comparar
        // Isso garante que "FÃ¡bio Jr." === "fabio jr" apÃ³s normalizaÃ§Ã£o
        const artistVideos = [];
        allPlaylists.forEach(playlist => {
            playlist.videos?.forEach(video => {
                // âœ… FORMA CORRETA: normalize em ambos os lados
                const videoArtistNormalized = normalize(video.artist);
                const parameterNormalized = normalize(artist);
                const matches = videoArtistNormalized === parameterNormalized;
                
                // ðŸ” DEBUG: Mostrar comparaÃ§Ã£o para "FÃ¡bio Jr." 
                if (video.artist && (video.artist.includes('FÃ¡bio') || artist.includes('FÃ¡bio'))) {
                    console.log('[SelectArtist] ðŸ” DEBUG comparaÃ§Ã£o "FÃ¡bio Jr.":', {
                        videoArtist: video.artist,
                        videoNormalized: videoArtistNormalized,
                        parameterArtist: artist,
                        parameterNormalized: parameterNormalized,
                        matches: matches
                    });
                }
                
                if (matches) {
                    artistVideos.push({
                        ...video,
                        playlistName: playlist.name
                    });
                }
            });
        });

        console.log('[SelectArtist] âœ… VÃ­deos encontrados para artista:', {
            total: artistVideos.length,
            artistRequested: artist
        });

        // ValidaÃ§Ã£o: artista sem vÃ­deos â†’ fallback para home
        if (artistVideos.length === 0) {
            console.warn(`[SelectArtist] âŒ Nenhum vÃ­deo encontrado para: "${artist}"`);
            showToast(`Nenhuma mÃºsica encontrada: "${artist}"`);
            await loadHome(); // âœ… Garante UI vÃ¡lida
            window.location.replace(window.location.pathname); // Limpar URL invÃ¡lida
            return;
        }

        // ðŸ”’ CRITICAMENTE IMPORTANTE: 
        // Se estÃ¡ tocando algo, NÃƒO mudamos player.currentPlaylist
        // Se nÃ£o estÃ¡ tocando, podemos mudar
        
        const estaTocanduAlgo = player.isPlaying || (player.shouldPlayOnReady && player.currentPlaylist);
        console.log('[SelectArtist] estaTocanduAlgo:', estaTocanduAlgo);
        
        if (!estaTocanduAlgo) {
            // Nada tocando â†’ OK mudar contexto de reproduÃ§Ã£o
            console.log('[SelectArtist] Nada tocando - pode mudar contexto de reproduÃ§Ã£o');
            
            // Criar uma playlist temporÃ¡ria para o artista
            player.currentPlaylist = {
                name: artist,
                videos: artistVideos,
                id: `artist-${artist}`
            };
            player.currentPlaylistIndex = -1;
            player.currentVideoIndex = 0;
            player.playOrder = [...Array(artistVideos.length).keys()];
            player.originalOrder = [...player.playOrder];
            player.shouldPlayOnReady = true;
        } else {
            // Algo tocando â†’ NUNCA muda player.currentPlaylist
            console.log('[SelectArtist] âœ… MÃºsica tocando - player.currentPlaylist PRESERVADO');
        }
        
        player.viewingFavorites = false;
        player.currentFavoriteId = undefined;
        
        console.log('[SelectArtist] Setando view para artista...');
        // ðŸ§­ Centralizar toda mudanÃ§a de sidebar em setView()
        setView({
            type: 'artist',
            data: {
                name: artist,
                videos: artistVideos,
                id: `artist-${artist}`
            }
        });
        
        console.log('[SelectArtist] Fechando modal de artistas...');
        closeArtistsModal();
        openLandscapeTrackPanel();
        
        console.log('[SelectArtist] View de artista ativa. HistÃ³rico registrado automaticamente');
        sidebarHistory.updateButtons();
        
        console.log('[SelectArtist] Verificando se YouTube estÃ¡ pronto...');
        // Se era primeira vez (no init), carregar primeiro vÃ­deo
        if (!player.ytReady) {
            console.log('[SelectArtist] YouTube nÃ£o pronto - carregando primeiro vÃ­deo...');
            loadFirstVideo();
        }
        
        console.log('[SelectArtist] Refreshing player UI...');
        refreshPlayerUI();
        
        console.log('[SelectArtist] Salvando estado...');
        // Persist current state
        saveCurrentState();
        
        console.log('[SelectArtist] âœ… COMPLETO - VisualizaÃ§Ã£o atualizada (mÃºsica continua tocando se estava)');
    } catch (error) {
        console.error('[SelectArtist] âŒ ERRO CRÃTICO:', error, {
            message: error.message,
            stack: error.stack
        });
        showToast('Erro ao carregar artista');
        await loadHome(); // âœ… Garante UI vÃ¡lida no erro
    }
}

// Alias para compatibilidade com cÃ³digo existente
async function selectPlaylist(index) {
    return selectPlaylistByIndex(index);
}

// ============================================================================
// CARREGAR VÃDEOS DA PLAYLIST
// ============================================================================

function loadPlaylistVideos() {
    const container = document.querySelector('.playlist-aside');
    const itemsContainer = document.querySelector('.playlist-items');
    
    // âœ¨ CRÃTICO: Usar navigationContext.currentView se disponÃ­vel (funciona com artista/favoritos)
    // Fallback para player.currentPlaylist para compatibilidade
    const displayData = navigationContext.currentView?.data || player.currentPlaylist;
    
    if (!displayData) {
        console.error('[loadPlaylistVideos] âŒ Nenhuma playlist ou view disponÃ­vel');
        return;
    }
    
    const videos = displayData.videos || [];
    const playlistName = displayData.name || 'Lista';
    
    // Atualizar tÃ­tulo
    const titlePl = container.querySelector('.title-pl');
    titlePl.textContent = `${playlistName}`;
    
    // Mostrar skeleton loading
    itemsContainer.innerHTML = '';
    for (let i = 0; i < videos.length; i++) {
        const skeleton = document.createElement('div');
        skeleton.className = 'playlist-item skeleton-loading';
        
        const thumbMini = document.createElement('div');
        thumbMini.className = 'thumb-mini skeleton';
        
        const playlistInfoSkeleton = document.createElement('div');
        playlistInfoSkeleton.className = 'playlist-info-skeleton';
        
        const skeletonTitle = document.createElement('span');
        skeletonTitle.className = 'skeleton skeleton-title';
        
        const skeletonArtist = document.createElement('span');
        skeletonArtist.className = 'skeleton skeleton-artist';
        
        const skeletonDuration = document.createElement('span');
        skeletonDuration.className = 'skeleton skeleton-duration';
        
        playlistInfoSkeleton.appendChild(skeletonTitle);
        playlistInfoSkeleton.appendChild(skeletonArtist);
        
        skeleton.appendChild(thumbMini);
        skeleton.appendChild(playlistInfoSkeleton);
        skeleton.appendChild(skeletonDuration);
        
        itemsContainer.appendChild(skeleton);
    }
    
    // Carregar items reais no prÃ³ximo frame de pintura
    requestAnimationFrame(() => {
        itemsContainer.innerHTML = '';
        
        // Usar DocumentFragment para melhor performance com listas grandes
        const fragment = document.createDocumentFragment();
        
        videos.forEach((video, index) => {
            const item = renderPlaylistItem(video, index);
            
            // âœ¨ CRÃTICO: Passar objeto VIDEO direto (nÃ£o Ã­ndice)
            // FuncionarÃ¡ mesmo quando a view for artista/favoritos
            item.addEventListener('click', (e) => {
                const target = e.target;
                if (target.closest('.kebab-btn')) return;
                playVideo(video);  // ðŸ‘ˆ Usar video direto
            });
            
            fragment.appendChild(item);
        });

        itemsContainer.appendChild(fragment);

        // Delegar eventos de kebab
        itemsContainer.querySelectorAll('.kebab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const idx = parseInt(btn.getAttribute('data-index'), 10);
                openItemOptionsModal(idx);
            });
        });
        
        // Sincronizar estado favorito atual
        // Isso garante que o equalizer-icon apareÃ§a apÃ³s modais serem fechados
        updatePlayingNowIndicator();
    });
}

function loadFirstVideo() {
    const video = player.currentPlaylist.videos[player.currentVideoIndex];
    loadVideo(video);
    updateCurrentVideoDisplay();
}

// ============================================================================
// CARREGAR VÃDEO E ATUALIZAR INTERFACE
// ============================================================================

function loadVideo(video) {
    // Player container jÃ¡ existe no HTML, nÃ£o precisa recriÃ¡-lo

    // ðŸ†• VALIDAÃ‡ÃƒO: Se tentar tocar offline, mostrar feedback
    // âš ï¸ MAS: NÃ£o mostrar durante restauraÃ§Ã£o (restore pode falhar, tentar depois que reconectar)
    if (!networkState.online && !isRestoringPlayerState) {
        console.log('[loadVideo] âš ï¸ Tentativa de reproduzir vÃ­deo offline - mostrando feedback');
        showFeedbackModal('Sem conexÃ£o para reproduzir este conteÃºdo.', 3000);
        return;  // NÃƒO carregar o vÃ­deo se estiver offline
    }
    
    // ðŸ”” Se estÃ¡ offline mas Ã© durante restore, apenas nÃ£o carregar (silencioso)
    if (!networkState.online && isRestoringPlayerState) {
        console.log('[loadVideo] ðŸ”‡ Offline durante restore - nÃ£o mostrando toast (serÃ¡ retry quando reconectar)');
        return;  // Silencioso durante restore
    }

    clearYouTubeErrorOverlay();
    pendingCueVideoId = video.id;
    console.debug('[YouTube] Solicitação de vídeo pendente', {
        videoId: video.id,
        ytPlayerInitialized,
        ytReady: player.ytReady
    });

    if (ytPlayer && player.ytReady && typeof ytPlayer.cueVideoById === 'function') {
        MediaBridge.attachPlayer(ytPlayer);
        if (!player.shouldPlayOnReady && player.isPlaying &&
            typeof ytPlayer.pauseVideo === 'function') {
            ytPlayer.pauseVideo();
        }
        ytPlayer.cueVideoById(video.id);
        pendingCueVideoId = null;
        // playVideo() serÃ¡ chamado pelo handler CUED em onPlayerStateChange quando shouldPlayOnReady for true
    } else if (window.YT && window.YT.Player && !ytPlayerInitialized) {
        onYouTubeIframeAPIReady('load-video');
    } else if (window.YT && window.YT.Player && ytPlayer && !getYouTubePlayerIframe()) {
        // âš ï¸ GUARDBRAIL WEBVIEW: Se ytPlayer existe mas o iframe desapareceu do DOM
        // (isso acontece quando WebView retoma e recria o HTML)
        // Resetar flag para permitir recriaÃ§Ã£o
        console.log('[loadVideo] ðŸ”„ Detectado DOM recriado (WebView retomando) - resetando player...');
        ytPlayerInitialized = false;
        ytPlayer = null;
        onYouTubeIframeAPIReady('load-video-recovery');
    }

    updateCurrentVideoDisplay();
    // Sincronizar estado favorito atual
    syncFavoriteState(video);
    
    // Sincronizar o estado de mÃ­dia com MediaBridge
    MediaBridge.setCurrentTrack({
        id: video.id,
        title: video.title || 'SanPlayer',
        artist: video.artist || 'Desconhecido'
    });
    
    // Persist current state
    saveCurrentState();
    
    // ðŸ’¾ NEW: Salvar vÃ­deo/contexto no localStorage quando muda de mÃºsica
    persistPlayerState();
}

let lastYouTubePlayerSize = null;
let youtubePlayerSizeTimeout = null;
let youtubePlayerResizeObserver = null;

function getYouTubePlayerSize() {
    const playerElement = document.getElementById('player');
    if (!playerElement) return null;

    const rect = playerElement.getBoundingClientRect();
    const width = Math.round(rect.width);
    const height = Math.round(rect.height);

    return width > 0 && height > 0 ? { width, height } : null;
}

function syncYouTubePlayerSize() {
    if (!ytPlayer || typeof ytPlayer.setSize !== 'function') return;

    const size = getYouTubePlayerSize();
    if (!size ||
        (lastYouTubePlayerSize &&
            lastYouTubePlayerSize.width === size.width &&
            lastYouTubePlayerSize.height === size.height)) {
        return;
    }

    ytPlayer.setSize(size.width, size.height);
    lastYouTubePlayerSize = size;
}

function scheduleYouTubePlayerSizeSync() {
    clearTimeout(youtubePlayerSizeTimeout);
    youtubePlayerSizeTimeout = setTimeout(() => {
        youtubePlayerSizeTimeout = null;
        syncYouTubePlayerSize();
    }, 100);
}

function observeYouTubePlayerSize() {
    if (youtubePlayerResizeObserver) {
        youtubePlayerResizeObserver.disconnect();
        youtubePlayerResizeObserver = null;
    }

    const playerElement = document.getElementById('player');
    if (!playerElement || typeof ResizeObserver === 'undefined') return;

    youtubePlayerResizeObserver = new ResizeObserver(scheduleYouTubePlayerSizeSync);
    youtubePlayerResizeObserver.observe(playerElement);
}

window.addEventListener('resize', scheduleYouTubePlayerSizeSync);

function getYouTubePlayerIframe() {
    const playerElement = document.getElementById('player');
    if (!playerElement) return null;

    return playerElement.tagName === 'IFRAME'
        ? playerElement
        : playerElement.querySelector('iframe');
}

function onYouTubeIframeAPIReady(requestOrigin = 'unknown') {
    if (ytPlayerInitialized) return;
    
    // Verificar se a API do YouTube estÃ¡ disponÃ­vel
    if (!window.YT || !window.YT.Player) {
        console.warn('YouTube API ainda nÃ£o estÃ¡ carregada. Tentando novamente...');
        if (!youtubeApiRetryTimer) {
            youtubeApiRetryTimer = setTimeout(() => {
                youtubeApiRetryTimer = null;
                onYouTubeIframeAPIReady(requestOrigin);
            }, 500);
        }
        return;
    }
    
    if (youtubeApiRetryTimer) {
        clearTimeout(youtubeApiRetryTimer);
        youtubeApiRetryTimer = null;
    }

    ytPlayerInitialized = true;
    lastYouTubePlayerSize = null;
    if (youtubePlayerResizeObserver) {
        youtubePlayerResizeObserver.disconnect();
        youtubePlayerResizeObserver = null;
    }

    try {
        const playerSize = getYouTubePlayerSize() || { width: 640, height: 390 };
        const playerInstance = new YT.Player('player', {
            height: playerSize.height,
            width: playerSize.width,
            videoId: pendingCueVideoId ||
                player.currentPlaylist?.videos?.[player.currentVideoIndex]?.id ||
                '',
            playerVars: {
                cc_load_policy: 0,
                autoplay: 0,
                controls: 0,
                rel: 0,
                modestbranding: 1,
                enablejsapi: 1,
                origin: window.location.origin,  
            },
            events: {
                onReady: onPlayerReady,
                onStateChange: onPlayerStateChange,
                onError: onPlayerError,
            }
        });
        ytPlayer = playerInstance;
        youtubePlayerInstanceSequence += 1;
        activeYouTubePlayerInstanceId = youtubePlayerInstanceSequence;
        youtubePlayerInstanceIds.set(playerInstance, activeYouTubePlayerInstanceId);
        youtubeFirstDurationLogged = false;
        console.debug('[YouTube] YT.Player criado', {
            instanceId: activeYouTubePlayerInstanceId,
            requestOrigin,
            videoId: pendingCueVideoId || player.currentPlaylist?.videos?.[player.currentVideoIndex]?.id || ''
        });
    } catch (error) {
        ytPlayerInitialized = false;
        ytPlayer = null;
        console.error('[YouTube] Falha ao criar o player:', error);
    }
}

window.onYouTubeIframeAPIReady = onYouTubeIframeAPIReady;

function clearYouTubeErrorOverlay() {
    const playerElement = document.getElementById('player');
    const errorOverlay = document.getElementById('youtube-error-overlay');

    playerElement?.classList.remove('youtube-error-active');
    errorOverlay?.classList.remove('is-visible');
    errorOverlay?.setAttribute('aria-hidden', 'true');
}

function showYouTubeErrorOverlay() {
    const playerElement = document.getElementById('player');
    const errorOverlay = document.getElementById('youtube-error-overlay');

    if (!playerElement || !errorOverlay) return;

    playerElement.classList.add('youtube-error-active');
    errorOverlay.classList.add('is-visible');
    errorOverlay.setAttribute('aria-hidden', 'false');
}

function onPlayerError(event) {
    const errorCode = Number(event?.data);
    if (errorCode !== 101 && errorCode !== 150) return;

    showYouTubeErrorOverlay();
    player.isPlaying = false;
    updatePlayPauseButton();
    updateProgressBar();
    updatePlayingIndicatorAnimationState();
    MediaBridge.setPlaybackState(false);
}

function blockCaptions(playerInstance) {
    if (!playerInstance) return;

    try {
        if (typeof playerInstance.unloadModule === 'function') {
            playerInstance.unloadModule('captions');
        }
        if (typeof playerInstance.setOption === 'function') {
            playerInstance.setOption('captions', 'track', {});
        }
    } catch (error) {
        console.warn('[YouTube] NÃ£o foi possÃ­vel bloquear legendas:', error);
    }
}

function onPlayerReady(event) {
    const readyPlayer = event?.target;
    if (!readyPlayer ||
        typeof readyPlayer.cueVideoById !== 'function' ||
        typeof readyPlayer.playVideo !== 'function' ||
        typeof readyPlayer.pauseVideo !== 'function') {
        console.warn('[YouTube] onPlayerReady recebeu uma instÃ¢ncia incompleta');
        return;
    }

    const readyInstanceId = youtubePlayerInstanceIds.get(readyPlayer);
    if (activeYouTubePlayerInstanceId !== null &&
        readyInstanceId !== activeYouTubePlayerInstanceId) {
        console.warn('[YouTube] Ignorando onReady de instância antiga', {
            readyInstanceId,
            activeYouTubePlayerInstanceId
        });
        return;
    }

    ytPlayer = readyPlayer;
    player.ytReady = true;
    MediaBridge.attachPlayer(ytPlayer);
    // DIAGNOSTICO: blockCaptions desabilitado temporariamente
    // blockCaptions(readyPlayer);
    syncYouTubePlayerSize();
    observeYouTubePlayerSize();

    // ðŸ”¥ REAPLICAR O VÃDEO CORRETO
    const videoIdToCue = pendingCueVideoId ||
        (player.currentPlaylist ? player.currentPlaylist.videos[player.currentVideoIndex]?.id : null);

    console.debug('[YouTube] onReady', {
        instanceId: readyInstanceId,
        pendingCueVideoId,
        videoIdToCue
    });

    if (videoIdToCue) {
        ytPlayer.cueVideoById(videoIdToCue);
        pendingCueVideoId = null;
    } else if (player.currentPlaylist) {
        const video = player.currentPlaylist.videos[player.currentVideoIndex];
        if (video) {
            ytPlayer.cueVideoById(video.id);
        }
    }

    if (updateProgressInterval) {
        clearInterval(updateProgressInterval);
    }

    updateProgressInterval = setInterval(() => {
        if (!ytPlayer || !player.ytReady) return;

        if (typeof ytPlayer.getDuration !== 'function' ||
            typeof ytPlayer.getCurrentTime !== 'function') return;

        const duration = ytPlayer.getDuration();
        const currentTime = ytPlayer.getCurrentTime();

        if (!youtubeFirstDurationLogged && duration > 0) {
            youtubeFirstDurationLogged = true;
            console.debug('[YouTube] Primeira duração válida', {
                instanceId: activeYouTubePlayerInstanceId,
                duration,
                currentTime
            });
        }

        player.currentDuration = duration;
        player.currentTime = currentTime;

        updateProgressBar();
        updatePlaylistDurations();
        MediaBridge.updateProgress(currentTime, duration);
        
        // ðŸ’¾ NEW: PersistÃªncia throttled - salvar estado a cada 3s
        const now = Date.now();
        if (now - lastPersistTime > PERSIST_THROTTLE_MS) {
            persistPlayerState();
            lastPersistTime = now;
        }
    }, 250);

    safeRender();
}

function updatePlaylistDurations() {
    if (!player.currentPlaylist) return;
    
    player.currentPlaylist.videos.forEach((video, index) => {
        const durationElement = document.getElementById(`duration-${index}`);
        // Apenas o vÃ­deo atual pode ter sua duraÃ§Ã£o obtida da API Iframe
        // Outros vÃ­deos permanecerÃ£o como '-' (limitaÃ§Ã£o da API do YouTube)
        if (durationElement && index === player.currentVideoIndex) {
            if (player.ytReady && ytPlayer) {
                const duration = typeof ytPlayer.getDuration === 'function'
                    ? ytPlayer.getDuration()
                    : 0;
                if (duration > 0) {
                    durationElement.textContent = formatTime(duration);
                }
            }
        }
    });
}

function onPlayerStateChange(event) {
    // ðŸ”’ CONGELADO: Handler CRÃTICO dos eventos do YouTube player
    // âš ï¸ ESTE Ã‰ O ÃšNICO LUGAR onde player.isPlaying deve ser atualizado
    // pelos eventos do YouTube (PLAYING, PAUSED, ENDED, CUED)
    //
    // NUNCA manipule player.isPlaying fora daqui EXCETO em playerPause()
    // que atualiza imediatamente porque Ã© sempre seguro pausar.
    //
    // Fluxo de sincronizaÃ§Ã£o:
    // YouTube emite evento â†’ onPlayerStateChange() â†’ atualiza player.isPlaying
    //                                              â†’ updatePlayPauseButton() â†’ UI reflete estado
    //
    // Se remover ou alterar este handler, QUEBRARÃ TUDO:
    // - BotÃ£o ficarÃ¡ dessincronizado
    // - Estado nÃ£o refletirÃ¡ vÃ­deo real
    // - Links compartilhados falharÃ£o
    // =================================================================
    
    const state = event?.data;
    const eventPlayer = event?.target;
    const hasPlayerMethods = (candidate) =>
        candidate &&
        typeof candidate.cueVideoById === 'function' &&
        typeof candidate.playVideo === 'function' &&
        typeof candidate.pauseVideo === 'function';

    const eventInstanceId = youtubePlayerInstanceIds.get(eventPlayer);
    if (activeYouTubePlayerInstanceId !== null &&
        eventInstanceId !== activeYouTubePlayerInstanceId) {
        console.debug('[YouTube] Ignorando estado de instância antiga', {
            eventInstanceId,
            activeYouTubePlayerInstanceId,
            state
        });
        return;
    }

    if (hasPlayerMethods(eventPlayer) && eventPlayer !== ytPlayer) {
        ytPlayer = eventPlayer;
        player.ytReady = true;
    }

    const statePlayer = hasPlayerMethods(ytPlayer) ? ytPlayer : null;
    if (!statePlayer) {
        console.warn('[YouTube] Ignorando evento: instÃ¢ncia do player nÃ£o estÃ¡ vÃ¡lida');
        return;
    }

    MediaBridge.attachPlayer(statePlayer);

    // YT.State: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
    if (state === YT.PlayerState.PLAYING) {
        // DIAGNOSTICO: reaplicacao de blockCaptions desabilitada temporariamente

        player.isPlaying = true;
        player.currentDuration = typeof statePlayer.getDuration === 'function'
            ? statePlayer.getDuration()
            : player.currentDuration || 0;
        player.currentTime = typeof statePlayer.getCurrentTime === 'function'
            ? statePlayer.getCurrentTime()
            : player.currentTime || 0;
        updatePlayPauseButton();
        updateProgressBar();
        updateActivePlaylistItem();
        updatePlayingIndicatorAnimationState();
        MediaBridge.setPlaybackState(true);
        MediaBridge.updateProgress(player.currentTime, player.currentDuration);
        // ðŸ’¾ NOTA: persistPlayerState() Ã© chamada pelo throttle em setInterval()
        // NÃƒO chamar aqui para evitar spam desnecessÃ¡rio
    } else if (state === YT.PlayerState.PAUSED) {
        player.isPlaying = false;
        player.currentTime = typeof statePlayer.getCurrentTime === 'function'
            ? statePlayer.getCurrentTime()
            : player.currentTime || 0;
        updatePlayPauseButton();
        updateProgressBar();
        updateActivePlaylistItem();
        updatePlayingIndicatorAnimationState();
        MediaBridge.setPlaybackState(false);
        MediaBridge.updateProgress(player.currentTime, player.currentDuration);
        // ðŸ’¾ NOTA: persistPlayerState() Ã© chamada pelo throttle em setInterval()
        // NÃƒO chamar aqui para evitar spam desnecessÃ¡rio
    } else if (state === YT.PlayerState.CUED) {
        player.isPlaying = false;
        updatePlayPauseButton();
        updateProgressBar();
        MediaBridge.setPlaybackState(false);

        // Player entrou em CUED apÃ³s cueVideoById()
        // ðŸ’¾ NEW: Se restaurando do localStorage, aplicar seek + auto-play
        if (player._restoreTime !== undefined && player._restoreTime > 0) {
            if (typeof statePlayer.seekTo === 'function') {
                statePlayer.seekTo(player._restoreTime);
            }
            console.log('[Restore] â±ï¸ Tempo restaurado:', player._restoreTime);
            player._restoreTime = undefined; // Limpar para nÃ£o repetir
        }
        
        // Se for restauraÃ§Ã£o com auto-play, fazer play agora
        if (player._restoreAutoPlay === true) {
            player.shouldPlayOnReady = true;
            console.log('[Restore] â–¶ï¸ Auto-play ativado');
            player._restoreAutoPlay = undefined; // Limpar
        }
        
        // Player entrou em CUED apÃ³s cueVideoById()
        // Se shouldPlayOnReady for true, Ã© o momento correto para chamar playVideo()
        if (player.shouldPlayOnReady && statePlayer && player.ytReady &&
            typeof statePlayer.playVideo === 'function') {
            MediaBridge.attachPlayer(statePlayer);
            MediaBridge.play();
            player.shouldPlayOnReady = false;
        }
    } else if (state === YT.PlayerState.BUFFERING) {
        MediaBridge.notifyBuffering();
    } else if (state === YT.PlayerState.ENDED) {
        player.isPlaying = false;
        updatePlayPauseButton();
        updateProgressBar();
        updatePlayingIndicatorAnimationState();
        MediaBridge.setPlaybackState(false);
        MediaBridge.notifyEnded();

        if (player.repeatMode === 2) {
            // Repetir a mÃºsica atual
            if (typeof statePlayer.seekTo === 'function') {
                statePlayer.seekTo(0);
            }
            if (typeof statePlayer.playVideo === 'function') {
                statePlayer.playVideo();
            }
        } else {
            // Tocar prÃ³ximo vÃ­deo automaticamente
            // nextVideo() setarÃ¡ shouldPlayOnReady = true
            // loadVideo() chamarÃ¡ cueVideoById()
            // Quando player entrar em CUED, onPlayerStateChange disparÃ¡ playVideo() pela flag
            nextVideo();
        }
    }
}

function playerPlay() {
    // ðŸ”’ CONGELADO: Comando para YouTube player iniciar playback
    // Sincronizar estado favorito atual
    // 
    // O estado DEVE ser alterado APENAS por onPlayerStateChange(PLAYING)
    // quando YouTube CONFIRMA que o vÃ­deo estÃ¡ tocando.
    // Isso garante sincronizaÃ§Ã£o entre UI e YouTube player.
    //
    // Fluxo correto:
    // 1. ytPlayer.playVideo() â† chamado aqui
    // 2. YouTube emite PLAYING event
    // 3. onPlayerStateChange() define player.isPlaying = true
    // 4. updatePlayPauseButton() renderiza "pause" icon
    //
    // Se mudar esse fluxo, o botÃ£o ficarÃ¡ DESSINCRONIZADO do vÃ­deo.
    // ================================================================
    
    if (player.ytReady && ytPlayer) {
        MediaBridge.attachPlayer(ytPlayer);
        MediaBridge.play();
    }
}

function playerPause() {
    // ðŸ”’ CONGELADO: Comando para pausar o YouTube player
    // Sincronizar estado favorito atual
    // 
    // DiferenÃ§a de playerPlay():
    // - playerPlay() espera confirmaÃ§Ã£o do YouTube (online)
    // - playerPause() atualiza state imediatamente porque Ã© sempre seguro pausar
    //
    // Fluxo:
    // 1. ytPlayer.pauseVideo() â† comando YouTube
    // 2. player.isPlaying = false â† atualiza state imediatamente
    // 3. updatePlayPauseButton() â† renderiza "play" icon
    //
    // Se remover qualquer uma dessas linhas, Ã© BUG GARANTIDO.
    // ================================================================
    
    if (player.ytReady && ytPlayer) {
        MediaBridge.attachPlayer(ytPlayer);
        MediaBridge.pause();
    }
    player.isPlaying = false;
    updatePlayPauseButton();
    updateProgressBar();
}


function updateCurrentVideoDisplay() {
    // âš ï¸ ValidaÃ§Ã£o defensiva: evitar erro se currentPlaylist ainda nÃ£o estÃ¡ pronto
    if (!player.currentPlaylist || !player.currentPlaylist.videos) {
        return;
    }
    
    const video = player.currentPlaylist.videos[player.currentVideoIndex];
    
    // Atualizar apenas os dados, sem recriar DOM
    const thumb = document.querySelector('.current-thumb');
    const title = document.querySelector('.c-title');
    const artist = document.querySelector('.c-artist');
    
    thumb.src = getArtistCoverUrl(video.artist);
    title.textContent = video.title;
    artist.textContent = video.artist;
    
    // Detectar se tÃ­tulo precisa de marquee apÃ³s renderizaÃ§Ã£o
    setTimeout(() => {
        checkIfTitleNeedsTruncation(title);
    }, 0);
}

// ============================================================================
// CONTROLES DO PLAYER
// ============================================================================

function playVideoByIndex(index) {
    console.log('[PlayVideoByIndex] INICIADO', {
        index,
        playlistName: player.currentPlaylist?.name,
        playlistLength: player.currentPlaylist?.videos.length
    });
    
    // âš ï¸ CRÃTICO: Validar que o Ã­ndice Ã© vÃ¡lido para a PLAYLIST ATUAL
    if (!player.currentPlaylist) {
        console.error('[PlayVideoByIndex] âŒ currentPlaylist Ã© null/undefined');
        return;
    }
    
    if (index < 0 || index >= player.currentPlaylist.videos.length) {
        console.error('[PlayVideoByIndex] âŒ Ãndice fora da lista', {
            index,
            playlistLength: player.currentPlaylist.videos.length,
            validRange: `0-${player.currentPlaylist.videos.length - 1}`
        });
        return;
    }
    
    player.currentVideoIndex = index;
    const video = player.currentPlaylist.videos[player.currentVideoIndex];
    
    // ðŸ”’ GARANTIR: MÃºsica nÃ£o toca automÃ¡ticamente ao clicar em item
    // UsuÃ¡rio decide quando clica em play/pause
    player.shouldPlayOnReady = false;
    
    console.log('[PlayVideoByIndex] Carregando vÃ­deo', {
        videoIndex: index,
        videoTitle: video.title,
        videoArtist: video.artist
    });
    
    loadVideo(video);
    updateActivePlaylistItem();
    
    console.log('[PlayVideoByIndex] âœ… Completo');
}

/**
 * âœ¨ NOVO: Toca um vÃ­deo passando o OBJETO direto (nÃ£o Ã­ndice)
 * 
 * Funciona MESMO quando a sidebar estÃ¡ exibindo artista/favoritos
 * porque nÃ£o depende de Ã­ndice na playlist atual
 * 
 * @param {Object} video - {id, title, artist, ...}
 */
function playVideo(video) {
    if (!video || !video.id) {
        console.warn('[PlayVideo] âŒ VÃ­deo invÃ¡lido ou sem ID');
        return;
    }

    // ðŸ“¶ Feedback Offline do Player
    if (!navigator.onLine && (!window.Android || !window.Android.isOnline())) {
        showFeedbackModal('Sem conexÃ£o para reproduzir este conteÃºdo.');
        console.warn('[PlayVideo] ðŸ“¶ Bloqueado: Sem conexÃ£o');

        // Ainda assim, atualizamos a UI para mostrar que o usuÃ¡rio SELECIONOU o item
        const videos = getCurrentViewVideos();
        player.currentVideoIndex = videos.findIndex(v => v.id === video.id);
        updateActivePlaylistItem();
        updateCurrentVideoDisplay();

        // Sinalizamos que queremos tocar quando a rede voltar
        player.shouldPlayOnReady = true;
        return;
    }
    
    console.log('[PlayVideo] INICIADO', {
        videoId: video.id,
        videoTitle: video.title,
        videoArtist: video.artist
    });
    
    // ðŸ”’ REFATORADO: Usar getCurrentViewVideos() como fonte Ãºnica
    // Encapsula toda a lÃ³gica de "qual view o usuÃ¡rio estÃ¡ vendo"
    const videos = getCurrentViewVideos();
    
    if (videos.length === 0) {
        console.error('[PlayVideo] âŒ Nenhum vÃ­deo disponÃ­vel na view atual');
        return;
    }
    
    // Garantir que player.currentPlaylist aponta para a lista correta
    const viewName = navigationContext.currentView?.data?.name || player.currentPlaylist?.name || 'Custom';
    player.currentPlaylist = {
        name: viewName,
        videos: videos
    };
    
    // ðŸ”’ GUARDRAIL: Modificando estado crÃ­tico (currentVideoIndex)
    // âš ï¸ REGRA: ApÃ³s alterar currentVideoIndex, SEMPRE chamar updateActivePlaylistItem()
    player.currentVideoIndex = videos.findIndex(v => v.id === video.id);
    
    if (player.currentVideoIndex === -1) {
        console.warn('[PlayVideo] âš ï¸ VÃ­deo nÃ£o encontrado na visualizaÃ§Ã£o atual', {
            videoId: video.id,
            playlistLength: player.currentPlaylist.videos.length
        });
        // Fallback: usar o video que foi passado mesmo assim
        player.currentVideoIndex = 0;
    }
    
    console.log('[PlayVideo] Ãndice encontrado:', player.currentVideoIndex);
    
    // ðŸ”’ GARANTIR: NÃƒO toca automÃ¡ticamente ao clicar
    // UsuÃ¡rio vai clicar em play/pause para controlar
    player.shouldPlayOnReady = false;
    
    loadVideo(video);
    updateActivePlaylistItem();
    
    console.log('[PlayVideo] âœ… Completo');
}

function updateActivePlaylistItem() {
    const cTitle = document.querySelector('.current-details .c-title');
    if (!cTitle) return;

    // Detectar se o texto transborda
    checkIfTitleNeedsTruncation(cTitle);
    
    // Atualizar indicador visual de "tocando agora"
    updatePlayingNowIndicator();
}

/**
 * ðŸ”’ REFATORADO: Agora usa getCurrentPlayingVideo() como fonte Ãºnica de verdade
 * 
 * Atualiza o indicador visual de "tocando agora" no item conrreto
 * - Encontra sempre pelo YouTube ID (Ãºnico e imutÃ¡vel)
 * - Funciona em qualquer view (playlist, favoritos, artista, etc)
 * 
 * âš ï¸ PROTEGIDO: A lÃ³gica "qual vÃ­deo estÃ¡ tocando" estÃ¡ centralizada em getCurrentPlayingVideo()
 * NÃ£o duplicar lÃ³gica aqui!
 */
function updatePlayingNowIndicator() {
    // Remover indicador de todas as faixas
    const allIndicatorContainers = document.querySelectorAll('.indicator-container');
    allIndicatorContainers.forEach(container => {
        container.innerHTML = '';
        container.classList.remove('playing');
    });
    
    // ðŸ”’ FONTE ÃšNICA DE VERDADE: Obter vÃ­deo que estÃ¡ tocando
    const currentVideo = getCurrentPlayingVideo();
    if (!currentVideo || !currentVideo.id) {
        console.warn('[updatePlayingNowIndicator] âš ï¸ Nenhum vÃ­deo tocando');
        return;
    }
    
    // ðŸ” PROCURAR PELO YOUTUBE ID (Ãºnico e imutÃ¡vel)
    const activeItem = document.querySelector(
        `.playlist-item[data-video-id="${currentVideo.id}"]`
    );
    
    // Adicionar indicador ao item ativo APENAS se encontrado
    if (activeItem) {
        const indicatorContainer = activeItem.querySelector('.indicator-container');
        if (indicatorContainer) {
            indicatorContainer.appendChild(createPlayingIndicator());
            // Usar classe 'playing' para controlar animation-play-state
            if (player.isPlaying) {
                indicatorContainer.classList.add('playing');
            }
        }
        
        console.log('[updatePlayingNowIndicator] âœ… Indicador atualizado', {
            videoId: currentVideo.id,
            videoTitle: currentVideo.title,
            viewMode: player.viewingFavorites ? 'favoritos' : (navigationContext.currentView?.type || 'playlist')
        });
    } else {
        // ï¿½ SILENCIOSO: Item nÃ£o encontrado (normal quando vÃ­deo estÃ¡ em view diferente)
        // NÃ£o logar para evitar spam no console quando navegando entre views
    }
}

/**
 * ðŸ”’ REFATORADO: Agora usa getCurrentPlayingVideo() como fonte Ãºnica de verdade
 * 
 * Atualiza estado de pausa/reproduÃ§Ã£o (animaÃ§Ã£o) do indicador
 * Chamado quando player muda entre PLAYING e PAUSED
 * 
 * âš ï¸ PROTEGIDO: A lÃ³gica "qual vÃ­deo estÃ¡ tocando" estÃ¡ centralizada.
 * NÃ£o duplicar a lÃ³gica de descoberta aqui!
 */
function updatePlayingIndicatorAnimationState() {
    // ðŸ”’ FONTE ÃšNICA DE VERDADE: Obter vÃ­deo que estÃ¡ tocando
    const currentVideo = getCurrentPlayingVideo();
    if (!currentVideo || !currentVideo.id) {
        console.warn('[updatePlayingIndicatorAnimationState] âš ï¸ Nenhum vÃ­deo tocando');
        return;
    }
    
    // Apenas atualizar animaÃ§Ã£o se encontrou o indicador (baseado em video ID)
    const indicatorContainer = document.querySelector(
        `.playlist-item[data-video-id="${currentVideo.id}"] .indicator-container`
    );
    
    if (indicatorContainer) {
        if (player.isPlaying) {
            indicatorContainer.classList.add('playing');
        } else {
            indicatorContainer.classList.remove('playing');
        }
        
        console.log('[updatePlayingIndicatorAnimationState] âœ… AnimaÃ§Ã£o sincronizada', {
            videoId: currentVideo.id,
            videoTitle: currentVideo.title,
            isPlaying: player.isPlaying
        });
    } else {
        return;
    }
}

function checkIfTitleNeedsTruncation(element) {
    if (!element) return;
    
    // Se nÃ£o estiver tocando, remove marquee
    if (!player.isPlaying) {
        element.classList.remove('marquee');
        delete element.dataset.truncationChecked;
        return;
    }

    // Evita reflow desnecessÃ¡rio se jÃ¡ foi verificado
    if (element.dataset.truncationChecked === 'true') return;

    // ForÃ§a layout para calcular corretamente
    const scrollWidth = element.scrollWidth;
    const clientWidth = element.clientWidth;

    // Se o texto transborda, ativa marquee
    const needsScroll = scrollWidth > clientWidth + 5;
    element.classList.toggle('marquee', needsScroll);
    element.dataset.truncationChecked = 'true';
}

function togglePlayPause() {
    // ðŸ”’ CONGELADO: FunÃ§Ã£o crÃ­tica que sincroniza UI com YouTube player
    // âš ï¸ NÃƒO MODIFIQUE O COMPORTAMENTO
    // 
    // Essa Ã© a ÃšNICA funÃ§Ã£o que deve responder ao clique do botÃ£o play/pause.
    // Ela garante:
    // 1. SincronizaÃ§Ã£o com YouTube player (playerPlay/playerPause)
    // 2. AtualizaÃ§Ã£o correta de player.isPlaying
    // 3. RenderizaÃ§Ã£o do Ã­cone (updatePlayPauseButton)
    // 
    // Se remover ou alterar, QUEBRARÃ:
    // - Estado do botÃ£o play/pause
    // - SincronizaÃ§Ã£o entre UI e vÃ­deo
    // - PersistÃªncia de estado
    // ================================================================
    
    if (player.isPlaying) {
        playerPause();
    } else {
        playerPlay();
    }
}

function androidPlay() {
    if (!player.isPlaying) {
        playerPlay();
    }
}

function androidPause() {
    if (player.isPlaying) {
        playerPause();
    }
}

function androidNext() {
    nextVideo();
}

function androidPrevious() {
    previousVideo();
}

function androidSeekTo(seconds) {
    if (player.ytReady && ytPlayer && typeof ytPlayer.seekTo === 'function') {
        ytPlayer.seekTo(seconds);
        player.currentTime = seconds;
        updateProgressBar();
        MediaBridge.updateProgress(seconds, player.currentDuration);
    }
}

/* ==========================================================================
 @lock - SECURE COMPONENT
 DO NOT MODIFY: Fixed after cross-device testing (iOS/Android).
 Refactoring this block will break the responsiveness of the mobile-first PWA.
 ========================================================================== */
MediaBridge.registerRemoteControlHandlers({
    next: nextVideo,
    previous: previousVideo,
    play: playerPlay,
    pause: playerPause,
    seekTo: (seconds) => {
        if (player.ytReady && ytPlayer && typeof ytPlayer.seekTo === 'function') {
            ytPlayer.seekTo(seconds);
            player.currentTime = seconds;
            updateProgressBar();
            MediaBridge.updateProgress(seconds, player.currentDuration);
        }
    }
});

function nextVideo() {
    // ðŸ”’ CONGELADO: NavegaÃ§Ã£o para prÃ³ximo vÃ­deo
    // âš ï¸ NÃƒO MODIFIQUE O COMPORTAMENTO ou ordem das operaÃ§Ãµes
    //
    // CrÃ­tico para:
    // - Shuffle: randomizar prÃ³ximo vÃ­deo corretamente
    // - Normal: navegar sequencialmente com wrap-around
    // - Favoritos: sincronizar currentFavoriteId com currentVideoIndex
    // - Auto-play: sinalizar via shouldPlayOnReady para tocar automaticamente
    //
    // Ordem IMPORTANTE:
    // 1. Calcular nextVideoIndex (shuffle ou sequencial)
    // 2. Sinalizar shouldPlayOnReady = true
    // 3. Carregar vÃ­deo novo
    // 4. Atualizar UI (favoritos)
    //
    // Se mudar a ordem, QUEBRARÃ:
    // - Auto-play ao final da playlist/repeat
    // - SincronizaÃ§Ã£o de favoritos
    // - Estado persistence
    // =================================================================
    
    if (!player.currentPlaylist) return;
    
    if (player.isShuffle) {
        const randomIndex = Math.floor(Math.random() * player.currentPlaylist.videos.length);
        player.currentVideoIndex = randomIndex;
    } else {
        player.currentVideoIndex = (player.currentVideoIndex + 1) % player.currentPlaylist.videos.length;
    }
    
    // IMPORTANTE: Sinalizar que o prÃ³ximo vÃ­deo DEVE tocar
    player.shouldPlayOnReady = true;
    
    const video = player.currentPlaylist.videos[player.currentVideoIndex];
    loadVideo(video);
    updateActivePlaylistItem();
    
    // Se estiver em modo favoritos, atualizar o currentFavoriteId
    if (player.viewingFavorites && player.currentPlaylist.name === 'Favoritos') {
        const nextFavorite = player.favorites[player.currentVideoIndex];
        if (nextFavorite) {
            player.currentFavoriteId = nextFavorite.id;
        }
    }
}

function previousVideo() {
    // ðŸ”’ CONGELADO: NavegaÃ§Ã£o para vÃ­deo anterior
    // âš ï¸ NÃƒO MODIFIQUE O COMPORTAMENTO ou ordem das operaÃ§Ãµes
    //
    // Espelho de nextVideo() com:
    // - CÃ¡lculo inverso com wrap-around (volta ao final se estiver no inÃ­cio)
    // - Mesma sincronizaÃ§Ã£o de shouldPlayOnReady, favoritos, UI
    //
    // Se mudar a ordem ou lÃ³gica, QUEBRARÃ:
    // - NavegaÃ§Ã£o anterior (volta ao fim em vez de ir para anterior)
    // - SincronizaÃ§Ã£o de favoritos
    // - Estado persistence
    // =================================================================
    
    if (!player.currentPlaylist) return;
    
    player.currentVideoIndex = (player.currentVideoIndex - 1 + player.currentPlaylist.videos.length) % player.currentPlaylist.videos.length;
    
    // IMPORTANTE: Sinalizar que o vÃ­deo anterior DEVE tocar
    player.shouldPlayOnReady = true;
    
    const video = player.currentPlaylist.videos[player.currentVideoIndex];
    loadVideo(video);
    updateActivePlaylistItem();
    
    // Se estiver em modo favoritos, atualizar o currentFavoriteId
    if (player.viewingFavorites && player.currentPlaylist.name === 'Favoritos') {
        const prevFavorite = player.favorites[player.currentVideoIndex];
        if (prevFavorite) {
            player.currentFavoriteId = prevFavorite.id;
        }
    }
}

function toggleShuffle() {
    // ðŸ”’ CONGELADO: Toggle de modo shuffle
    // âš ï¸ NÃƒO MODIFIQUE A LÃ“GICA de randomizaÃ§Ã£o ou ordem
    //
    // CrÃ­tico para:
    // - player.isShuffle: flag que nextVideo() lÃª para randomizar
    // - player.playOrder: array de Ã­ndices (usado ou nÃ£o, mantÃ©m coerÃªncia)
    // - player.originalOrder: cÃ³pia da ordem original para restaurar
    //
    // Se mudar o algoritmo de shuffle:
    // - nextVideo() pode deixar de respeitar a ordem
    // - Favoritos podem ficar dessincronizados
    // - Estado puede ficar inconsistente
    // =================================================================
    
    player.isShuffle = !player.isShuffle;

    if (player.isShuffle) {
        player.playOrder = [...player.playOrder].sort(() => Math.random() - 0.5);
    } else {
        player.playOrder = [...player.originalOrder];
    }

    updateShuffleButton();
}

function toggleRepeat() {
    // ðŸ”’ CONGELADO: Ciclo de modos repeat (off â†’ one â†’ all â†’ off)
    // âš ï¸ NÃƒO MODIFIQUE A ORDEM dos modos ou a lÃ³gica
    //
    // Sincronizar estado favorito atual
    // 0 = sem repeat (toca atÃ© o fim da playlist)
    // 2 = repeat one (repete mÃºsica atual)
    // 1 = repeat all (volta ao inÃ­cio da playlist)
    //
    // Usado por onPlayerStateChange(ENDED) para decidir prÃ³xima aÃ§Ã£o:
    // - if (repeatMode === 2) â†’ seekTo(0) e playVideo()
    // - else â†’ nextVideo() (que vai para comeÃ§ar se for fim)
    //
    // Se mudar o ciclo:
    // - nextVideo()/previousVideo() podem ficar confusos
    // - Auto-play pode ficar incorreto
    // - PersistÃªncia pode salvar valores invÃ¡lidos
    // =================================================================
    
    // Primeiro clique: sempre repetir a mÃºsica atual (repeat_one)
    // Depois: repetir toda playlist (repeat)
    // Depois: desligar
    if (player.repeatMode === 0) {
        player.repeatMode = 2; // repeat one
    } else if (player.repeatMode === 2) {
        player.repeatMode = 1; // repeat all
    } else {
        player.repeatMode = 0; // off
    }
    updateRepeatButton();
}

function updatePlayPauseButton() {
    // ðŸ”’ CONGELADO: Este comportamento Ã© CRÃTICO e NÃƒO PODE MUDAR
    // O Ã­cone DEVE refletir EXATAMENTE o estado de player.isPlaying
    // 
    // DependÃªncias:
    // - player.isPlaying DEVE ser true APENAS quando YouTube estÃ¡ tocando
    // - player.isPlaying DEVE ser false na inicializaÃ§Ã£o (botÃ£o = play_arrow)
    // - Qualquer mudanÃ§a afeta: Links compartilhados, UI sync, persistÃªncia
    // 
    // Se vir bug aqui, NÃƒO MODIFIQUE esta funÃ§Ã£o.
    // Procure pelo local que estÃ¡ setando player.isPlaying incorretamente.
    // ================================================================
    
    const btn = document.querySelector('.btn-play-pause');
    const use = btn.querySelector('svg use');
    use.setAttribute('href', 
        player.isPlaying ? '/icons/package.svg#control-pause' : '/icons/package.svg#control-play'
    );
}

function updateRepeatButton() {
    const btn = document.querySelector('.block-controls button:nth-child(5)');
    const use = btn.querySelector('svg use');
    
    if (player.repeatMode === 0) {
        use.setAttribute('href', '/icons/package.svg#control-repeat');
        btn.classList.remove('repeat-one-active');
    } else if (player.repeatMode === 1) {
        use.setAttribute('href', '/icons/package.svg#control-repeat');
        btn.classList.remove('repeat-one-active');
    } else {
        use.setAttribute('href', '/icons/package.svg#control-repeat-one');
        btn.classList.add('repeat-one-active');
    }
}

function updateShuffleButton() {
    const btn = document.querySelector('.block-controls button:nth-child(1)');
    const use = btn.querySelector('svg use');
    
    if (player.isShuffle) {
        use.setAttribute('href', '/icons/package.svg#control-shuffle-active');
    } else {
        use.setAttribute('href', '/icons/package.svg#control-shuffle');
    }
}

// ============================================================================
// BARRA DE PROGRESSO
// ============================================================================

function updateProgressBar() {
    const liveDuration = ytPlayer && typeof ytPlayer.getDuration === 'function'
        ? ytPlayer.getDuration()
        : 0;
    const liveCurrent = ytPlayer && typeof ytPlayer.getCurrentTime === 'function'
        ? ytPlayer.getCurrentTime()
        : 0;
    const duration = liveDuration > 0 ? liveDuration : (player.currentDuration || 0);
    const progressBar = document.getElementById('progressBar');
    let current = liveDuration > 0 && typeof ytPlayer.getCurrentTime === 'function'
        ? liveCurrent
        : (player.currentTime || 0);

    if (duration > 0) player.currentDuration = duration;
    if (typeof ytPlayer.getCurrentTime === 'function') player.currentTime = current;

    let percentage = duration > 0 ? (current / duration) * 100 : 0;
    if (progressDragging && progressBar) {
        percentage = Number(progressBar.value) || 0;
        current = (duration * percentage) / 100;
    }

    if (progressBar) {
        // NÃ£o sobrescrever o valor enquanto o usuÃ¡rio estÃ¡ interagindo (arrastando)
        if (!progressDragging) {
            progressBar.value = Math.min(100, Math.max(0, percentage));
        }

        // Atualizar visual do preenchimento via variÃ¡vel CSS (sempre atualizar para refletir posiÃ§Ã£o)
        progressBar.style.setProperty('--progress-bar-fill', `${Math.min(100, Math.max(0, percentage))}% 3px`);

        // Mostrar preenchimento apenas enquanto a mÃºsica estiver tocando
        if (player.isPlaying && duration > 0) {
            progressBar.classList.add('active');
        } else {
            progressBar.classList.remove('active');
        }
    }

    const timeCurrentEl = document.getElementById('timeCurrent');
    const timeDurationEl = document.getElementById('timeDuration');
    if (timeCurrentEl) timeCurrentEl.textContent = formatTime(current);
    if (timeDurationEl) timeDurationEl.textContent = formatTime(duration);
}

function formatTime(seconds) {
    if (isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// ============================================================================
// FAVORITOS
// ============================================================================

/**
 * ðŸ”’ CENTRALIZADO: Atualiza Ã­cone de favorito de forma profissional
 * 
 * âœ… CORRIGE:
 * - Mismatch entre href moderno vs xlink:href legado
 * - Sempre usa caminho absoluto consistente
 * - Elimina duplicaÃ§Ã£o de lÃ³gica
 * 
 * @param {SVGUseElement} useElement - Elemento <use> do SVG
 * @param {Boolean} isFavorite - true = filled, false = outlined
 */
function setFavoriteIcon(useElement, isFavorite) {
    if (!useElement) return;
    
    const ICON_PATH = '/icons/package.svg';
    const iconId = isFavorite ? 'favorite-filled-case' : 'favorite-outlined-case';
    const href = `${ICON_PATH}#${iconId}`;
    
    // âœ… SEMPRE usar setAttribute (moderno) em vez de setAttributeNS (legado)
    useElement.setAttribute('href', href);
    
    // âœ… Remover xlink:href para evitar comportamento hÃ­brido em browsers antigos
    useElement.removeAttribute('xlink:href');
}

/**
 * Sistema de PartÃ­culas Nativo - ExplosÃ£o de CoraÃ§Ãµes ao Favoritar
 * MicrointeraÃ§Ã£o de app nativo (Samsung/One UI)
 * 
 * CaracterÃ­sticas:
 * - Cada partÃ­cula com variaÃ§Ã£o independente (Ã¢ngulo, distÃ¢ncia, escala, rotaÃ§Ã£o)
 * - Movimento natural com curva suave
 * - Stagger: 20-60ms de atraso entre partÃ­culas
 * - Transform-only: sem reflow, apenas transform + opacity
 * - DuraÃ§Ã£o: 600-900ms
 * - Cleanup automÃ¡tico ao fim da animaÃ§Ã£o
 * 
 * @param {HTMLElement} button - BotÃ£o de favoritar
 */
function createParticleExplosion(button) {
    if (!button) return;
    
    // Criar container para as partÃ­culas (posicionado relativo ao botÃ£o)
    const container = document.createElement('div');
    container.className = 'particle-container';
    button.classList.add('particle-container-parent');
    button.appendChild(container);
    
    // ConfiguraÃ§Ã£o de partÃ­culas
    const particleCount = 8 + Math.floor(Math.random() * 5); // 8-12 partÃ­culas
    const baseDelay = 0;
    const delayIncrement = 30 + Math.random() * 30; // 30-60ms stagger
    
    for (let i = 0; i < particleCount; i++) {
        // Criar partÃ­cula
        const particle = document.createElement('span');
        particle.className = 'heart-particle';
        particle.textContent = 'ðŸ’œ';
        
        // ===== VARIAÃ‡ÃƒO INDEPENDENTE POR PARTÃCULA =====
        
        // 1. Ã‚ngulo de dispersÃ£o (0-360Â°) com variaÃ§Ã£o aleatÃ³ria
        const baseAngle = (360 / particleCount) * i;
        const angleVariation = (Math.random() - 0.5) * 60; // Â±30Â°
        const angle = baseAngle + angleVariation;
        const angleRad = (angle * Math.PI) / 180;
        
        // 2. DistÃ¢ncia de dispersÃ£o aleatÃ³ria (60-140px)
        const distance = 60 + Math.random() * 80;
        
        // 3. Coordenadas finais via trigonometria
        const endX = Math.cos(angleRad) * distance;
        const endY = Math.sin(angleRad) * distance - 20; // Sobe naturalmente
        
        // 4. Escala inicial e final (variÃ¡vel)
        const scaleStart = 0.8 + Math.random() * 0.5; // 0.8-1.3
        const scaleEnd = 0.1 + Math.random() * 0.2; // 0.1-0.3
        
        // 5. RotaÃ§Ã£o aleatÃ³ria (0-360Â°)
        const rotation = Math.random() * 360;
        
        // 6. DuraÃ§Ã£o e delay (stagger)
        const duration = 600 + Math.random() * 300; // 600-900ms
        const delay = baseDelay + i * delayIncrement;
        
        // 7. Easing customizado para movimento natural
        const easing = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)'; // ease-out smooth
        
        // ===== CONFIGURAR VARIÃVEIS CSS =====
        particle.style.setProperty('--end-x', `${endX}px`);
        particle.style.setProperty('--end-y', `${endY}px`);
        particle.style.setProperty('--scale-start', scaleStart);
        particle.style.setProperty('--scale-end', scaleEnd);
        particle.style.setProperty('--rotation', `${rotation}deg`);
        particle.style.setProperty('--particle-duration', `${duration}ms`);
        particle.style.setProperty('--particle-delay', `${delay}ms`);
        particle.style.setProperty('--particle-timing', easing);
        
        // Adicionar ao container
        container.appendChild(particle);
        
        // ===== CLEANUP AUTOMÃTICO =====
        const handleAnimationEnd = () => {
            particle.removeEventListener('animationend', handleAnimationEnd);
            particle.remove();
            
            // Se foi a Ãºltima partÃ­cula, remover o container
            if (container.children.length === 0) {
                container.remove();
                button.classList.remove('particle-container-parent');
            }
        };
        
        particle.addEventListener('animationend', handleAnimationEnd, { once: true });
    }
}

/**
 * ðŸ”¥ ORIGINAL: BotÃ£o de favoritar dos controles (header)
 * 
 * Sincroniza:
 * - Estado visual do botÃ£o na UI
 * - Lista de favoritos
 * - Todos os items da sidebar (se exibida)
 */
function toggleFavorite(event) {
    if (!player.currentPlaylist) return;
    
    const video = player.currentPlaylist.videos[player.currentVideoIndex];
    if (!video || !video.id) {
        console.error('[Favoritos] VÃ­deo ou ID do vÃ­deo nÃ£o encontrado');
        return;
    }
    
    const button = document.getElementById('favButton');
    
    // ðŸ”¥ USAR video.id (YouTube ID) como identificador Ãºnico
    // Isso resolve o problema de duplicatas quando a track Ã© tocada de contextos diferentes
    const favoriteId = video.id;
    
    const index = player.favorites.findIndex(fav => fav.id === favoriteId);
    
    if (index > -1) {
        // âŒ Remover de favoritos
        console.log('[Favoritos] Removendo favorito:', favoriteId);
        player.favorites.splice(index, 1);
        
        if (button) {
            button.classList.remove('active');
            button.setAttribute('aria-pressed', 'false');
            const use = button.querySelector('svg use');
            setFavoriteIcon(use, false); // âœ… USAR FUNÃ‡ÃƒO CENTRALIZADA
        }
        
        // âœ¨ NOVO: Atualizar Ã­cone em TODOS os items da sidebar que mostram esta mÃºsica
        const sidebarItems = document.querySelectorAll(`.playlist-item[data-video-id="${favoriteId}"]`);
        sidebarItems.forEach(item => {
            const itemFavBtn = item.querySelector('.item-favorite-btn');
            const itemFavUse = itemFavBtn?.querySelector('svg use');
            setFavoriteIcon(itemFavUse, false); // âœ… USAR FUNÃ‡ÃƒO CENTRALIZADA
            if (itemFavBtn) {
                itemFavBtn.classList.remove('active');
            }
        });
        
        // Re-renderizar lista de favoritos (sempre, se estiver visualizando)
        if (player.viewingFavorites) {
            displayFavoritesList();
        }
    } else {
        // âœ… Adicionar aos favoritos
        // Validar duplicaÃ§Ã£o (profissional: nunca confiar em cliques mÃºltiplos)
        const alreadyExists = player.favorites.some(fav => fav.id === favoriteId);
        if (alreadyExists) {
            console.warn('[Favoritos] Item jÃ¡ estÃ¡ nos favoritos:', favoriteId);
            return;
        }
        
        console.log('[Favoritos] Adicionando favorito:', favoriteId);
        
        player.favorites.push({
            id: favoriteId,
            videoId: video.id,
            title: video.title,
            artist: video.artist || 'Desconhecido',
            video: video,
            playlist: player.currentPlaylist.name,
        });
        
        if (button) {
            button.classList.add('active');
            button.setAttribute('aria-pressed', 'true');
            const use = button.querySelector('svg use');
            setFavoriteIcon(use, true); // âœ… USAR FUNÃ‡ÃƒO CENTRALIZADA
            // Dispara explosÃ£o de partÃ­culas APENAS ao ADICIONAR
            createParticleExplosion(button);
        }
        
        // âœ¨ NOVO: Atualizar Ã­cone em TODOS os items da sidebar que mostram esta mÃºsica
        const sidebarItems = document.querySelectorAll(`.playlist-item[data-video-id="${favoriteId}"]`);
        sidebarItems.forEach(item => {
            const itemFavBtn = item.querySelector('.item-favorite-btn');
            const itemFavUse = itemFavBtn?.querySelector('svg use');
            setFavoriteIcon(itemFavUse, true); // âœ… USAR FUNÃ‡ÃƒO CENTRALIZADA
            if (itemFavBtn) {
                itemFavBtn.classList.add('active');
            }
        });
        
        // Re-renderizar lista de favoritos (sempre, se estiver visualizando)
        if (player.viewingFavorites) {
            displayFavoritesList();
        }
    }
    
    // Dispara animaÃ§Ã£o de pulse
    if (button) {
        button.classList.remove('pulse');
        // Force reflow para resetar a animaÃ§Ã£o
        void button.offsetWidth;
        button.classList.add('pulse');
    }
    
    saveFavorites();
    // âœ… REMOVER: updateFavoriteButton() causava SOBRESCRITA imediata
    // NÃ£o chamar syncFavoriteState() apÃ³s atualizar estado - jÃ¡ foi feito acima!
}

/**
 * ðŸ”¥ SINCRONIZAÃ‡ÃƒO PROFISSIONAL: Sempre derivar UI do estado real
 * Chamada sempre que carregar uma mÃºsica para sincronizar o botÃ£o com favoritos reais
 */
function syncFavoriteState(track) {
    if (!track || !track.id) {
        console.warn('[Favoritos] Track ou ID nÃ£o disponÃ­vel');
        return;
    }
    
    // Sincronizar estado favorito atual
    // Isso garante sincronizaÃ§Ã£o correta independente de onde a track foi tocada
    // (playlist, busca, favoritos, artista, etc.)
    const favoriteId = track.id;
    
    console.log('[Favoritos] Sincronizando estado para track:', favoriteId);
    
    const isFavorite = player.favorites.some(fav => fav.id === favoriteId);
    
    console.log('[Favoritos] Resultado da busca:', { favoriteId, isFavorite, totalFavoritos: player.favorites.length });
    
    // Atualizar UI baseado no estado real
    const button = document.getElementById('favButton');
    const use = button?.querySelector('svg use');
    
    // âœ… USAR FUNÃ‡ÃƒO CENTRALIZADA para evitar mismatch de atributos
    setFavoriteIcon(use, isFavorite);
    
    if (button) {
        button.classList.toggle('active', isFavorite);
        button.setAttribute('aria-pressed', isFavorite ? 'true' : 'false');
    }
}

function updateFavoriteButton() {
    const video = player.currentPlaylist?.videos[player.currentVideoIndex];
    if (!video) return;
    
    // Derivar UI do estado real de favoritos
    syncFavoriteState(video);
}

function saveFavorites() {
    localStorage.setItem('sanplayerFavorites', JSON.stringify(player.favorites));
}

function loadFavorites() {
    const saved = localStorage.getItem('sanplayerFavorites');
    if (saved) {
        player.favorites = JSON.parse(saved);
    }
}

function displayFavoritesList() {
    const container = document.querySelector('.playlist-aside');
    const itemsContainer = document.querySelector('.playlist-items');
    
    console.log('[Favorites] displayFavoritesList() CHAMADO');
    
    // ðŸ”’ GUARDRAIL: Modificando estado crÃ­tico (viewingFavorites + currentFavoriteId)
    // âš ï¸ REGRA: ApÃ³s alterar viewingFavorites ou currentFavoriteId, SEMPRE chamar updatePlayingNowIndicator()
    // âš ï¸ NÃƒO use lÃ³gica local aqui - use getCurrentPlayingVideo() para teste
    player.viewingFavorites = true;
    
    // Atualizar contexto: guardamos que visualizando favoritos mas preservamos contexto original
    // ðŸ§­ Usar setView() para centralizar a mudanÃ§a e registrar no histÃ³rico automaticamente
    setView({
        type: 'favorites',
        data: player.favorites
    });
    
    console.log('[Favorites] Contexto de navegaÃ§Ã£o atualizado e histÃ³rico registrado automaticamente');
    sidebarHistory.updateButtons();
    
    console.log('[Favorites] Contexto de navegaÃ§Ã£o atualizado', navigationContext);
    // Sincronizar estado favorito atual
    // Isso garante que o equalizer apareÃ§a no item correto
    if (player.currentPlaylist?.videos?.[player.currentVideoIndex]) {
        const currentVideo = player.currentPlaylist.videos[player.currentVideoIndex];
        const matchingFavorite = player.favorites.find(fav => fav.video.id === currentVideo.id);
        if (matchingFavorite) {
            player.currentFavoriteId = matchingFavorite.id;
        } else {
            // âœ… Se NÃƒO estÃ¡ nos favoritos, resetar para nÃ£o mostrar indicador
            player.currentFavoriteId = null;
        }
    }
    
    // Persist current state
    saveCurrentState();
    
    // Atualizar tÃ­tulo da seleÃ§Ã£o de favoritos
    const titlePl = container.querySelector('.title-pl');
    titlePl.textContent = `Favoritos (${player.favorites.length})`;
    
    // Limpar itens antigos
    itemsContainer.innerHTML = '';
    
    if (player.favorites.length === 0) {
        const emptyEl = document.createElement('div');
        emptyEl.className = 'empty-state';
        emptyEl.textContent = 'Nenhuma mÃºsica favoritada';
        itemsContainer.appendChild(emptyEl);
        return;
    }
    
    // Criar uma playlist virtual com todos os favoritos
    const favoritesPlaylist = {
        name: 'Favoritos',
        videos: player.favorites.map(fav => fav.video)
    };
    
    // Renderizar usando requestAnimationFrame para consistÃªncia com loadPlaylistVideos
    requestAnimationFrame(() => {
        itemsContainer.innerHTML = '';
        
        // Usar DocumentFragment para melhor performance
        const fragment = document.createDocumentFragment();
        
        player.favorites.forEach((favorite, index) => {
            const item = renderPlaylistItem(favorite.video, index);
            
            // tocar ao clicar no item (exceto no botÃ£o kebab)
            item.addEventListener('click', (e) => {
                const target = e.target;
                if (target.closest('.kebab-btn')) return;
                
                // Usar a playlist virtual de favoritos
                player.currentPlaylist = favoritesPlaylist;
                player.currentPlaylistIndex = -1;
                player.currentVideoIndex = index;
                player.currentFavoriteId = favorite.id;
                player.viewingFavorites = true;
                
                // Sinalizar que DEVE tocar
                player.shouldPlayOnReady = true;
                
                const targetVideo = favorite.video;
                loadVideo(targetVideo);
                updateActivePlaylistItem();
                updateFavoriteButton();
                
                // MantÃ©m a visualizaÃ§Ã£o de favoritos
                displayFavoritesList();
            });
            
            fragment.appendChild(item);
        });

        itemsContainer.appendChild(fragment);
        
        // Delegar eventos de kebab
        itemsContainer.querySelectorAll('.kebab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const idx = parseInt(btn.getAttribute('data-index'), 10);
                // Ajustar estado para playlist virtual antes de abrir o modal
                player.currentPlaylist = favoritesPlaylist;
                player.currentPlaylistIndex = -1;
                openItemOptionsModal(idx);
            });
        });
        
        // Sincronizar estado favorito atual
        updatePlayingNowIndicator();
    });
}

// ============================================================================
// COMPARTILHAR
// ============================================================================
// BUSCA
// ============================================================================

function setupMobileSearch() {
    const searchInput = document.getElementById('searchInput');
    const headerSearch = document.querySelector('.header-search');
    const btnSearchMobile = document.querySelector('.btn-search-mobile');
    const searchModal = document.getElementById('searchModal');
    const searchModalInput = document.getElementById('searchModalInput');
    let searchTimeout;
    
    // Mobile: abrir modal direto ao clicar no Ã­cone de busca (sem input isolado)
    if (btnSearchMobile) {
        btnSearchMobile.addEventListener('click', () => {
            openModal('searchModal', { focusSelector: '#searchModalInput' });
        });
    }
    
    // Fechar barra ao perder foco (se vazio)
    searchInput.addEventListener('blur', (e) => {
        if (window.innerWidth <= 1023 && e.target.value.trim().length === 0) {
            headerSearch.classList.remove('show-search');
        }
    });
    
    // Busca em tempo real: digitar qualquer coisa mostra resultados (no header)
    searchInput.addEventListener('input', (e) => {
        clearTimeout(searchTimeout);
        const query = e.target.value.trim();
        
        if (query.length === 0) {
            closeModalWithAnimation('searchModal');
            return;
        }
        
        searchTimeout = setTimeout(() => {
            searchMusics(query);
        }, 700);
    });
    
    // Busca dentro do modal (novo input)
    if (searchModalInput) {
        searchModalInput.addEventListener('input', (e) => {
            clearTimeout(searchTimeout);
            const query = e.target.value.trim();
            
            if (query.length === 0) {
                document.getElementById('searchResultsContainer').innerHTML = '';
                return;
            }
            
            searchTimeout = setTimeout(() => {
                searchMusics(query);
            }, 700);
        });
    }
    
    // Fechar barra ao selecionar um resultado (no mobile)
    if (searchModal) {
        searchModal.addEventListener('click', (e) => {
            const item = e.target.closest('.search-result-item');
            if (item && window.innerWidth <= 1023) {
                // Limpar pesquisa e fechar
                searchInput.value = '';
                closeModalWithAnimation('searchModal');
                headerSearch.classList.remove('show-search');
            }
        });
    }
}

async function searchMusics(query) {
    try {
        const results = [];
        const normalizedQuery = normalize(query);

        // Usar Ã­ndice prÃ©-processado em cache (MUITO mais rÃ¡pido)
        Object.keys(player.searchIndex).forEach(key => {
            const entry = player.searchIndex[key];
            
            // Buscar em tÃ­tulo e artista (jÃ¡ normalizados no Ã­ndice)
            if (
                entry.normalizedTitle.includes(normalizedQuery) ||
                entry.normalizedArtist.includes(normalizedQuery)
            ) {
                results.push({
                    video: entry.video,
                    playlistIndex: entry.playlistIndex,
                    videoIndex: entry.videoIndex,
                });
            }
        });

        // OTIMIZAÃ‡ÃƒO: Limitar a 30 resultados para evitar DOM bloqueado
        const limitedResults = results.slice(0, 30);
        displaySearchResults(limitedResults, query);
    } catch (error) {
        console.error('Erro ao buscar mÃºsicas:', error);
        displaySearchResults([], query);
    }
}

/**
 * ðŸš€ BUILD SEARCH INDEX - Construir Ã­ndice prÃ©-processado na inicializaÃ§Ã£o
 * 
 * RazÃ£o: Evita recarregar playlists + refazer normalizaÃ§Ãµes a cada busca
 * Resultado: 50-100x mais rÃ¡pido
 * 
 * Chamado uma vez em initApp() apÃ³s carregar playlist index
 */
async function buildSearchIndex() {
    try {
        if (player.playlistsIndex.length === 0) {
            await loadPlaylistsIndex();
        }

        player.searchIndex = {}; // Reset
        let searchKeyCounter = 0;

        // Iterar sobre todas as playlists
        for (const playlistMeta of player.playlistsIndex) {
            if (!playlistMeta.url) continue;
            
            const playlistIndex = player.playlistsIndex.indexOf(playlistMeta);
            const playlist = await loadPlaylistByUrl(playlistMeta.url);
            
            if (!playlist || !playlist.videos) continue;

            // Iterar sobre vÃ­deos e construir Ã­ndice
            playlist.videos.forEach((video, videoIndex) => {
                const searchKey = `${playlistIndex}_${videoIndex}_${searchKeyCounter++}`;
                
                player.searchIndex[searchKey] = {
                    video: video,
                    playlistIndex: playlistIndex,
                    videoIndex: videoIndex,
                    normalizedTitle: normalize(video.title),
                    normalizedArtist: normalize(video.artist),
                };
            });
        }

        console.log(`[Search] ðŸš€ Ãndice construÃ­do: ${Object.keys(player.searchIndex).length} vÃ­deos indexados`);
    } catch (error) {
        console.error('[Search] âŒ Erro ao construir Ã­ndice:', error);
        player.searchIndex = {};
    }
}

function displaySearchResults(results, query) {
    const container = document.getElementById('searchResultsContainer');
    const modal = document.getElementById('searchModal');
    const searchModalInput = document.getElementById('searchModalInput');
    const headerSearchInput = document.getElementById('searchInput');
    
    // Sincronizar inputs: copiar texto do header input para o modal input
    if (searchModalInput && headerSearchInput && headerSearchInput.value.trim() === query) {
        searchModalInput.value = query;
    }
    
    if (results.length === 0) {
        container.innerHTML = '';
        const noResultsDiv = document.createElement('div');
        noResultsDiv.className = 'no-results';
        noResultsDiv.textContent = 'Nenhuma mÃºsica encontrada';
        container.appendChild(noResultsDiv);
    } else {
        container.innerHTML = '';
        results.forEach((result, idx) => {
            const item = document.createElement('div');
            item.className = 'playlist-item';
            item.setAttribute('data-video-index', idx);
            item.setAttribute('data-video-id', result.video.id);
            
            // Thumbnail
            const img = document.createElement('img');
            img.src = getArtistCoverUrl(result.video.artist);
            img.alt = result.video.artist;
            img.className = 'thumb-mini';
            img.addEventListener('error', () => { 
                img.src = '/covers/artists/default.jpg';
            });
            
            // Info (tÃ­tulo + artista)
            const info = document.createElement('div');
            info.className = 'playlist-info';
            
            const titleEl = document.createElement('span');
            titleEl.className = 'm-title';
            titleEl.textContent = result.video.title;
            
            const artistEl = document.createElement('span');
            artistEl.className = 'm-artist';
            artistEl.textContent = result.video.artist;
            
            info.appendChild(titleEl);
            info.appendChild(artistEl);
            
            // Kebab button
            const kebabBtn = document.createElement('button');
            kebabBtn.className = 'kebab-btn';
            kebabBtn.setAttribute('title', 'OpÃ§Ãµes');
            kebabBtn.appendChild(createSvgIcon('more-vert-case'));
            kebabBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                // Abrir menu de opÃ§Ãµes
                openItemOptionsModal({
                    video: result.video,
                    playlistIndex: result.playlistIndex,
                    videoIndex: result.videoIndex
                });
            });
            
            // Montar item
            item.appendChild(img);
            item.appendChild(info);
            item.appendChild(kebabBtn);
            
            // Click handler para tocar
            item.addEventListener('click', async () => {
                try {
                    const playlistMeta = player.playlistsIndex[result.playlistIndex];
                    if (!playlistMeta?.url) return;
                    
                    const playlist = await loadPlaylistByUrl(playlistMeta.url);
                    if (!playlist) return;
                    
                    // ðŸ”¥ Setar TUDO corretamente ANTES de renderizar lista
                    player.currentPlaylist = playlist;
                    player.currentPlaylistIndex = result.playlistIndex;
                    player.currentVideoIndex = result.videoIndex;
                    player.shouldPlayOnReady = true;
                    player.viewingFavorites = false;
                    player.playOrder = [...Array(playlist.videos.length).keys()];
                    player.originalOrder = [...player.playOrder];
                    
                    // Sincronizar estado favorito atual
                    player.currentFavoriteId = undefined;
                    
                    // Renderizar lista com Ã­ndice correto jÃ¡ setado
                    updatePlaylistCardsInModal();
                    closePlaylistsModal();
                    loadPlaylistVideos();
                    
                    // Carregar o vÃ­deo correto
                    const video = player.currentPlaylist.videos[player.currentVideoIndex];
                    loadVideo(video);
                    updateActivePlaylistItem();
                    
                    // Persist current state
                    saveCurrentState();
                    
                    // Fechar modal de busca
                    closeModalWithAnimation('searchModal');
                } catch (error) {
                    console.error('Erro ao tocar mÃºsica da busca:', error);
                }
            });
            
            container.appendChild(item);
        });
    }
    
    // Usar openModal() para gerenciar scrim automaticamente
    openModal('searchModal', { focusSelector: '#searchModalInput' });
}

// ============================================================================
// SIDEBAR MOBILE
// ============================================================================

function setupSidbarMobile() {
    const headerSearch = document.querySelector('.header-search');
    const searchForm = headerSearch.querySelector('form');
    
    searchForm.querySelector('input').addEventListener('blur', (e) => {
        if (window.innerWidth <= 1023) {
            headerSearch.classList.remove('show-search');
        }
    });

    // Sidebar Mobile
    const btnHamburger = document.querySelector('.btn-hamburger');
    const sidebar = document.querySelector('.app-sidebar');
    const sidebarOverlay = document.querySelector('.sidebar-overlay');
    
    function isMobile() { return window.innerWidth <= 1023; }
    
    btnHamburger.addEventListener('click', function() {
        if (isMobile()) {
            sidebar.classList.add('show');
        }
    });
    
    sidebarOverlay.addEventListener('click', function() {
        if (isMobile()) {
            sidebar.classList.remove('show');
        }
    });
    
    sidebar.querySelectorAll('.sidebar-nav a').forEach(function(link) {
        link.addEventListener('click', function() {
            if (isMobile()) {
                sidebar.classList.remove('show');
            }
        });
    });
    
    document.addEventListener('mousedown', function(e) {
        if (isMobile() && sidebar.classList.contains('show')) {
            const sidebarContent = sidebar.querySelector('.sidebar-content');
            if (!sidebarContent.contains(e.target) && !btnHamburger.contains(e.target)) {
                sidebar.classList.remove('show');
            }
        }
    });
    
    window.addEventListener('resize', function() {
        if (!isMobile()) {
            sidebar.classList.remove('show');
        }
    });
}

// ============================================================================
// EVENT LISTENERS PRINCIPAIS
// ============================================================================

function setupEventListeners() {
    // ============================================================================
    // âš ï¸ AVISO GERAL: SeÃ§Ã£o de event listeners crÃ­ticos
    // ============================================================================
    // Os controles do player (play/pause, anterior, prÃ³ximo, shuffle, repeat)
    // tÃªm comportamentos CONGELADOS e PROTEGIDOS contra modificaÃ§Ãµes futuras.
    //
    // Procure pela seÃ§Ã£o "CONTROLES DO PLAYER - CONGELADO CONTRA MODIFICAÃ‡Ã•ES"
    // nesta funÃ§Ã£o para ver os comentÃ¡rios de proteÃ§Ã£o especÃ­ficos.
    //
    // â›” SE PRECISAR ADICIONAR UMA NOVA FUNCIONALIDADE:
    //    NÃƒO modifique os event listeners existentes
    //    CRIE novos listeners ou novos botÃµes ao invÃ©s disso
    // ============================================================================
    
    // Link Home na sidebar (navegaÃ§Ã£o SPA sem reload)
    const linkHome = document.getElementById('link-home');
    if (linkHome) {
        linkHome.addEventListener('click', (e) => {
            e.preventDefault();
            loadHome();
        });
    }

    // Modal de playlists
    document.getElementById('link-playlists').addEventListener('click', (e) => {
        e.preventDefault();
        openPlaylistsModal();
    });
    
    document.getElementById('playlistModal').addEventListener('click', (e) => {
        if (e.target === e.currentTarget) {
            closePlaylistsModal();
        }
    });
    
    // Modal de artistas
    document.getElementById('link-artistas').addEventListener('click', (e) => {
        e.preventDefault();
        openArtistsModal();
    });
    
    document.getElementById('artistsModal').addEventListener('click', (e) => {
        if (e.target === e.currentTarget) {
            closeArtistsModal();
        }
    });
    
    // Favoritos na sidebar
    const favoriteLink = document.getElementById('link-favoritos');
    if (favoriteLink) {
        favoriteLink.addEventListener('click', (e) => {
            e.preventDefault();
            displayFavoritesList();
        });
    }
    
    // ðŸ§­ NOVO: BotÃµes de navegaÃ§Ã£o da sidebar (Back/Forward)
    const sidebarBackBtn = document.getElementById('sidebarBackBtn');
    if (sidebarBackBtn) {
        sidebarBackBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            sidebarHistory.goBack();
        });
    }
    
    const sidebarForwardBtn = document.getElementById('sidebarForwardBtn');
    if (sidebarForwardBtn) {
        sidebarForwardBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            sidebarHistory.goForward();
        });
    }
    
    document.getElementById('searchModal').addEventListener('click', (e) => {
        if (e.target === e.currentTarget) {
            closeModalWithAnimation('searchModal');
        }
    });

    // ============================================================================
    // ðŸ” FILTRO DE BUSCA NOS MODAIS - Novo padrÃ£o de navegaÃ§Ã£o
    // ============================================================================
    // Listener para o input de busca do modal de Playlists
    const playlistSearchInput = document.getElementById('playlistSearchInput');
    if (playlistSearchInput) {
        playlistSearchInput.addEventListener('input', (e) => {
            filterPlaylistCards(e.target.value);
        });
        
        // Limpar filtro ao fechar o modal
        const playlistModal = document.getElementById('playlistModal');
        if (playlistModal) {
            playlistModal.addEventListener('auxClick', () => {
                playlistSearchInput.value = '';
            });
        }
    }
    
    // Listener para o input de busca do modal de Artistas
    const artistSearchInput = document.getElementById('artistSearchInput');
    if (artistSearchInput) {
        artistSearchInput.addEventListener('input', (e) => {
            filterArtistCards(e.target.value);
        });
        
        // Limpar filtro ao fechar o modal
        const artistsModal = document.getElementById('artistsModal');
        if (artistsModal) {
            artistsModal.addEventListener('auxClick', () => {
                artistSearchInput.value = '';
            });
        }
    }
    
    // ============================================================================
    // ðŸ”’ CONTROLES DO PLAYER - CONGELADO CONTRA MODIFICAÃ‡Ã•ES
    // ============================================================================
    // Sincronizar estado favorito atual
    // NÃƒO MODIFIQUE sob nenhuma circunstÃ¢ncia:
    // - btnPlayPause: deve refletir EXATAMENTE o estado de player.isPlaying
    // - btnPrevious/btnNext: comportamento de navegaÃ§Ã£o nÃ£o deve mudar
    // - btnShuffle/btnRepeat: estados visuais e lÃ³gica sÃ£o DEPENDENTES
    // 
    // Qualquer mudanÃ§a aqui pode QUEBRAR:
    // â†’ Estado de sincronizaÃ§Ã£o play/pause
    // â†’ NavegaÃ§Ã£o de playlist
    // â†’ PersistÃªncia de estado
    // â†’ Links compartilhados
    //
    // Se precisar adicionar funcionalidades: CRIE NOVOS BOTÃ•ES, nÃ£o modifique estes.
    // ============================================================================
    
    const controls = document.querySelector('.block-controls');
    const btnShuffle = controls.children[0];
    const btnPrevious = controls.children[1];
    const btnPlayPause = controls.children[2];
    const btnNext = controls.children[3];
    const btnRepeat = controls.children[4];
    
    // ðŸ”¥ ESTES LISTENERS SÃƒO CRÃTICOS - NÃƒO REMOVA
    btnShuffle.addEventListener('click', toggleShuffle);
    btnPrevious.addEventListener('click', previousVideo);
    btnPlayPause.addEventListener('click', togglePlayPause);  // Sincroniza com player.isPlaying
    btnNext.addEventListener('click', nextVideo);
    btnRepeat.addEventListener('click', toggleRepeat);
    
    // ðŸ”’ BARRA DE PROGRESSO - HITBOX EXPANDIDA PARA MOBILE (40px)
    // ============================================================================
    // Sincronizar estado favorito atual
    // mas os eventos seguem o padrÃ£o normal. A zona de toque agora Ã© ~40px,
    // facilitando cliques/toques no mobile sem alterar a aparÃªncia (barra continua 3px).
    // 
    // Eventos suportados:
    // - input: Dispara continuamente enquanto arrasta (progressDragging = true)
    // - change: Dispara ao soltar (progressDragging = false, executa seek)
    // - pointerdown/up/cancel: Captura robusta cross-browser (mouse, touch, pen)
    // 
    // â›” O QUE QUEBRARIA:
    // âŒ Remover event listeners
    // âŒ Remover progressBar.addEventListener (input/change/pointerdown/up)
    // âŒ Alterar logic de progressDragging
    // âŒ Remover onProgressChange call no pointerup
    // ============================================================================
    const progressBar = document.getElementById('progressBar');
    if (progressBar) {
        // Input contÃ­nuo (arrastar) e change (finalizar)
        progressBar.addEventListener('input', (e) => {
            progressDragging = true;
            onProgressInput(e);
        });
        progressBar.addEventListener('change', (e) => {
            // Commit do seek quando usuÃ¡rio solta
            progressDragging = false;
            onProgressChange(e);
        });

        // Pointer events para captura mais robusta (mouse/touch/pen)
        progressBar.addEventListener('pointerdown', (event) => {
            progressDragging = true;
            if (typeof progressBar.setPointerCapture === 'function') {
                progressBar.setPointerCapture(event.pointerId);
            }
        });

        const finishProgressInteraction = () => {
            if (!progressDragging) return;
            progressDragging = false;
            onProgressChange({ target: progressBar });
        };

        // pointerup no prÃ³prio controle
        progressBar.addEventListener('pointerup', finishProgressInteraction);
        progressBar.addEventListener('pointercancel', finishProgressInteraction);
        // Caso o usuÃ¡rio solte fora do controle
        document.addEventListener('pointerup', finishProgressInteraction);
        document.addEventListener('pointercancel', finishProgressInteraction);
    }

    // Criar playlist (sidebar)
    const createLink = document.getElementById('link-criar-playlist');
    if (createLink) {
        createLink.addEventListener('click', (e) => {
            e.preventDefault();
            openCreatePlaylistModal();
        });
    }

    const createForm = document.getElementById('createPlaylistForm');
    if (createForm) createForm.addEventListener('submit', submitCreatePlaylist);
    const cancelCreate = document.getElementById('cancelCreatePlaylist');
    if (cancelCreate) cancelCreate.addEventListener('click', closeCreatePlaylistModal);

    // User menu
    const userBtn = document.getElementById('userMenuButton');
    if (userBtn) userBtn.addEventListener('click', (e) => { e.stopPropagation(); openUserMenuModal(); });
    const userPlaylistsBtn = document.getElementById('userPlaylistsBtn');
    if (userPlaylistsBtn) userPlaylistsBtn.addEventListener('click', () => { closeUserMenuModal(); openUserPlaylistsModal(); });
    const userFavoritesBtn = document.getElementById('userFavoritesBtn');
    if (userFavoritesBtn) userFavoritesBtn.addEventListener('click', () => { closeUserMenuModal(); displayFavoritesList(); });
    
    // feedbackModal: fechar sem animaÃ§Ã£o (auto-close existente)
    const feedbackModal = document.getElementById('feedbackModal');
    if (feedbackModal) {
        // Scrim jÃ¡ fecharÃ¡ o modal ao clicar fora
    }

    // Detectar redimensionamento da janela para ajustar marquee
    let resizeTimeout;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimeout);
        resizeTimeout = setTimeout(() => {
            const cTitle = document.querySelector('.current-details .c-title');
            checkIfTitleNeedsTruncation(cTitle);
        }, 150);
    });

    // ============================================================================
    // ðŸŽ¬ BOTÃ•ES DO OVERLAY-LAYER-LEGENDAS (VÃ­deo em Preview)
    // ============================================================================
    // Listeners para os botÃµes que ficam sobre o vÃ­deo:
    // 1ï¸âƒ£ artist (ver artistas)
    // 2ï¸âƒ£ queue_music (adicionar Ã  playlist)
    // 3ï¸âƒ£ add (nova playlist)
    // 4ï¸âƒ£ share (compartilhar vÃ­deo em preview)
    // 5ï¸âƒ£ more_vert (opÃ§Ãµes do item)
    // ============================================================================
    const overlayLegendas = document.querySelector('.overlay-layer-legendas');
    const overlayLayer = document.querySelector('.overlay-layer');
    const landscapeControlsTrigger = document.querySelector('.landscape-controls-trigger');
    const landscapeMobile = window.matchMedia(LANDSCAPE_MOBILE_QUERY);
    if (overlayLayer) {
        overlayLayer.addEventListener('pointerdown', (event) => {
            if (!landscapeMobile.matches) return;
            event.preventDefault();
            event.stopPropagation();
            showLandscapeControls();
        });
    }

    if (landscapeControlsTrigger) {
        landscapeControlsTrigger.addEventListener('pointerdown', (event) => {
            event.preventDefault();
            event.stopPropagation();
            showLandscapeControls();
        });
        landscapeControlsTrigger.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            showLandscapeControls();
        });
    }

    if (overlayLegendas) {
        overlayLegendas.addEventListener('pointerdown', () => {
            if (landscapeMobile.matches) showLandscapeControls();
        });
    }

    const handleLandscapeMediaChange = (event) => {
        if (!event.matches) {
            hideLandscapeControls();
            closeLandscapeTrackPanel();
        }
    };
    if (typeof landscapeMobile.addEventListener === 'function') {
        landscapeMobile.addEventListener('change', handleLandscapeMediaChange);
    } else {
        landscapeMobile.addListener(handleLandscapeMediaChange);
    }

    window.addEventListener('orientationchange', hideLandscapeControls);
    window.addEventListener('orientationchange', closeLandscapeTrackPanel);

    const landscapeCatalogBackBtn = document.getElementById('landscapeCatalogBackBtn');
    if (landscapeCatalogBackBtn) {
        landscapeCatalogBackBtn.addEventListener('click', () => {
            if (navigationContext.currentView?.type === 'artist') {
                openArtistsModal();
            } else {
                openPlaylistsModal();
            }
        });
    }

    const landscapeTrackPanelCloseBtn = document.getElementById('landscapeTrackPanelCloseBtn');
    if (landscapeTrackPanelCloseBtn) {
        landscapeTrackPanelCloseBtn.addEventListener('click', () => closeLandscapeTrackPanel(true));
    }

    if (overlayLegendas) {
        const overlayArtistsBtn = document.getElementById('overlayArtistsBtn');
        const overlayPlaylistsBtn = document.getElementById('overlayPlaylistsBtn');
        const overlayCreatePlaylistBtn = document.getElementById('overlayCreatePlaylistBtn');
        const overlayShareBtn = document.getElementById('overlayShareBtn');
        const overlayOptionsBtn = document.getElementById('overlayOptionsBtn');

        // Ver artistas
        if (overlayArtistsBtn) {
            overlayArtistsBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                openArtistsModal();
            });
        }

        // Ver playlists (abre modal de playlists)
        if (overlayPlaylistsBtn) {
            overlayPlaylistsBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                openPlaylistsModal();
            });
        }

        // Criar nova playlist
        if (overlayCreatePlaylistBtn) {
            overlayCreatePlaylistBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                openCreatePlaylistModal();
            });
        }

        // Compartilhar vÃ­deo em preview
        if (overlayShareBtn) {
            overlayShareBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const currentVideo = getCurrentPlayingVideo();
                if (!currentVideo) return;
                handleShare(currentVideo);
            });
        }

        // OpÃ§Ãµes do item (mais_vert)
        if (overlayOptionsBtn) {
            overlayOptionsBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                
                // âœ… CORRETO: Usar APENAS o estado global - o vÃ­deo que estÃ¡ tocando
                const video = getCurrentPlayingVideo();
                if (!video) return;
                
                // Abrir modal com as opÃ§Ãµes do item que estÃ¡ tocando
                openItemOptionsModalFromPlayer(video);
            });
        }
    }
    
    // ðŸŽ¬ NOVO BOTÃƒO: FULLSCREEN
    // ============================================================================
    const btnFullscreen = document.getElementById('btnFullscreen');
    
    if (btnFullscreen) {
        btnFullscreen.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleFullscreen();
        });
    }
}

/**
 * ðŸŽ¬ FULLSCREEN TOGGLE
 * Controla entrada/saÃ­da de tela cheia via Fullscreen API
 * ESC sai automaticamente (controle nativo do browser)
 */
function toggleFullscreen() {
    const playerWrapper = document.querySelector('.player-embed');
    if (!playerWrapper) return;
    
    // Se NÃƒO estÃ¡ em fullscreen, entrar
    if (!document.fullscreenElement) {
        playerWrapper.requestFullscreen();
    } else {
        // Se ESTÃ em fullscreen, sair
        document.exitFullscreen();
    }
}

// Monitorar mudanÃ§as de fullscreen (ESC, sistema, etc)
document.addEventListener('fullscreenchange', () => {
    const isFullscreen = !!document.fullscreenElement;
    console.log('[Fullscreen] Estado:', isFullscreen ? 'ATIVO' : 'INATIVO');
});

function onProgressInput(event) {
    const progressBar = event.target;
    const value = Number(progressBar.value);
    const playerDuration = ytPlayer && typeof ytPlayer.getDuration === 'function'
        ? ytPlayer.getDuration()
        : 0;
    const duration = playerDuration > 0 ? playerDuration : (player.currentDuration || 0);
    if (playerDuration > 0) player.currentDuration = playerDuration;
    const seconds = (duration * value) / 100;
    // Mostrar tempo atual enquanto arrasta
    document.getElementById('timeCurrent').textContent = formatTime(seconds);
    player.currentTime = seconds;
    // Atualizar visual imediato do preenchimento
    progressBar.style.setProperty('--progress-bar-fill', `${Math.min(100, Math.max(0, value))}% 3px`);
    // Se possÃ­vel, seek em tempo real para maior fluidez (cauteloso)
    if (player.ytReady && ytPlayer && typeof ytPlayer.seekTo === 'function' && duration > 0) {
        ytPlayer.seekTo(seconds, true);
    }
}

function onProgressChange(event) {
    const value = Number(event.target.value);
    const playerDuration = ytPlayer && typeof ytPlayer.getDuration === 'function'
        ? ytPlayer.getDuration()
        : 0;
    const duration = playerDuration > 0 ? playerDuration : (player.currentDuration || 0);
    if (playerDuration > 0) player.currentDuration = playerDuration;
    const seconds = (duration * value) / 100;

    player.currentTime = seconds;
    if (player.ytReady && ytPlayer && typeof ytPlayer.seekTo === 'function' && duration > 0) {
        ytPlayer.seekTo(seconds, true);
    } else if (!player.ytReady || !ytPlayer) {
        console.warn('[Progress] NÃ£o foi possÃ­vel buscar: player do YouTube ainda nÃ£o estÃ¡ pronto');
    } else if (typeof ytPlayer.seekTo !== 'function') {
        console.warn('[Progress] NÃ£o foi possÃ­vel buscar: mÃ©todo seekTo indisponÃ­vel');
    } else if (duration <= 0) {
        console.warn('[Progress] NÃ£o foi possÃ­vel buscar: duraÃ§Ã£o do vÃ­deo ainda indisponÃ­vel');
    }
    updateProgressBar();
}
//download
function baixarAPK() {
  const link = document.createElement('a');
  link.href = '/apk/SanPlayer_v1.0.1.9.apk'; // URL ou caminho local do APK
  link.download = 'Instalador SanPlayer_v1.0.1.9';         // Nome que aparecerÃ¡ para o usuÃ¡rio
  link.click();
}

