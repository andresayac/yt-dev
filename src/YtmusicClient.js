import { sha1, parseCookieString, generateCPN, nowSeconds } from './utils.js';
import {
    WEB_REMIX, IOS, TVHTML5,
} from './models/YouTubeClient.js';
import {
    playerBody, searchBody, browseBody, nextBody,
    getQueueBody, getSearchSuggestionsBody, likeBody,
    editPlaylistBody, createPlaylistBody, accountMenuBody,
} from './models/bodies.js';

const BASE_URL = 'https://music.youtube.com/youtubei/v1/';
const YTM_ORIGIN = 'https://music.youtube.com';

/**
 * YtmusicClient — Low-level HTTP client for InnerTube API.
 * Equivalent to Ytmusic.java in the Android project.
 */
export class YtmusicClient {
    constructor({
        cookie = null,
        locale = { gl: 'US', hl: 'en' },
        visitorData = null,
        proxy = null,
    } = {}) {
        this._cookie = cookie;
        this._cookieMap = parseCookieString(cookie);
        this._locale = locale;
        this._visitorData = visitorData;
        this._proxy = proxy;
    }

    // ─── Setters ─────────────────────────────────────────────────────

    setCookie(cookie) {
        this._cookie = cookie;
        this._cookieMap = parseCookieString(cookie);
    }

    setLocale(locale) {
        this._locale = locale;
    }

    setVisitorData(visitorData) {
        this._visitorData = visitorData;
    }

    setProxy(proxy) {
        this._proxy = proxy;
    }

    // ─── Getters ─────────────────────────────────────────────────────

    get cookie() { return this._cookie; }
    get locale() { return this._locale; }
    get visitorData() { return this._visitorData; }

    // ─── Private: Build headers (equivalent to ytClient()) ───────────

    _buildHeaders(client, { useCookie = true, useReferer = true, customCookie = null } = {}) {
        const headers = {
            'Content-Type': 'application/json',
            'X-Goog-Api-Format-Version': '2',
            'X-YouTube-Client-Version': client.clientVersion,
            'X-Goog-Authuser': '0',
            'x-origin': YTM_ORIGIN,
            'User-Agent': client.userAgent,
        };

        // X-YouTube-Client-Name (numeric ID)
        const xClientName = client.xClientName ?? 1;
        headers['X-YouTube-Client-Name'] = String(xClientName);

        // Referer
        if (client.referer && useReferer) {
            headers['Referer'] = client.referer;
        }

        // Cookie + SAPISIDHASH auth
        if (useCookie) {
            const cookieStr = customCookie || this._cookie;
            if (cookieStr) {
                headers['Cookie'] = cookieStr;

                const cookieMap = customCookie ? parseCookieString(customCookie) : this._cookieMap;
                const sapisid = cookieMap.get('SAPISID') || cookieMap.get('__Secure-3PAPISID');

                if (sapisid) {
                    const timestamp = nowSeconds();
                    const hash = sha1(`${timestamp} ${sapisid} ${YTM_ORIGIN}`);
                    headers['Authorization'] = `SAPISIDHASH ${timestamp}_${hash}`;
                }
            }
        }

        return headers;
    }

    // ─── Private: Generic POST request ───────────────────────────────

    async _request(endpoint, client, body, {
        useCookie = true,
        useReferer = true,
        customCookie = null,
        baseUrl = BASE_URL,
        queryParams = {},
    } = {}) {
        const headers = this._buildHeaders(client, { useCookie, useReferer, customCookie });

        // Build URL with query params
        const url = new URL(endpoint.startsWith('http') ? endpoint : `${baseUrl}${endpoint}`);
        url.searchParams.set('prettyPrint', 'false');
        for (const [key, value] of Object.entries(queryParams)) {
            if (value !== null && value !== undefined) {
                url.searchParams.set(key, String(value));
            }
        }

        const fetchOpts = {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
        };

        const response = await fetch(url.toString(), fetchOpts);
        const data = await response.json();
        return { status: response.status, data };
    }

    // ─── Private: GET request ────────────────────────────────────────

    async _get(url, headers = {}) {
        const response = await fetch(url, { method: 'GET', headers });
        return { status: response.status, data: await response.text() };
    }

    // ─── Public: InnerTube endpoints ─────────────────────────────────

