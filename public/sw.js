/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Service Worker — MeuTreino Pro
 * Estratégia de Cache: Stale-While-Revalidate para Assets Principais e App Shell Offline
 */

// Identificador único da versão do Service Worker e dos Caches (atualizado automaticamente no build)
const SW_VERSION = 'meutreino-sw-v7.0';
const ASSETS_CACHE_NAME = `${SW_VERSION}-assets`;
const APP_SHELL_CACHE_NAME = `${SW_VERSION}-shell`;
const RUNTIME_CACHE_NAME = `${SW_VERSION}-runtime`;
// Cache dedicado e não versionado para preservar a agenda de lembretes entre atualizações do SW
const HABIT_REMINDERS_CACHE_NAME = 'meutreino-habit-reminders';

// Lista de caches autorizados para a versão atual
const EXPECTED_CACHES = [
  ASSETS_CACHE_NAME,
  APP_SHELL_CACHE_NAME,
  RUNTIME_CACHE_NAME,
  HABIT_REMINDERS_CACHE_NAME,
];

// Limites máximos de itens em cache para economia de armazenamento em dispositivos móveis
const MAX_CACHE_ENTRIES = 180;

// Assets essenciais do App Shell pré-carregados durante o install
const BASE_PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/icon.png',
  '/icon.svg',
  '/favicon.ico',
];

// Bundles core com hash injetados automaticamente pelo plugin Vite no build de produção
const BUILD_PRECACHE_ASSETS = [/* __MTP_BUILD_PRECACHE__ */];

const PRECACHE_ASSETS = Array.from(new Set([...BASE_PRECACHE_ASSETS, ...BUILD_PRECACHE_ASSETS]));

/**
 * Limita o número de entradas em um cache removendo os itens mais antigos
 */
async function limitCacheEntries(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxEntries) {
      const deleteCount = keys.length - maxEntries;
      for (let i = 0; i < deleteCount; i++) {
        await cache.delete(keys[i]);
      }
    }
  } catch {
    // Ignora erros não críticos de limpeza em background
  }
}

/**
 * Determina se a requisição é um asset estático elegível para Stale-While-Revalidate
 */
function isStaticAssetRequest(request, url) {
  // Ignora módulos do ambiente de desenvolvimento do Vite
  if (
    url.pathname.includes('@vite') ||
    url.pathname.includes('__vite') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.includes('/node_modules/')
  ) {
    return false;
  }

  // Assets de bundle do Vite em produção
  if (url.pathname.startsWith('/assets/')) {
    return true;
  }

  // Destinos nativos da requisição
  const dest = request.destination;
  if (
    dest === 'style' ||
    dest === 'script' ||
    dest === 'worker' ||
    dest === 'font' ||
    dest === 'image' ||
    dest === 'manifest'
  ) {
    return true;
  }

  // Fontes do Google Fonts
  if (
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com')
  ) {
    return true;
  }

  // Extensões de arquivo estáticas e manifest
  if (url.pathname === '/manifest.json') {
    return true;
  }

  return /\.(?:js|mjs|css|woff2?|ttf|otf|eot|png|jpg|jpeg|gif|svg|webp|ico|avif|json)$/i.test(
    url.pathname
  );
}

/**
 * Determina se a requisição deve ser ignorada pelo Service Worker
 */
