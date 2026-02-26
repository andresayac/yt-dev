import { YtmusicClient } from './YtmusicClient.js';
import { WEB_REMIX, TVHTML5, IOS, CLIENTS } from './models/YouTubeClient.js';
import { generateCPN } from './utils.js';
import {
    parseSignatureCipher, getStreamUrl, testStreamUrl,
    buildSignedUrl, extractPlayerJsUrl, extractCipherFunction,
} from './cipher.js';

/**
 * YouTube — High-level facade for InnerTube API.
 * Equivalent to YouTube.java in the Android project.
 * 
 * Provides clean methods with response parsing for common operations.
 */
export class YouTube {
    constructor(opts = {}) {
        this._ytmusic = new YtmusicClient(opts);
        this._cipherFn = null; // cached cipher function
        this._playerJsUrl = null;
    }

    // ─── Configuration ───────────────────────────────────────────────

    setCookie(cookie) { this._ytmusic.setCookie(cookie); }
    setLocale(locale) { this._ytmusic.setLocale(locale); }
    setVisitorData(visitorData) { this._ytmusic.setVisitorData(visitorData); }
    setProxy(proxy) { this._ytmusic.setProxy(proxy); }

    get cookie() { return this._ytmusic.cookie; }
    get locale() { return this._ytmusic.locale; }
    get visitorData() { return this._ytmusic.visitorData; }

    /** Access the low-level client directly if needed */
    get client() { return this._ytmusic; }

    // ─── Search ──────────────────────────────────────────────────────

    /**
     * Search YouTube Music
     * @param {string} query - Search query
     * @param {string|null} filter - Search filter params (e.g. FILTER_SONG)
     * @returns {Promise<object>} - Raw search response
     */
    async search(query, filter = null) {
        const { data } = await this._ytmusic.search(query, { params: filter });
        return data;
    }

    /**
     * Continue a search with a continuation token
     */
    async searchContinuation(continuation) {
        const { data } = await this._ytmusic.search(null, { continuation });
        return data;
    }

    // ─── Player ──────────────────────────────────────────────────────

    /**
     * Get video player data (streaming URLs, video details, etc.)
     * 
     * Fallback chain:
     * 1. WEB_REMIX (primary) — may return signatureCipher
     * 2. TVHTML5 — if WEB_REMIX has no streamingData
     * 3. IOS (via noLogInPlayer) — returns direct URLs, no signatureCipher
     * 
     * @param {string} videoId 
     * @param {object} opts - { playlistId, noLogIn, client, preferDirectUrls }
     * @returns {Promise<object>} - Player response with streamingData, videoDetails
     */
    async player(videoId, {
        playlistId = null,
        noLogIn = false,
        client = WEB_REMIX,
        preferDirectUrls = false,
    } = {}) {
        const cpn = generateCPN();

        // If caller explicitly wants direct URLs, go straight to IOS
        if (preferDirectUrls) {
            const { data: iosData } = await this._ytmusic.noLogInPlayer(videoId);
            if (iosData.streamingData) {
                return iosData;
            }
        }

        // Try primary client first
        const { data } = await this._ytmusic.player(videoId, { client, cpn });

        // If streamingData is missing, try TVHTML5
        if (!data.streamingData && client.clientName !== 'TVHTML5') {
            const { data: tvData } = await this._ytmusic.player(videoId, { client: TVHTML5, cpn });
            if (tvData.streamingData) {
                return tvData;
            }
        }

        // If streams have signatureCipher (no direct URL), fall back to IOS 
        // which returns direct URLs without needing cipher decryption
        if (data.streamingData) {
            const hasSignatureCipher = data.streamingData.adaptiveFormats?.some(
                f => f.signatureCipher && !f.url
            );
            if (hasSignatureCipher) {
                const { data: iosData } = await this._ytmusic.noLogInPlayer(videoId);
                if (iosData.streamingData) {
                    // IOS has direct URLs — use those but keep videoDetails from primary
                    iosData.videoDetails = iosData.videoDetails || data.videoDetails;
                    return iosData;
                }
            }
        }

        // If no data and noLogIn, try IOS as last resort
        if (!data.streamingData && noLogIn) {
            const { data: iosData } = await this._ytmusic.noLogInPlayer(videoId);
            if (iosData.streamingData) {
                return iosData;
            }
        }

        return data;
    }

    /**
     * Get the best audio stream URL from a player response
     * @param {object} playerResponse - Response from player()
     * @returns {{ url: string, mimeType: string, bitrate: number, itag: number }|null}
     */
    getBestAudioStream(playerResponse) {
        const formats = playerResponse?.streamingData?.adaptiveFormats
            || playerResponse?.streamingData?.formats
            || [];

        // Filter audio-only formats and sort by bitrate (highest first)
        const audioFormats = formats
            .filter(f => f.mimeType?.startsWith('audio/'))
            .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

        if (audioFormats.length === 0) return null;

        const best = audioFormats[0];
        return {
            url: best.url || null,
            signatureCipher: best.signatureCipher || null,
            mimeType: best.mimeType,
            bitrate: best.bitrate,
            itag: best.itag,
            contentLength: best.contentLength,
            approxDurationMs: best.approxDurationMs,
        };
    }

