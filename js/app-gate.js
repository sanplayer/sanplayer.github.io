const APK_VERSION = '1.0.3.23';
const APK_DOWNLOAD = {
    url: `/apk/SanPlayer_v${APK_VERSION}.apk`,
    filename: `SanPlayer_v${APK_VERSION}.apk`
};

function baixarAPK() {
    const link = document.createElement('a');
    link.href = APK_DOWNLOAD.url;
    link.download = APK_DOWNLOAD.filename;
    link.click();
}

(function() {
    const isApk = window.location.hash === '#apk-client' ||
                  window.location.search.includes('from=apk') ||
                  navigator.userAgent.includes('SanPlayerAPK');

    if (isApk) {
        if (window.location.hash === '#apk-client') {
            history.replaceState('', document.title, window.location.pathname + window.location.search);
        }
        console.log('[San Player] App Oficial detectado via hardware. Acesso liberado.');
    } else {
        document.documentElement.classList.add('gate-active');
        window.addEventListener('DOMContentLoaded', () => {
            const gateHTML = `
                <div id="sanplayer-gate">
                    <div class="gate-container">
                        <div class="gate-icon-wrapper">
                            <svg viewBox="0 0 512 512">
                                <defs>
                                    <linearGradient id="fire-grad-gate" x1="0%" y1="0%" x2="100%" y2="100%">
                                        <stop offset="0%" stop-color="#A238FF" />
                                        <stop offset="100%" stop-color="#A238FF" />
                                    </linearGradient>
                                </defs>
                                <path d="M481 274l0 8c-2,5 0,16 -13,34 -7,10 -15,13 -18,17 -9,9 -7,18 -6,27 1,18 -6,38 -19,50 -22,21 -41,16 -50,20 -16,5 -11,19 -33,37 -18,15 -45,18 -66,8 -6,-3 -11,-7 -19,-7 -8,0 -13,5 -19,7 -28,13 -57,4 -77,-19 -8,-10 -10,-22 -21,-26 -10,-3 -30,0 -50,-20 -8,-8 -15,-18 -18,-29 -6,-23 1,-30 -4,-41 -3,-6 -7,-9 -11,-12 -5,-4 -8,-7 -12,-12 -12,-14 -12,-31 -13,-33l0 -9c1,-3 1,-9 2,-13 3,-9 5,-13 10,-20 11,-16 4,-21 0,-35 -5,-18 -2,-40 10,-55 24,-30 40,-16 49,-35 2,-4 2,-8 3,-12 7,-29 32,-48 60,-47 14,0 18,4 25,5 18,3 18,-13 38,-23 14,-7 31,-9 46,-4 23,8 25,21 36,26 12,5 20,-4 38,-4 16,0 33,8 43,19 17,19 14,33 19,42 4,8 9,9 19,12 21,7 38,26 41,50 4,34 -18,39 -2,62 2,3 4,6 6,9 2,3 3,7 4,11 1,4 1,9 2,13zm-93 -21c-2,-7 -8,-12 -11,-16 -1,-2 -1,-2 -3,-3 -1,-1 -2,-2 -4,-4 -7,-8 -14,-13 -22,-20 -3,-2 -5,-4 -8,-6 -15,-10 -26,-18 -43,-27 -23,-13 -53,-26 -80,-32 -22,-5 -30,-5 -37,14 -16,47 -17,153 2,198 3,7 6,12 15,13 8,0 17,-2 24,-4 15,-4 28,-9 41,-14 13,-6 25,-12 37,-19 6,-3 12,-7 18,-10 12,-8 22,-15 33,-23 1,-1 2,-2 4,-3l8 -7c1,-1 2,-2 4,-3 4,-3 16,-16 20,-22 2,-3 4,-7 3,-11z"/>
                            </svg>
                        </div>

                <div class="glass-card">
                        <h1 class="gate-title">Instale o <span class="gradient-text">SanPlayer</span></h1>
                        <p class="gate-desc">Garanta o máximo de performance, reprodução em segundo plano ininterrupta e a melhor experiência de áudio. Baixe nosso app oficial.</p>
                        <button onclick="baixarAPK()" title="Baixar Instalador" class="gate-btn">
                            <span>Baixar Aplicativo Oficial</span>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="7 10 12 15 17 10"/>
            <line x1="12" y1="15" x2="12" y2="3"/>
          </svg>
                        </button>

                                  <div class="platform-badge">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M3 20.5v-17c0-.83.94-1.3 1.6-.8l14 8.5c.6.37.6 1.23 0 1.6l-14 8.5c-.66.5-1.6.03-1.6-.8z"/>
            </svg>
            <span>Disponível para Android</span>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85-.29-.15-.65-.06-.83.22l-1.88 3.24c-2.86-1.21-6.08-1.21-8.94 0L5.65 5.67c-.19-.28-.54-.37-.83-.22-.3.16-.42.54-.26.85l1.84 3.18C4.08 10.81 2.5 13.2 2.5 16h19c0-2.8-1.58-5.19-3.9-6.52zM8.5 13.5c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm7 0c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1z"/>
            </svg>
          </div>

                        <div><span class="gate-badge">Versão: v${APK_VERSION}</span></div>
                </div>

                    </div>
                </div>
            `;
            document.body.insertAdjacentHTML('afterbegin', gateHTML);

            if (window.SanPlayerApp && typeof window.SanPlayerApp.destroy === 'function') {
                window.SanPlayerApp.destroy();
            }
        });
    }
})();