    /**
     * POST /player — Get video streaming data
     */
    async player(videoId, {
        client = WEB_REMIX,
        cpn = null,
        poToken = null,
        signatureTimestamp = 20073,
    } = {}) {
        const context = client.toContext(this._locale, this._visitorData);

        // For TVHTML5, add thirdParty.embedUrl
        if (client.clientName === 'TVHTML5') {
            context.thirdParty = { embedUrl: `https://www.youtube.com/watch?v=${videoId}` };
        }

        const body = playerBody(context, videoId, { cpn, poToken, signatureTimestamp });
        return this._request('player', client, body);
    }

    /**
     * POST /player — No-login player with IOS client
     */
    async noLogInPlayer(videoId, {
        cookie = null,
        visitorData = null,
        poToken = null,
    } = {}) {
        const client = IOS;
        const context = client.toContext(this._locale, null);
        const body = playerBody(context, videoId, { poToken });

        if (poToken) {
            body.serviceIntegrityDimensions = { poToken };
        }

        const headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'Host': 'www.youtube.com',
            'Origin': 'https://www.youtube.com',
            'Sec-Fetch-Mode': 'navigate',
            'User-Agent': client.userAgent,
            'X-YouTube-Client-Name': client.clientName,
            'X-YouTube-Client-Version': client.clientVersion,
        };

        if (cookie) headers['Set-Cookie'] = cookie;
        headers['X-Goog-Visitor-Id'] = visitorData || this._visitorData || '';

        const url = new URL('https://www.youtube.com/youtubei/v1/player');
        url.searchParams.set('prettyPrint', 'false');

        const response = await fetch(url.toString(), {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
        });