function shouldIgnoreRequest(request, url) {
  // Apenas requisições GET com protocolo HTTP/HTTPS
  if (request.method !== 'GET') return true;
  if (!url.protocol.startsWith('http')) return true;

  // Ignora APIs de backend externas (Firebase Auth, Firestore, Google APIs) para não interferir na autenticação
  // Mantém fonts.googleapis.com e fonts.gstatic.com elegíveis para cache de fontes
  if (
    url.hostname.includes('firestore.googleapis.com') ||
    url.hostname.includes('identitytoolkit.googleapis.com') ||
    url.hostname.includes('securetoken.googleapis.com') ||
    url.hostname.includes('firebaseinstallations.googleapis.com') ||
    url.hostname.includes('firebasestorage.googleapis.com') ||
    url.hostname.includes('oauth2.googleapis.com') ||
    url.hostname.includes('www.googleapis.com') ||
    url.hostname.includes('firebaseio.com')
  ) {
    return true;
  }

  // IGNORA COMPLETAMENTE requisições do ambiente de desenvolvimento do Vite (módulos, HMR, deps)
  if (
    url.pathname.includes('/node_modules/') ||
    url.pathname.includes('@vite') ||
    url.pathname.includes('__vite') ||
    url.pathname.startsWith('/src/') ||
    url.hostname.includes('ais-dev') ||
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    url.port === '3000'
  ) {
    return true;
  }

  return false;
}

/**
 * Identifica assets imutáveis com hash de conteúdo (chunks Vite /assets/* e fontes .woff2 estáticas)
 * que nunca mudam para a mesma URL e podem usar Cache-First sem revalidação redundante.
 */
function isImmutableAssetRequest(url) {
  if (url.pathname.startsWith('/assets/')) return true;
  if (url.hostname.includes('fonts.gstatic.com')) return true;
  return false;
}

/**
 * Estratégia Cache-First para assets imutáveis:
 * Evita dezenas de requisições de rede redundantes a cada abertura do app no celular.
 */
async function cacheFirstImmutable(request) {
  const cache = await caches.open(ASSETS_CACHE_NAME);
  const cachedResponse = await cache.match(request);
  if (cachedResponse) {
    return cachedResponse;
  }

  try {
    const networkResponse = await fetch(request);
    if (
      networkResponse &&
      (networkResponse.status === 200 || networkResponse.type === 'opaque')
    ) {
      await cache.put(request, networkResponse.clone());
      await limitCacheEntries(ASSETS_CACHE_NAME, MAX_CACHE_ENTRIES);
    }
    return networkResponse;
  } catch {
    return new Response('', {
      status: 503,
      statusText: 'Offline',
    });
  }
}

/**
 * Estratégia Stale-While-Revalidate:
 * 1. Retorna imediatamente a resposta do cache se disponível (velocidade instantânea).
 * 2. Em paralelo, busca a versão mais recente na rede e atualiza o cache para próximas visitas.
 * 3. Se não houver cache prévio, aguarda a resposta da rede e armazena.
 * 4. Se a rede falhar e houver cache, o usuário continua navegando offline sem interrupção.
 */
async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(ASSETS_CACHE_NAME);
  const cachedResponse = await cache.match(request);

  // Promessa de revalidação em segundo plano na rede
  const fetchPromise = fetch(request)
    .then(async (networkResponse) => {
      if (
        networkResponse &&
        (networkResponse.status === 200 || networkResponse.type === 'opaque')
      ) {
        const responseClone = networkResponse.clone();
        await cache.put(request, responseClone);
        await limitCacheEntries(ASSETS_CACHE_NAME, MAX_CACHE_ENTRIES);
      }
      return networkResponse;
    })
    .catch(async () => {
      // Falha de rede: se for imagem e não tiver no cache, tenta fallback aguardando cada Promise corretamente
      if (request.destination === 'image') {
        return (
          (await cache.match('/pwa-192x192.png')) ||
          (await cache.match('/icon.svg')) ||
          null
        );
      }
      return null;
    });

  // Mantém o worker ativo até concluir a revalidação se necessário
  if (event && typeof event.waitUntil === 'function') {
    event.waitUntil(fetchPromise);
  }

  // Se já tivermos o recurso em cache, entrega instantaneamente (Stale)
  if (cachedResponse) {
    return cachedResponse;
  }

  // Se não estiver em cache, aguarda a resposta da rede
  const freshResponse = await fetchPromise;
  if (freshResponse) {
    return freshResponse;
  }

  // Se tudo falhar e for imagem, tenta ícone fallback
  if (request.destination === 'image') {
    const fallback = await cache.match('/pwa-192x192.png');
    if (fallback) return fallback;
  }

  // Fallback seguro offline para evitar rejeição não tratada em event.respondWith
  return new Response('', {
    status: 503,
    statusText: 'Offline',
  });
}