    /**
     * Get ALL audio streams with their resolved URLs (decrypted if needed).
     * If WEB_REMIX returns signatureCipher, automatically retries with IOS client
     * which returns direct URLs.
     * @param {string} videoId
     * @returns {Promise<Array<{ itag, mimeType, bitrate, url, audioQuality }>>}
     */
    async getDecryptedStreams(videoId) {
        // Step 1: Get player response (uses WEB_REMIX + fallback chain)
        let playerResponse = await this.player(videoId);
        let formats = playerResponse?.streamingData?.adaptiveFormats || [];
        let audioFormats = formats.filter(f => f.mimeType?.startsWith('audio/'));

        if (audioFormats.length === 0) return [];

        // Step 2: If we got signatureCipher, try IOS directly for direct URLs
        const hasSignatureCipher = audioFormats.some(f => f.signatureCipher && !f.url);

        if (hasSignatureCipher) {
            console.log('[Streams] signatureCipher detected, retrying with IOS client...');
            const { data: iosData } = await this._ytmusic.noLogInPlayer(videoId);
            const iosFormats = iosData?.streamingData?.adaptiveFormats || [];
            const iosAudio = iosFormats.filter(f => f.mimeType?.startsWith('audio/'));
            const iosHasDirectUrls = iosAudio.some(f => f.url);

            if (iosHasDirectUrls) {
                console.log('[Streams] ✅ IOS returned direct URLs');
                audioFormats = iosAudio;
            } else {
                console.log('[Streams] ⚠️ IOS also returned signatureCipher, trying cipher decryption...');
                // Fall through to cipher decryption below
                if (!this._cipherFn) {
                    await this._loadCipherFunction(videoId);
                }
            }
        }

        // Step 3: Build working URLs
        const results = [];
        for (const format of audioFormats) {
            const streamInfo = getStreamUrl(format);
            if (!streamInfo) continue;

            let finalUrl = streamInfo.url;

            if (streamInfo.needsDecryption && this._cipherFn) {
                const decryptedSig = this._cipherFn(streamInfo.signature);
                finalUrl = buildSignedUrl(streamInfo.url, decryptedSig, streamInfo.signatureParam);
            }

            results.push({
                itag: format.itag,
                mimeType: format.mimeType,
                bitrate: format.bitrate,
                audioQuality: format.audioQuality,
                contentLength: format.contentLength,
                approxDurationMs: format.approxDurationMs,
                url: finalUrl,
                needsDecryption: streamInfo.needsDecryption,
            });
        }

        return results;
    }

    /**
     * Test all audio stream URLs for a video. Returns test results with HTTP status codes.
     * @param {string} videoId
     * @returns {Promise<Array<{ itag, mimeType, bitrate, status, ok }>>}
     */
    async testStreams(videoId) {
        const streams = await this.getDecryptedStreams(videoId);
        const results = [];

        console.log(streams);
        for (const stream of streams) {
            const test = await testStreamUrl(stream.url);
            results.push({
                itag: stream.itag,
                mimeType: stream.mimeType,
                bitrate: stream.bitrate,
                audioQuality: stream.audioQuality,
                status: test.status,
                ok: test.ok,
                contentType: test.contentType,
                error: test.error,
            });
        }

        return results;
    }

    /**
     * @private Load the cipher function from YouTube's player JS
     */
    async _loadCipherFunction(videoId) {
        try {
            // Step 1: Scrape the watch page to get player JS URL
            const { data: html } = await this._ytmusic.ghostRequest(videoId);
            const playerJsUrl = extractPlayerJsUrl(html);

            if (!playerJsUrl) {
                console.error('[Cipher] Could not find player JS URL');
                return;
            }

            this._playerJsUrl = playerJsUrl;
            console.log(`[Cipher] Player JS: ${playerJsUrl}`);

            // Step 2: Download the player JS
            const response = await fetch(playerJsUrl);
            const playerJs = await response.text();

            // Step 3: Extract the cipher function
            this._cipherFn = extractCipherFunction(playerJs);

            if (this._cipherFn) {
                console.log('[Cipher] ✅ Cipher function extracted successfully');
            } else {
                console.error('[Cipher] ❌ Could not extract cipher function');
            }
        } catch (err) {
            console.error('[Cipher] Error loading cipher:', err.message);
        }
    }

    // ─── Browse ──────────────────────────────────────────────────────

    /**
     * Browse content by browseId
     * @param {string} browseId - e.g., "FEmusic_home", "VL{playlistId}", "UC{channelId}"
     */
    async browse(browseId, opts = {}) {
        const { data } = await this._ytmusic.browse(browseId, opts);
        return data;
    }