        return { status: response.status, data: await response.json() };
    }

    /**
     * POST /search — Search for music
     */
    async search(query, {
        client = WEB_REMIX,
        params = null,
        continuation = null,
    } = {}) {
        const context = client.toContext(this._locale, this._visitorData);
        const body = searchBody(context, query, params);
        const queryParams = {};
        if (continuation) {
            queryParams.continuation = continuation;
            queryParams.ctoken = continuation;
        }
        return this._request('search', client, body, { queryParams });
    }

    /**
     * POST /browse — Browse content (albums, playlists, artists, home, etc.)
     */
    async browse(browseId, {
        client = WEB_REMIX,
        params = null,
        continuation = null,
        setLogin = false,
    } = {}) {
        const context = client.toContext(this._locale, this._visitorData);
        const body = browseBody(context, browseId, { params, continuation });

        const useCookie = setLogin || (this._cookie && this._cookie.length > 0);
        return this._request('browse', client, body, { useCookie });
    }

    /**
     * POST /next — Get related content, queue, lyrics
     */
    async next(videoId, {
        client = WEB_REMIX,
        playlistId = null,
        params = null,
        index = null,
        playlistSetVideoId = null,
        continuation = null,
    } = {}) {
        const context = client.toContext(this._locale, this._visitorData);
        const body = nextBody(context, videoId, {
            playlistId, params, index, playlistSetVideoId, continuation,
        });
        return this._request('next', client, body);
    }

    /**
     * POST /music/get_queue — Get music queue
     */
    async getQueue(videoIds = null, playlistId = null, { client = WEB_REMIX } = {}) {
        const context = client.toContext(this._locale, this._visitorData);
        const body = getQueueBody(context, videoIds, playlistId);
        return this._request('music/get_queue', client, body, { useCookie: false });
    }

    /**
     * POST /music/get_search_suggestions — Get search suggestions
     */
    async getSearchSuggestions(input, { client = WEB_REMIX } = {}) {
        const context = client.toContext(this._locale, this._visitorData);
        const body = getSearchSuggestionsBody(context, input);
        return this._request('music/get_search_suggestions', client, body, { useCookie: false });
    }

    /**
     * POST /like/like — Like a song
     */
    async addToLiked(videoId) {
        const client = WEB_REMIX;
        const context = client.toContext(this._locale, this._visitorData);
        const body = likeBody(context, videoId);
        return this._request('like/like', client, body);
    }

    /**
     * POST /like/removelike — Remove like
     */
    async removeFromLiked(videoId) {
        const client = WEB_REMIX;
        const context = client.toContext(this._locale, this._visitorData);
        const body = likeBody(context, videoId);
        return this._request('like/removelike', client, body);
    }

    /**
     * POST /playlist/create — Create a playlist
     */
    async createPlaylist(title, videoIds = [], opts = {}) {
        const client = WEB_REMIX;
        const context = client.toContext(this._locale, this._visitorData);
        const body = createPlaylistBody(context, title, videoIds, opts);
        return this._request('playlist/create', client, body);
    }

    /**
     * POST /browse/edit_playlist — Edit a playlist
     */
    async editPlaylist(playlistId, actions) {
        const client = WEB_REMIX;
        const context = client.toContext(this._locale, this._visitorData);
        const body = editPlaylistBody(context, playlistId, actions);
        return this._request('browse/edit_playlist', client, body);
    }

    /**
     * POST /account/account_menu — Get account info
     */
    async accountMenu({ client = WEB_REMIX } = {}) {
        const context = client.toContext(this._locale, this._visitorData);
        const body = accountMenuBody(context);
        return this._request('account/account_menu', client, body);
    }

    /**
     * GET YouTube caption
     */
    async getYouTubeCaption(captionUrl) {
        return this._get(captionUrl, { 'Accept': 'text/xml; charset=UTF-8' });
    }

    /**
     * GET Return YouTube Dislike
     */
    async returnYouTubeDislike(videoId) {
        const url = `https://returnyoutubedislikeapi.com/Votes?videoId=${videoId}`;
        const response = await fetch(url, { headers: { 'Accept': 'application/json' } });
        return { status: response.status, data: await response.json() };
    }

    /**
     * GET SponsorBlock skip segments
     */
    async getSkipSegments(videoId) {
        const url = new URL('https://sponsor.ajay.app/api/skipSegments/');
        url.searchParams.set('videoID', videoId);
        for (const cat of ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'preview', 'music_offtopic', 'poi_highlight', 'filler']) {
            url.searchParams.append('category', cat);
        }
        url.searchParams.set('service', 'YouTube');
        const response = await fetch(url.toString(), { headers: { 'Accept': 'application/json' } });
        try {
            return { status: response.status, data: await response.json() };
        } catch {
            return { status: response.status, data: [] };
        }
    }

    /**
     * POST PoToken challenge creation
     */
    async createPoTokenChallenge(requestKey = 'O43z0dpjhgX20SCx4KAo') {
        const headers = {
            'accept': '*/*',
            'origin': 'https://www.youtube.com',
            'content-type': 'application/json+protobuf',
            'x-goog-api-key': 'AIzaSyDyT5W0Jh49F30Pqqtyfdf7pDLFKLJoAnw',
            'x-user-agent': 'grpc-web-javascript/0.1',
            'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
        };

        const response = await fetch(
            'https://jnn-pa.googleapis.com/$rpc/google.internal.waa.v1.Waa/Create',
            { method: 'POST', headers, body: JSON.stringify([requestKey]) },
        );
        return { status: response.status, data: await response.text() };
    }

    /**
     * POST PoToken generation
     */
    async generatePoToken(challenge, requestKey = 'O43z0dpjhgX20SCx4KAo') {
        const headers = {
            'accept': '*/*',
            'origin': 'https://www.youtube.com',
            'content-type': 'application/json+protobuf',
            'x-goog-api-key': 'AIzaSyDyT5W0Jh49F30Pqqtyfdf7pDLFKLJoAnw',
            'x-user-agent': 'grpc-web-javascript/0.1',
            'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
        };

        const response = await fetch(
            'https://jnn-pa.googleapis.com/$rpc/google.internal.waa.v1.Waa/GenerateIT',
            { method: 'POST', headers, body: JSON.stringify([requestKey, challenge]) },
        );
        return { status: response.status, data: await response.text() };
    }

    /**
     * GET Ghost request — scrape YouTube watch page
     */
    async ghostRequest(videoId, playlistId = null) {
        let url = `https://www.youtube.com/watch?v=${videoId}&bpctr=9999999999&has_verified=1`;
        if (playlistId) url += `&list=${playlistId}`;

        const headers = {
            'Connection': 'close',
            'Host': 'www.youtube.com',
            'Cookie': (this._cookie && this._cookie.length > 0) ? this._cookie : 'PREF=hl=en&tz=UTC; SOCS=CAI',
            'Sec-Fetch-Mode': 'navigate',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/94.0.4606.71 Safari/537.36',
        };

        const response = await fetch(url, { headers });
        return { status: response.status, data: await response.text() };
    }

    /**
     * GET Piped streams (external API)
     */
    async pipedStreams(videoId, pipedInstance) {
        const url = `${pipedInstance}/streams/${videoId}`;
        const response = await fetch(url, { headers: { 'Accept': 'application/json' } });
        return { status: response.status, data: await response.json() };
    }
}