const NAVIGATION_TIMEOUT_MS = 3500;

/**
 * Manipula navegações de página (SPA App Shell):
 * Estratégia Network-First com timeout curto para fallback imediato em cache offline —
 * evita tela em branco prolongada em 4G/Wi-Fi instável de academia enquanto ainda atualiza o cache.
 */
async function handleNavigation(request, event) {
  const shellCache = await caches.open(APP_SHELL_CACHE_NAME);
  const assetsCache = await caches.open(ASSETS_CACHE_NAME);

  const getCachedShell = async () =>
    (await shellCache.match('/index.html')) ||
    (await assetsCache.match('/index.html')) ||
    (await shellCache.match('/'));

  const cachedShell = await getCachedShell();

  const networkPromise = fetch(request)
    .then(async (networkResponse) => {
      if (networkResponse && networkResponse.status === 200) {
        await shellCache.put('/index.html', networkResponse.clone());
        return networkResponse;
      }
      if (cachedShell) {
        return cachedShell;
      }
      return networkResponse;
    })
    .catch(() => null);

  if (cachedShell) {
    if (event && typeof event.waitUntil === 'function') {
      event.waitUntil(networkPromise);
    }

    let timeoutId = null;
    const timeoutPromise = new Promise((resolve) => {
      timeoutId = setTimeout(() => resolve(null), NAVIGATION_TIMEOUT_MS);
    });

    const raceResult = await Promise.race([
      networkPromise.finally(() => {
        if (timeoutId !== null) clearTimeout(timeoutId);
      }),
      timeoutPromise,
    ]);

    return raceResult || cachedShell;
  }

  const networkResponse = await networkPromise;
  if (networkResponse) {
    return networkResponse;
  }

  const fallbackShell = await getCachedShell();
  if (fallbackShell) {
    return fallbackShell;
  }

  // Fallback offline estático resiliente caso o precache ainda não tenha concluído
  return new Response(
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0d1424"><title>MeuTreino Pro — Offline</title></head><body style="background:#0d1424;color:#f8fafc;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;text-align:center"><div><h1 style="color:#10b981;font-size:24px;margin-bottom:8px">MeuTreino Pro ⚡</h1><p style="color:#94a3b8;font-size:14px">Você está sem conexão no momento. Seus treinos e fichas locais continuam seguros.</p><button onclick="window.location.reload()" style="margin-top:16px;background:#10b981;color:#090d16;font-weight:bold;padding:10px 20px;border-radius:12px;border:none;cursor:pointer">Tentar Novamente</button></div></body></html>',
    {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    }
  );
}

// ============================================================================
// 1. CICLO DE VIDA: INSTALL
// ============================================================================
self.addEventListener('install', (event) => {
  const isFirstInstall = !self.registration || !self.registration.active;

  // Faz o pré-carregamento único do App Shell e dos chunks core com hash sem buscar duas vezes
  event.waitUntil(
    Promise.all([caches.open(APP_SHELL_CACHE_NAME), caches.open(ASSETS_CACHE_NAME)])
      .then(([shellCache, assetsCache]) =>
        Promise.allSettled(
          PRECACHE_ASSETS.map(async (url) => {
            try {
              const isHashedAsset = url.startsWith('/assets/');
              const req = new Request(url, { cache: isHashedAsset ? 'default' : 'reload' });
              const res = await fetch(req);
              if (res && res.ok) {
                if (isHashedAsset) {
                  await assetsCache.put(url, res);
                } else {
                  await Promise.all([
                    shellCache.put(url, res.clone()),
                    assetsCache.put(url, res.clone()),
                  ]);
                }
              }
            } catch {
              // Ignora falhas individuais de precache
            }
          })
        )
      )
      .then(() => {
        // Se for a primeira instalação (sem versão anterior ativa), ativa imediatamente após o precache
        if (isFirstInstall) {
          return self.skipWaiting();
        }
      })
  );
});