    /**
     * Get album details
     * @param {string} browseId - Album browseId (e.g., "MPREb_xxx")
     */
    async getAlbum(browseId) {
        const { data } = await this._ytmusic.browse(browseId, { params: 'wAEB' });
        return data;
    }

    /**
     * Get artist page
     * @param {string} browseId - Artist browseId (e.g., "UC_xxx") 
     */
    async getArtist(browseId) {
        const { data } = await this._ytmusic.browse(browseId);
        return data;
    }

    /**
     * Get playlist details
     * @param {string} browseId - Playlist browseId (e.g., "VLPL_xxx")
     */
    async getPlaylist(browseId) {
        const { data } = await this._ytmusic.browse(browseId, { params: 'wAEB' });
        return data;
    }

    /**
     * Get home page content
     */
    async getHome() {
        const { data } = await this._ytmusic.browse('FEmusic_home');
        return data;
    }

    // ─── Next (Queue / Related) ──────────────────────────────────────

    /**
     * Get next/queue/related content for a video
     */
    async next(videoId, { playlistId = null, index = null, continuation = null } = {}) {
        const { data } = await this._ytmusic.next(videoId, { playlistId, index, continuation });
        return data;
    }

    // ─── Search Suggestions ──────────────────────────────────────────

    /**
     * Get search suggestions as you type
     */
    async getSearchSuggestions(input) {
        const { data } = await this._ytmusic.getSearchSuggestions(input);
        return data;
    }

    // ─── Queue ───────────────────────────────────────────────────────

    /**
     * Get queue for video IDs or a playlist
     */
    async getQueue(videoIds = null, playlistId = null) {
        const { data } = await this._ytmusic.getQueue(videoIds, playlistId);
        return data;
    }

    // ─── Likes ───────────────────────────────────────────────────────

    async addToLiked(videoId) {
        const { data } = await this._ytmusic.addToLiked(videoId);
        return data;
    }

    async removeFromLiked(videoId) {
        const { data } = await this._ytmusic.removeFromLiked(videoId);
        return data;
    }

    // ─── Playlist Management ─────────────────────────────────────────

    async createPlaylist(title, videoIds = [], opts = {}) {
        const { data } = await this._ytmusic.createPlaylist(title, videoIds, opts);
        return data;
    }

    async editPlaylist(playlistId, actions) {
        const { data } = await this._ytmusic.editPlaylist(playlistId, actions);
        return data;
    }

    async addToPlaylist(playlistId, videoId) {
        return this.editPlaylist(playlistId, [{
            action: 'ACTION_ADD_VIDEO',
            addedVideoId: videoId,
        }]);
    }

    async removeFromPlaylist(playlistId, videoId, setVideoId) {
        return this.editPlaylist(playlistId, [{
            action: 'ACTION_REMOVE_VIDEO',
            removedVideoId: videoId,
            setVideoId,
        }]);
    }

    async renamePlaylist(playlistId, newName) {
        return this.editPlaylist(playlistId, [{
            action: 'ACTION_SET_PLAYLIST_NAME',
            playlistName: newName,
        }]);
    }

    // ─── Account ─────────────────────────────────────────────────────

    async getAccountInfo() {
        const { data } = await this._ytmusic.accountMenu();
        return data;
    }

    // ─── External APIs ───────────────────────────────────────────────

    async getSkipSegments(videoId) {
        const { data } = await this._ytmusic.getSkipSegments(videoId);
        return data;
    }

    async getDislikeCount(videoId) {
        const { data } = await this._ytmusic.returnYouTubeDislike(videoId);
        return data;
    }

    async getPipedStreams(videoId, pipedInstance = 'https://pipedapi.kavin.rocks') {
        const { data } = await this._ytmusic.pipedStreams(videoId, pipedInstance);
        return data;
    }

    // ─── Captions ────────────────────────────────────────────────────

    async getCaption(captionUrl) {
        const { data } = await this._ytmusic.getYouTubeCaption(captionUrl);
        return data;
    }
}

// ─── Search Filters ──────────────────────────────────────────────────

export const SearchFilter = {
    SONG: 'EgWKAQIIAWoIEBAQERADEBU%3D',
    VIDEO: 'EgWKAQIQAWoIEBAQERADEBU%3D',
    ALBUM: 'EgWKAQIYAWoIEBAQERADEBU%3D',
    ARTIST: 'EgWKAQIgAWoIEBAQERADEBU%3D',
    FEATURED_PLAYLIST: 'EgWKAQIoAWoIEBAQERADEBU%3D',
    COMMUNITY_PLAYLIST: 'EgWKAQIoAWoIEBAQERADEBU%3D',
    PODCAST: 'EgWKAQJQAWoIEBAQERADEBU%3D',
};
