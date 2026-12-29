// ===== PRUEBAS: SERVICIO DE MÚSICA =====
import { describe, it, expect, vi, afterAll, afterEach, beforeEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { Ytdl, YtdlError, type VideoFormat, type YtdlErrorCode, type YtdlOptions } from '@distube/ytdl-core';
import { YTMusicService, type MusicErrorCategory, type YoutubeClient } from '@/services/YTMusicService.js';
import { createTrack } from '@/structures/Track.js';

function video(id: string, title: string) {
  return {
    id,
    url: `https://www.youtube.com/watch?v=${id}`,
    title,
    author: { name: 'Artista' },
    lengthSeconds: 200,
    thumbnails: [{ url: `https://img/${id}` }],
    isLive: false,
  };
}

/** Cliente de YouTube simulado: responde a `search` según el tipo pedido */
function searchClient(answers: { song?: unknown[] | Error; video?: unknown[] | Error }) {
  const search = vi.fn(async (_query: string, options: { type: 'song' | 'video' }) => {
    const answer = answers[options.type] ?? [];
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return { client: { search } as unknown as YoutubeClient, search };
}

function serviceWith(client: YoutubeClient) {
  return new YTMusicService({ createClient: () => client });
}

describe('búsqueda', () => {
  it('devuelve la canción de YouTube Music sin consultar YouTube', async () => {
    const { client, search } = searchClient({ song: [video('aaaaaaaaaaa', 'Estudio')] });

    const tracks = await serviceWith(client).search('cancion', 'user-1', 1);

    expect(tracks).toMatchObject([
      {
        title: 'Estudio',
        author: 'Artista',
        duration: 200,
        url: 'https://music.youtube.com/watch?v=aaaaaaaaaaa',
        source: 'youtube_music',
        requestedBy: 'user-1',
      },
    ]);
    expect(search).toHaveBeenCalledTimes(1);
  });
});

describe('respaldo en YouTube', () => {
  it.each([
    ['no hay canciones', []],
    ['YouTube Music falla', new Error('fetch failed')],
  ])('busca videos cuando %s', async (_case, song) => {
    const { client } = searchClient({ song, video: [video('bbbbbbbbbbb', 'Video')] });

    const tracks = await serviceWith(client).search('cancion', 'user-1', 1);

    expect(tracks).toMatchObject([
      { title: 'Video', source: 'youtube', url: 'https://www.youtube.com/watch?v=bbbbbbbbbbb' },
    ]);
  });

  it('devuelve una lista vacía si tampoco hay videos', async () => {
    const { client } = searchClient({ song: [], video: [] });

    await expect(serviceWith(client).search('nada', 'user-1')).resolves.toEqual([]);
  });

  it('envía & y # tal cual a las dos búsquedas', async () => {
    const { client, search } = searchClient({ song: [] });

    await serviceWith(client).search('Simon & Garfunkel #1', 'user-1');

    expect(search.mock.calls.map(([query]) => query)).toEqual(['Simon & Garfunkel #1', 'Simon & Garfunkel #1']);
  });
});

function format(itag: number, container: string, audioCodec: string, extra: Partial<VideoFormat> = {}): VideoFormat {
  return {
    itag,
    container,
    audioCodec,
    codecs: audioCodec,
    hasAudio: true,
    hasVideo: false,
    isLive: false,
    audioBitrate: itag === 140 ? 160 : 128,
    url: `https://media/${itag}`,
    ...extra,
  } as VideoFormat;
}

/** Cliente simulado para abrir audio: el stream entrega datos o el error indicado */
function audioClient(formats: VideoFormat[], failure?: Error) {
  const getInfo = vi.fn(async () => ({
    videoDetails: { ...video('ccccccccccc', 'Pista'), lengthSeconds: 200 },
    formats,
  }));
  const download = vi.fn<(info: unknown, options: { format: VideoFormat }) => PassThrough>(() => {
    const stream = new PassThrough();
    if (failure) process.nextTick(() => stream.destroy(failure));
    else stream.write(Buffer.from('audio'));
    return stream;
  });
  return { client: { getInfo, download } as unknown as YoutubeClient, getInfo, download };
}

const track = createTrack({
  title: 'Pista',
  author: 'Artista',
  duration: 200,
  source: 'youtube',
  url: 'https://www.youtube.com/watch?v=ccccccccccc',
  requestedBy: 'user-1',
  requestedAt: 0,
});

describe('abrir el audio', () => {
  it('prefiere WebM/Opus aunque otro formato tenga más bitrate', async () => {
    const { client, download } = audioClient([format(140, 'mp4', 'mp4a.40.2'), format(251, 'webm', 'opus')]);

    const audio = await serviceWith(client).openAudio(track);

    expect(audio.format).toBe('webm-opus');
    expect(download.mock.calls[0][1].format.itag).toBe(251);
    expect(audio.stream.read().toString()).toBe('audio');
  });

  it('marca como "other" cualquier otro formato', async () => {
    const { client, download } = audioClient([format(140, 'mp4', 'mp4a.40.2')]);

    const audio = await serviceWith(client).openAudio(track);

    expect(audio.format).toBe('other');
    expect(download.mock.calls[0][1].format.itag).toBe(140);
  });

  it('usa un formato con video si no hay solo audio, como en algunos directos', async () => {
    const { client } = audioClient([format(95, 'ts', 'mp4a.40.2', { hasVideo: true, isLive: true })]);

    await expect(serviceWith(client).openAudio(track)).resolves.toMatchObject({ format: 'other' });
  });
});

describe('categorías de error', () => {
  const cases: [string, MusicErrorCategory][] = [
    ['PRIVATE', 'definitivo'],
    ['NOT_FOUND', 'definitivo'],
    ['REGION_BLOCKED', 'definitivo'],
    ['MEMBERS_ONLY', 'definitivo'],
    ['PREMIUM_ONLY', 'definitivo'],
    ['NOT_STARTED', 'definitivo'],
    ['NO_FORMAT', 'definitivo'],
    ['INVALID_URL', 'definitivo'],
    ['AGE_RESTRICTED', 'edad'],
    ['BOT_CHECK', 'bloqueo'],
    ['RATE_LIMITED', 'bloqueo'],
    ['AUTH_FAILED', 'cookies'],
    ['REQUEST_FAILED', 'temporal'],
    ['PLAYER_SOLVE_FAILED', 'temporal'],
  ];

  it.each(cases)('%s es %s al abrir el audio', async (code, category) => {
    const failure = new YtdlError(code as YtdlErrorCode, 'fallo de la librería');
    const { client } = audioClient([format(251, 'webm', 'opus')], failure);

    await expect(serviceWith(client).openAudio(track)).rejects.toMatchObject({ name: 'MusicError', category });
  });

  it('un error desconocido es temporal', async () => {
    const { client } = audioClient([format(251, 'webm', 'opus')], new Error('socket hang up'));

    await expect(serviceWith(client).openAudio(track)).rejects.toMatchObject({ category: 'temporal' });
  });

  it('clasifica los fallos de búsqueda y da un mensaje para la persona', async () => {
    const blocked = new YtdlError('RATE_LIMITED', 'HTTP 429');
    const { client } = searchClient({ song: blocked, video: blocked });

    await expect(serviceWith(client).search('x', 'user-1')).rejects.toMatchObject({
      category: 'bloqueo',
      message: expect.stringContaining('YouTube está limitando'),
    });
  });
});

/** Cliente simulado con una playlist de dos videos */
function urlClient() {
  const getPlaylist = vi.fn(async () => ({
    videos: [video('ddddddddddd', 'Primera'), video('eeeeeeeeeee', 'Segunda')],
  }));
  const getInfo = vi.fn(async () => ({ videoDetails: video('ccccccccccc', 'Pista'), formats: [] }));
  return { client: { getPlaylist, getInfo } as unknown as YoutubeClient, getPlaylist, getInfo };
}

describe('resolver una URL', () => {
  it.each([
    'https://www.youtube.com/playlist?list=PLabcdefghijklmnop',
    'https://music.youtube.com/playlist?list=OLAK5uy_abcdefghijklmnop&si=x',
    'youtube.com/playlist?list=PLabcdefghijklmnop',
  ])('una página de playlist se resuelve entera y en orden: %s', async (url) => {
    const { client, getInfo } = urlClient();

    const tracks = await serviceWith(client).resolveUrl(url, 'user-2');

    expect(tracks.map((t) => t.title)).toEqual(['Primera', 'Segunda']);
    expect(tracks[0]).toMatchObject({
      requestedBy: 'user-2',
      source: url.includes('music.') ? 'youtube_music' : 'youtube',
      url: expect.stringContaining('/watch?v=ddddddddddd'),
    });
    expect(getInfo).not.toHaveBeenCalled();
  });

  it.each([
    'https://www.youtube.com/watch?v=ccccccccccc',
    'https://www.youtube.com/watch?v=ccccccccccc&list=PLabcdefghijklmnop&index=3',
    'https://music.youtube.com/watch?v=ccccccccccc&list=RDAMVMccccccccccc',
    'https://youtu.be/ccccccccccc?list=PLabcdefghijklmnop',
    'https://m.youtube.com/watch?v=ccccccccccc',
    'https://www.youtube.com/shorts/ccccccccccc',
    'https://www.youtube.com/@canal/live',
  ])('una URL de video añade solo ese video: %s', async (url) => {
    const { client, getPlaylist } = urlClient();

    const tracks = await serviceWith(client).resolveUrl(url, 'user-2');

    expect(tracks).toMatchObject([{ title: 'Pista', requestedBy: 'user-2' }]);
    expect(getPlaylist).not.toHaveBeenCalled();
  });

  it.each([
    'https://open.spotify.com/track/abc',
    'https://www.youtube.com/',
    'https://www.youtube.com/@canal',
    'https://www.youtube.com/results?search_query=x',
    'https://www.youtube.com/playlist?list=WL',
    'https://youtube.com.example.com/watch?v=ccccccccccc',
  ])('rechaza con un mensaje claro y sin consultar YouTube: %s', async (url) => {
    const { client, getInfo, getPlaylist } = urlClient();

    await expect(serviceWith(client).resolveUrl(url, 'user-2')).rejects.toMatchObject({
      name: 'MusicError',
      message: expect.stringContaining('URL no admitida'),
    });
    expect(getInfo).not.toHaveBeenCalled();
    expect(getPlaylist).not.toHaveBeenCalled();
  });

  it('clasifica el fallo de un video', async () => {
    const { client, getInfo } = urlClient();
    getInfo.mockRejectedValueOnce(new YtdlError('AGE_RESTRICTED', 'edad'));

    await expect(serviceWith(client).resolveUrl(track.url, 'user-2')).rejects.toMatchObject({ category: 'edad' });
  });

  it('dice que es la playlist lo que no se puede abrir', async () => {
    const { client, getPlaylist } = urlClient();
    getPlaylist.mockRejectedValueOnce(new YtdlError('NOT_FOUND', 'no existe'));

    await expect(
      serviceWith(client).resolveUrl('https://www.youtube.com/playlist?list=PLabcdefghijklmnop', 'user-2'),
    ).rejects.toMatchObject({ category: 'definitivo', message: expect.stringContaining('playlist') });
  });
});

/** `fetch` simulado que contesta a la consulta de un álbum */
function albumFetch(answer: () => Response | Promise<Response>) {
  return vi.fn<typeof fetch>(async () => answer());
}

/** Respuesta de `browse` de YouTube Music, reducida a lo que se lee */
function albumPage(microformat: Record<string, unknown>) {
  return () => Response.json({ microformat: { microformatDataRenderer: microformat } });
}

const ALBUM_PLAYLIST = 'OLAK5uy_abcdefghijklmnop';
const FOUND = albumPage({ urlCanonical: `https://music.youtube.com/playlist?list=${ALBUM_PLAYLIST}` });
const ALBUM_URL = 'https://music.youtube.com/browse/MPREb_abcdefghijk';

describe('resolver un álbum', () => {
  it.each([
    ALBUM_URL,
    `${ALBUM_URL}?si=abc&feature=share`,
    'music.youtube.com/browse/MPREb_abcdefghijk',
    'music.youtube.com/browse/MPREb_abcdefghijk?si=abc',
  ])('añade el álbum entero y en orden: %s', async (url) => {
    const { client, getPlaylist, getInfo } = urlClient();
    const fetch = albumFetch(FOUND);

    const tracks = await new YTMusicService({ createClient: () => client, fetch }).resolveUrl(url, 'user-2');

    expect(tracks.map((t) => t.title)).toEqual(['Primera', 'Segunda']);
    expect(tracks[0]).toMatchObject({
      requestedBy: 'user-2',
      source: 'youtube_music',
      url: 'https://music.youtube.com/watch?v=ddddddddddd',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toMatchObject({ browseId: 'MPREb_abcdefghijk' });
    expect(getPlaylist).toHaveBeenCalledWith(ALBUM_PLAYLIST, {});
    expect(getInfo).not.toHaveBeenCalled();
  });

  it.each([
    // Así contesta YouTube a un álbum que no existe: 200 sin dirección canónica
    ['no existe', albumPage({ noindex: true })],
    ['responde 404', () => new Response('', { status: 404 })],
  ])('dice que no se puede abrir el álbum si %s', async (_case, answer) => {
    const { client, getPlaylist } = urlClient();
    const service = new YTMusicService({ createClient: () => client, fetch: albumFetch(answer) });

    await expect(service.resolveUrl(ALBUM_URL, 'user-2')).rejects.toMatchObject({
      name: 'MusicError',
      category: 'definitivo',
      message: expect.stringContaining('álbum'),
    });
    expect(getPlaylist).not.toHaveBeenCalled();
  });

  it('también habla del álbum si lo que no se puede abrir es su playlist', async () => {
    const { client, getPlaylist } = urlClient();
    getPlaylist.mockRejectedValueOnce(new YtdlError('NOT_FOUND', 'no existe'));
    const service = new YTMusicService({ createClient: () => client, fetch: albumFetch(FOUND) });

    await expect(service.resolveUrl(ALBUM_URL, 'user-2')).rejects.toMatchObject({
      category: 'definitivo',
      message: expect.stringContaining('álbum'),
    });
  });

  it.each([
    ['falla la red', () => Promise.reject(new TypeError('fetch failed')), 'temporal'],
    ['YouTube responde 500', () => new Response('', { status: 500 }), 'temporal'],
    ['YouTube responde 503', () => new Response('', { status: 503 }), 'temporal'],
    ['la respuesta no es JSON', () => new Response('<html>'), 'temporal'],
    ['la respuesta no tiene la forma esperada', () => Response.json({}), 'temporal'],
    ['YouTube limita las peticiones', () => new Response('', { status: 429 }), 'bloqueo'],
  ])('no da el álbum por inexistente si %s', async (_case, answer, category) => {
    const { client } = urlClient();
    const service = new YTMusicService({ createClient: () => client, fetch: albumFetch(answer) });

    await expect(service.resolveUrl(ALBUM_URL, 'user-2')).rejects.toMatchObject({ name: 'MusicError', category });
  });

  it.each([
    'https://music.youtube.com/browse/UCabcdefghijklmnopqrstuv',
    'https://music.youtube.com/browse/VLPLabcdefghijklmnop',
    'https://music.youtube.com/browse/MPREb_abcdefghijk/otra',
    'https://www.youtube.com/browse/MPREb_abcdefghijk',
    'https://music.youtube.com.example.com/browse/MPREb_abcdefghijk',
    'https://example.com/browse/MPREb_abcdefghijk',
  ])('rechaza otras rutas y dominios sin consultar YouTube: %s', async (url) => {
    const { client, getPlaylist } = urlClient();
    const fetch = albumFetch(FOUND);

    await expect(
      new YTMusicService({ createClient: () => client, fetch }).resolveUrl(url, 'user-2'),
    ).rejects.toMatchObject({ message: expect.stringContaining('URL no admitida') });
    expect(fetch).not.toHaveBeenCalled();
    expect(getPlaylist).not.toHaveBeenCalled();
  });
});

describe('cookies', () => {
  const NETSCAPE = [
    '# Netscape HTTP Cookie File',
    ['.youtube.com', 'TRUE', '/', 'TRUE', '0', 'SAPISID', 'secreto-sapisid'].join('\t'),
    ['#HttpOnly_.youtube.com', 'TRUE', '/', 'TRUE', '0', 'HSID', 'secreto-hsid'].join('\t'),
    ['.example.com', 'TRUE', '/', 'TRUE', '0', 'OTRA', 'ajena'].join('\t'),
  ].join('\n');
  const HEADER = 'SAPISID=secreto-sapisid; HSID=secreto-hsid';

  const dir = mkdtempSync(join(tmpdir(), 'boty-cookies-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  afterEach(() => vi.restoreAllMocks());

  function file(content: string): string {
    const path = join(dir, `${Math.random().toString(36).slice(2)}.txt`);
    writeFileSync(path, content);
    return path;
  }

  /** Arranca el servicio y devuelve las opciones con las que creó el cliente y lo que avisó */
  async function start(options: { cookies?: string; cookiesFile?: string }) {
    const created: YtdlOptions[] = [];
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const service = new YTMusicService({
      ...options,
      createClient: (clientOptions) => {
        created.push(clientOptions);
        new Ytdl(clientOptions); // la librería real valida la cookie
        return searchClient({}).client;
      },
    });
    await service.initialize();
    const output = [...warn.mock.calls, ...log.mock.calls].flat().join(' ');
    return { cookie: created.at(-1)?.cookie, warn, output };
  }

  it('entrega al cliente las cookies de YouTube de un archivo Netscape', async () => {
    const { cookie, warn } = await start({ cookiesFile: file(NETSCAPE) });

    expect(cookie).toBe(HEADER);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['en la variable', { cookies: HEADER }],
    ['en un archivo name=value', { cookiesFile: file('SAPISID=secreto-sapisid;\nHSID=secreto-hsid\n') }],
  ])('acepta el formato name=value %s', async (_case, options) => {
    await expect(start(options)).resolves.toMatchObject({ cookie: HEADER });
  });

  it('sin cookies configuradas arranca en anónimo y sin avisos', async () => {
    const { cookie, warn } = await start({});

    expect(cookie).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['el archivo no existe', { cookiesFile: join(dir, 'no-existe.txt') }],
    ['no son de una sesión iniciada', { cookies: 'PREF=secreto-pref' }],
    ['no tienen formato de cookie', { cookies: 'basura-secreta' }],
  ])('avisa y sigue en anónimo si %s', async (_case, options) => {
    const { cookie, warn, output } = await start(options);

    expect(cookie).toBeUndefined();
    expect(warn).toHaveBeenCalled();
    expect(output).not.toContain('secret');
  });

  it('no escribe los valores de las cookies en el log', async () => {
    const { output } = await start({ cookies: HEADER });

    expect(output).not.toContain('secreto');
  });

  // Cliente real con `fetch` simulado: ytdl-core no manda la cookie en las búsquedas
  function fakeYoutube(searchStatus: (headers: Headers) => number) {
    const searches: Headers[] = [];
    const fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes('sw.js_data')) {
        const visitor: unknown[] = [];
        visitor[13] = 'visitante';
        const data = [[null, null, [[visitor]]]];
        return new Response(JSON.stringify(data));
      }
      const headers = new Headers(init?.headers);
      searches.push(headers);
      return new Response('{}', { status: searchStatus(headers) });
    });
    return { fetch: fetch as unknown as typeof globalThis.fetch, searches };
  }

  it('aplica las cookies a las búsquedas', async () => {
    const { fetch, searches } = fakeYoutube(() => 200);

    await new YTMusicService({ cookies: HEADER, fetch }).search('x', 'user-1');

    expect(searches).toHaveLength(2); // YouTube Music y el respaldo
    for (const headers of searches) {
      expect(headers.get('Cookie')).toBe(HEADER);
      expect(headers.get('Authorization')).toMatch(/^SAPISIDHASH \d+_[0-9a-f]{40}$/);
      expect(headers.get('X-Origin')).toBe(headers.get('Origin'));
    }
  });

  it('repite la búsqueda sin cookies si YouTube las rechaza', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { fetch, searches } = fakeYoutube((headers) => (headers.has('Authorization') ? 401 : 200));

    await expect(new YTMusicService({ cookies: HEADER, fetch }).search('x', 'user-1')).resolves.toEqual([]);

    expect(searches.some((headers) => !headers.has('Authorization'))).toBe(true);
  });
});

describe('sugerencias', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => vi.useRealTimers());

  /** Cliente cuyas búsquedas quedan pendientes hasta que el test las resuelve o rechaza */
  function pendingClient() {
    const calls: { query: string; type: string; resolve(v: unknown[]): void; reject(e: unknown): void }[] = [];
    const search = vi.fn(
      (query: string, options: { type: string }) =>
        new Promise<unknown[]>((resolve, reject) => {
          calls.push({ query, type: options.type, resolve, reject });
        }),
    );
    return { client: { search } as unknown as YoutubeClient, search, calls };
  }

  /** Deja que se ejecuten las continuaciones pendientes */
  const flush = () => vi.advanceTimersByTimeAsync(0);

  it('devuelve las sugerencias a nombre de quien las pide', async () => {
    const { client } = searchClient({ song: [video('aaaaaaaaaaa', 'Estudio')] });

    const tracks = await serviceWith(client).suggest('cancion', 'user-1', 1);

    expect(tracks).toMatchObject([
      { title: 'Estudio', requestedBy: 'user-1', url: 'https://music.youtube.com/watch?v=aaaaaaaaaaa' },
    ]);
  });

  it('responde vacío si la búsqueda tarda más de 2 segundos, y luego la deja en caché', async () => {
    const { client, search, calls } = pendingClient();
    const service = serviceWith(client);

    const late = service.suggest('cancion', 'user-1', 1);
    await vi.advanceTimersByTimeAsync(2000);
    await expect(late).resolves.toEqual([]);

    calls[0].resolve([video('aaaaaaaaaaa', 'Tardía')]);
    await flush();
    await expect(service.suggest('cancion', 'user-2', 1)).resolves.toMatchObject([
      { title: 'Tardía', requestedBy: 'user-2' },
    ]);
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('no deja el temporizador de 2 segundos activo si la búsqueda termina antes', async () => {
    const { client } = searchClient({ song: [video('aaaaaaaaaaa', 'Rápida')] });

    await serviceWith(client).suggest('cancion', 'user-1', 1);

    expect(vi.getTimerCount()).toBe(0);
  });

  it('responde vacío si la búsqueda falla, y un fallo no se guarda en caché', async () => {
    const search = vi
      .fn()
      .mockRejectedValueOnce(new Error('fetch failed'))
      .mockRejectedValueOnce(new Error('fetch failed'))
      .mockResolvedValue([video('aaaaaaaaaaa', 'Recuperada')]);
    const service = new YTMusicService({ createClient: () => ({ search }) as unknown as YoutubeClient });

    await expect(service.suggest('cancion', 'user-1', 1)).resolves.toEqual([]);
    await expect(service.suggest('cancion', 'user-1', 1)).resolves.toMatchObject([{ title: 'Recuperada' }]);
    expect(search).toHaveBeenCalledTimes(3);
  });

  it('un fallo tardío no deja rechazos sin capturar ni vuelve a responder', async () => {
    const { client, calls } = pendingClient();
    const late = serviceWith(client).suggest('cancion', 'user-1', 1);
    await vi.advanceTimersByTimeAsync(2000);
    await expect(late).resolves.toEqual([]);

    calls[0].reject(new Error('tarde'));
    await flush();

    // Llega sin resultados: nada se responde ni se lanza después del límite
    await expect(late).resolves.toEqual([]);
  });

  it('caduca la caché a los 60 segundos', async () => {
    const { client, search } = searchClient({ song: [video('aaaaaaaaaaa', 'Estudio')] });
    const service = serviceWith(client);

    await service.suggest('cancion', 'user-1', 1);
    await vi.advanceTimersByTimeAsync(59_000);
    await service.suggest('cancion', 'user-1', 1);
    expect(search).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1_001);
    await service.suggest('cancion', 'user-1', 1);
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('acota el tamaño de la caché y expulsa primero la entrada más antigua', async () => {
    const { client, search } = searchClient({ song: [video('aaaaaaaaaaa', 'Estudio')] });
    const service = serviceWith(client);

    for (let i = 0; i < 60; i++) await service.suggest(`consulta ${i}`, 'user-1', 1);
    expect(search).toHaveBeenCalledTimes(60);

    await service.suggest('consulta 59', 'user-1', 1);
    expect(search).toHaveBeenCalledTimes(60);

    await service.suggest('consulta 0', 'user-1', 1);
    expect(search).toHaveBeenCalledTimes(61);
  });

  it('no comparte el solicitante entre usuarios que buscan lo mismo', async () => {
    const { client } = searchClient({ song: [video('aaaaaaaaaaa', 'Estudio')] });
    const service = serviceWith(client);

    const first = await service.suggest('cancion', 'user-1', 1);
    const second = await service.suggest('cancion', 'user-2', 1);

    expect(first[0].requestedBy).toBe('user-1');
    expect(second[0].requestedBy).toBe('user-2');
  });
});

describe('límite al leer listas', () => {
  const PLAYLIST_URL = 'https://www.youtube.com/playlist?list=PLabcdefghijklmnop';

  /** Cliente con una lista de `size` videos que corta en `limit`, como hace la librería */
  function listClient(size: number) {
    const videos = Array.from({ length: size }, (_, i) => video(`v${String(i).padStart(10, '0')}`, `Canción ${i + 1}`));
    const getPlaylist = vi.fn(async (_playlist: string, { limit }: { limit?: number } = {}) => ({
      videos: videos.slice(0, limit),
    }));
    return { client: { getPlaylist } as unknown as YoutubeClient, getPlaylist };
  }

  function resolve(url: string, size: number, maxQueueSize: number) {
    const { client, getPlaylist } = listClient(size);
    const service = new YTMusicService({ createClient: () => client, fetch: albumFetch(FOUND), maxQueueSize });
    return { tracks: service.resolveUrl(url, 'user-2'), getPlaylist };
  }

  it.each([
    ['una playlist', PLAYLIST_URL],
    ['un álbum', ALBUM_URL],
  ])('de %s devuelve las que caben, con la actual, y dice que hay más', async (_case, url) => {
    const { tracks, getPlaylist } = resolve(url, 1000, 200);

    const result = await tracks;
    expect(result).toHaveLength(201);
    expect(result.hasMore).toBe(true);
    // Una más de las que caben, solo para saber que la lista sigue
    expect(getPlaylist).toHaveBeenCalledWith(expect.any(String), { limit: 202 });
  });

  it.each([1, 201])('una lista de %i canciones que cabe entera no dice que haya más', async (size) => {
    const result = await resolve(PLAYLIST_URL, size, 200).tracks;

    expect(result).toHaveLength(size);
    expect(result.hasMore).toBeUndefined();
  });

  it.each([
    ['una playlist', PLAYLIST_URL],
    ['un álbum', ALBUM_URL],
  ])('con MAX_QUEUE_SIZE=0 lee %s entera', async (_case, url) => {
    const { tracks, getPlaylist } = resolve(url, 1000, 0);

    const result = await tracks;
    expect(result).toHaveLength(1000);
    expect(result.hasMore).toBeUndefined();
    expect(getPlaylist).toHaveBeenCalledWith(expect.any(String), {});
  });
});