// ============================================================================
// 2. CICLO DE VIDA: ACTIVATE (Limpeza de Caches Antigos & Transição de Versão)
// ============================================================================
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((name) => !EXPECTED_CACHES.includes(name))
            .map((oldName) => caches.delete(oldName))
        )
      )
      .then(() => self.clients.claim())
      .then(async () => {
        // Notifica todas as janelas abertas sobre a versão ativa
        const clients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        for (const client of clients) {
          client.postMessage({
            type: 'SW_VERSION_ACTIVE',
            version: SW_VERSION,
            activatedAt: Date.now(),
          });
        }
      })
  );
});

// ============================================================================
// 3. ROTEAMENTO DE REQUISIÇÕES: FETCH
// ============================================================================
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Ignora requisições de métodos diferentes de GET ou domínios de autenticação
  if (shouldIgnoreRequest(request, url)) {
    return;
  }

  // A. Navegação de Páginas (SPA App Shell)
  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(handleNavigation(request, event));
    return;
  }

  // B. Assets Imutáveis com Hash (/assets/* e fontes estáticas) -> Cache-First (zero rede em visitas recorrentes)
  if (isImmutableAssetRequest(url)) {
    event.respondWith(cacheFirstImmutable(request));
    return;
  }

  // C. Demais Assets Estáticos Mutáveis (Ícones, Manifest, CSS de fontes) -> Stale-While-Revalidate
  if (isStaticAssetRequest(request, url)) {
    event.respondWith(staleWhileRevalidate(request, event));
    return;
  }

  // Demais requisições não são interceptadas, passando diretamente para a rede
});

// ============================================================================
// 4. COMUNICAÇÃO CLIENTE <-> SERVICE WORKER: MESSAGE
// ============================================================================
self.addEventListener('message', (event) => {
  if (!event.data || typeof event.data !== 'object') return;
  if (event.origin && event.origin !== self.location.origin) return;

  const { type } = event.data;

  // Comando disparado pelo toast de atualização de versão do app
  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  // Consulta da versão atual do Service Worker
  if (type === 'GET_SW_VERSION') {
    if (event.source && typeof event.source.postMessage === 'function') {
      event.source.postMessage({
        type: 'SW_VERSION_INFO',
        version: SW_VERSION,
      });
    }
    return;
  }

  // Limpeza de lembretes em segundo plano ao encerrar sessão ou trocar de perfil
  if (type === 'CLEAR_HABIT_SCHEDULE') {
    event.waitUntil(
      caches
        .open(HABIT_REMINDERS_CACHE_NAME)
        .then((cache) => cache.delete('/__meutreino_habit_schedule__'))
        .catch(() => {})
    );
    return;
  }

  // Sincronização de configuração de lembretes habituais enviada pelo cliente
  if (type === 'SYNC_HABIT_SCHEDULE' && event.data.payload && typeof event.data.payload === 'object') {
    const schedulePayload = event.data.payload;
    event.waitUntil(
      caches
        .open(HABIT_REMINDERS_CACHE_NAME)
        .then(async (cache) => {
          // Mescla notifiedSlots já disparados pelo SW em background somente para o mesmo usuário
          let mergedSlots = Array.isArray(schedulePayload.notifiedSlots)
            ? [...schedulePayload.notifiedSlots]
            : [];
          try {
            const existingRes = await cache.match('/__meutreino_habit_schedule__');
            if (existingRes) {
              const existing = await existingRes.json();
              const isSameUser =
                !schedulePayload.userId ||
                !existing?.userId ||
                existing.userId === schedulePayload.userId;
              if (isSameUser && Array.isArray(existing?.notifiedSlots)) {
                const now = new Date();
                const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
                  now.getDate()
                ).padStart(2, '0')}`;
                mergedSlots = Array.from(
                  new Set([
                    ...mergedSlots,
                    ...existing.notifiedSlots.filter((s) => typeof s === 'string' && s.startsWith(todayStr)),
                  ])
                );
              }
            }
          } catch {
            // Ignora erro de leitura do cache anterior
          }

          await cache.put(
            new Request('/__meutreino_habit_schedule__'),
            new Response(
              JSON.stringify({ ...schedulePayload, notifiedSlots: mergedSlots, syncedAt: Date.now() }),
              { headers: { 'Content-Type': 'application/json' } }
            )
          );
        })
        .then(() => {
          if (event.source && typeof event.source.postMessage === 'function') {
            event.source.postMessage({
              type: 'HABIT_SCHEDULE_SYNCED',
              syncedAt: Date.now(),
            });
          }
        })
        .catch(() => {})
    );
    return;
  }

  // Força limpeza imediata de caches legados
  if (type === 'PURGE_LEGACY_CACHES') {
    event.waitUntil(
      caches.keys().then((names) =>
        Promise.all(
          names
            .filter((n) => !EXPECTED_CACHES.includes(n))
            .map((n) => caches.delete(n))
        )
      )
    );
  }
});

function getSwNotificationCopy(lang) {
  if (lang === 'en') {
    return {
      defaultTitle: 'Workout time ⚡',
      defaultBody: 'Time to train! Stay consistent and keep progressing 💪',
      startAction: '🏋️ Start Workout',
      dismissAction: 'Later',
    };
  }
  if (lang === 'es') {
    return {
      defaultTitle: 'Hora de entrenar ⚡',
      defaultBody: '¡Hora de entrenar! Mantén tu constancia y sobrecarga progresiva 💪',
      startAction: '🏋️ Iniciar Entreno',
      dismissAction: 'Después',
    };
  }
  return {
    defaultTitle: 'Hora do treino ⚡',
    defaultBody: 'Hora do treino! Mantenha sua consistência e sobrecarga progressiva em dia 💪',
    startAction: '🏋️ Iniciar Treino',
    dismissAction: 'Depois',
  };
}

// ============================================================================
// 5. NOTIFICAÇÕES PUSH NATIVAS & LEMBRETES DE TREINO
// ============================================================================
self.addEventListener('push', (event) => {
  const defaultCopy = getSwNotificationCopy('pt');
  let payload = {
    title: 'MeuTreino Pro ⚡',
    body: defaultCopy.defaultBody,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: 'meutreino-workout-reminder',
    language: 'pt',
    data: { url: '/?action=start-workout' },
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const copy = getSwNotificationCopy(payload.language);

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body || copy.defaultBody,
      icon: payload.icon,
      badge: payload.badge,
      tag: payload.tag,
      vibrate: [200, 100, 200],
      data: payload.data,
      actions: [
        { action: 'start-workout', title: copy.startAction },
        { action: 'dismiss', title: copy.dismissAction },
      ],
    })
  );
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag !== 'meutreino-habit-reminder') return;

  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(HABIT_REMINDERS_CACHE_NAME);
        let storedRes = await cache.match('/__meutreino_habit_schedule__');
        if (!storedRes) {
          const legacyCache = await caches.open(RUNTIME_CACHE_NAME);
          storedRes = await legacyCache.match('/__meutreino_habit_schedule__');
        }
        if (!storedRes) return;
        const schedule = await storedRes.json();
        if (!schedule || !schedule.enabled) return;

        const copy = getSwNotificationCopy(schedule.language);
        const now = new Date();
        const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
        const currentDay = now.getDay();
        const yesterdayDay = yesterday.getDay();
        if (!Array.isArray(schedule.days) || schedule.days.length === 0) return;

        const formatDateStr = (d) =>
          `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const todayStr = formatDateStr(now);
        const yesterdayStr = formatDateStr(yesterday);
        const currentTotalMin = now.getHours() * 60 + now.getMinutes();

        const times =
          Array.isArray(schedule.times) && schedule.times.length > 0
            ? schedule.times
            : schedule.time
            ? [schedule.time]
            : [];
        const notifiedSlots = Array.isArray(schedule.notifiedSlots)
          ? schedule.notifiedSlots.filter(
              (s) => typeof s === 'string' && (s.startsWith(todayStr) || s.startsWith(yesterdayStr))
            )
          : [];

        const candidates = [];
        for (const timeSlot of times) {
          if (typeof timeSlot !== 'string' || !/^\d{2}:\d{2}$/.test(timeSlot)) continue;
          const [h, m] = timeSlot.split(':').map((v) => parseInt(v, 10));
          const targetMin = h * 60 + m;
          if (schedule.days.includes(currentDay)) {
            const diff = currentTotalMin - targetMin;
            if (diff >= 0 && diff <= 30) {
              candidates.push({ dateStr: todayStr, timeSlot });
            }
          }
          // Midnight rollover (e.g. 23:45 reminder triggered at 00:10 next day)
          if (currentTotalMin <= 30 && targetMin >= 23 * 60 + 30 && schedule.days.includes(yesterdayDay)) {
            const rolloverDiff = currentTotalMin + 1440 - targetMin;
            if (rolloverDiff >= 0 && rolloverDiff <= 30) {
              candidates.push({ dateStr: yesterdayStr, timeSlot });
            }
          }
        }

        let updated = false;
        for (const { dateStr, timeSlot } of candidates) {
          const slotKey = `${dateStr}@${timeSlot}`;
          if (notifiedSlots.includes(slotKey)) continue;

          const title =
            schedule.customTitle && schedule.customTitle.trim()
              ? `${schedule.customTitle.trim()} • ${timeSlot}`
              : `${copy.defaultTitle} • ${timeSlot}`;
          const body =
            schedule.customMessage && schedule.customMessage.trim()
              ? schedule.customMessage.trim()
              : copy.defaultBody;

          await self.registration.showNotification(title, {
            body,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag: `meutreino-push-${slotKey}`,
            vibrate: [200, 100, 200],
            data: { url: '/?action=start-workout' },
            actions: [
              { action: 'start-workout', title: copy.startAction },
              { action: 'dismiss', title: copy.dismissAction },
            ],
          });
          notifiedSlots.push(slotKey);
          updated = true;
        }

        if (updated) {
          await cache.put(
            new Request('/__meutreino_habit_schedule__'),
            new Response(
              JSON.stringify({
                ...schedule,
                lastNotifiedDate: todayStr,
                notifiedSlots,
                syncedAt: Date.now(),
              }),
              { headers: { 'Content-Type': 'application/json' } }
            )
          );
          // Informa clientes abertos para evitar re-disparo em primeiro plano
          const clients = await self.clients.matchAll({
            type: 'window',
            includeUncontrolled: true,
          });
          for (const client of clients) {
            client.postMessage({
              type: 'HABIT_SLOTS_NOTIFIED',
              todayStr,
              notifiedSlots,
            });
          }
        }
      } catch {
        // Ignora falhas não críticas em background sync
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'dismiss') {
    return;
  }

  const rawUrl =
    event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url.trim()
      : '';
  const targetUrl = /^\/(?!\/)/.test(rawUrl) ? rawUrl : '/?action=start-workout';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            await client.focus();
            client.postMessage({
              type: 'NOTIFICATION_CLICK_ACTION',
              action: event.action || 'start-workout',
              url: targetUrl,
            });
            return;
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      })
  );
});
