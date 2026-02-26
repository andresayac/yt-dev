/**
 * YouTubeClient — Defines identities for InnerTube API requests.
 * Each client simulates a different YouTube application (Web, Android, iOS, TV, etc.)
 */
export class YouTubeClient {
    constructor({
        clientName,
        clientVersion,
        apiKey,
        userAgent,
        osVersion = null,
        referer = null,
        deviceMake = null,
        deviceModel = null,
        osName = null,
        timeZone = null,
        utcOffsetMinutes = null,
        xClientName = null,
    }) {
        this.clientName = clientName;
        this.clientVersion = clientVersion;
        this.apiKey = apiKey;
        this.userAgent = userAgent;
        this.osVersion = osVersion;
        this.referer = referer;
        this.deviceMake = deviceMake;
        this.deviceModel = deviceModel;
        this.osName = osName;
        this.timeZone = timeZone;
        this.utcOffsetMinutes = utcOffsetMinutes;
        this.xClientName = xClientName;
    }

    /**
     * Build the InnerTube `context` object for this client
     * @param {{ gl: string, hl: string }} locale
     * @param {string|null} visitorData
     * @returns {object}
     */
    toContext(locale, visitorData = null) {
        const client = {
            clientName: this.clientName,
            clientVersion: this.clientVersion,
            userAgent: this.userAgent,
            gl: locale.gl,
            hl: locale.hl,
        };

        if (this.deviceMake) client.deviceMake = this.deviceMake;
        if (this.deviceModel) client.deviceModel = this.deviceModel;
        if (visitorData) client.visitorData = visitorData;
        if (this.osName) client.osName = this.osName;
        if (this.osVersion) client.osVersion = this.osVersion;
        if (this.timeZone) client.timeZone = this.timeZone;
        if (this.utcOffsetMinutes !== null) client.utcOffsetMinutes = this.utcOffsetMinutes;

        return { client };
    }
}

// ─── User Agent strings ──────────────────────────────────────────────

const UA_WEB = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const UA_ANDROID = 'com.google.android.apps.youtube.music/7.27.52 (Linux; U; Android 11) gzip';
const UA_IOS = 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)';
const UA_MWEB = 'Mozilla/5.0 (iPad; CPU OS 16_7_10 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1,gzip(gfe)';

const REFERER_YTM = 'https://music.youtube.com/';

// ─── Client instances ────────────────────────────────────────────────

/** YouTube Music Web — primary client for most operations */
export const WEB_REMIX = new YouTubeClient({
    clientName: 'WEB_REMIX',
    clientVersion: '1.20250310.01.00',
    apiKey: 'AIzaSyC9XL3ZjWddXya6X74dJoCTL-WEYFDNX30',
    userAgent: UA_WEB,
    referer: REFERER_YTM,
});

/** Standard YouTube Web */
export const WEB = new YouTubeClient({
    clientName: 'WEB',
    clientVersion: '2.20250312.04.00',
    apiKey: 'AIzaSyC9XL3ZjWddXya6X74dJoCTL-WEYFDNX3',
    userAgent: UA_WEB,
});

/** Embedded player — used for obtaining stream URLs */
export const WEB_EMBEDDED = new YouTubeClient({
    clientName: 'WEB_EMBEDDED_PLAYER',
    clientVersion: '1.20250310.01.00',
    apiKey: 'AIzaSyC9XL3ZjWddXya6X74dJoCTL-WEYFDNX30',
    userAgent: UA_WEB,
    referer: REFERER_YTM,
});

/** YouTube Music Android app */
export const ANDROID_MUSIC = new YouTubeClient({
    clientName: 'ANDROID_MUSIC',
    clientVersion: '7.27.52',
    apiKey: 'AIzaSyAOghZGza2MQSZkY_zfZ370N-PUdXEo8AI',
    userAgent: UA_ANDROID,
    osVersion: '11',
    osName: 'Android',
    xClientName: 21,
});

/** Standard YouTube Android app */
export const ANDROID = new YouTubeClient({
    clientName: 'ANDROID',
    clientVersion: '17.13.3',
    apiKey: 'AIzaSyA8eiZmM1FaDVjRy-df2KTyQ_vz_yYM39w',
    userAgent: UA_ANDROID,
});

/** YouTube iOS app */
export const IOS = new YouTubeClient({
    clientName: 'IOS',
    clientVersion: '19.45.4',
    apiKey: 'AIzaSyB-63vPrdThhKuerbB2N_l7Kwwcxj6yUAc',
    userAgent: UA_IOS,
    osVersion: '17.5.1.21F90',
    deviceMake: 'Apple',
    deviceModel: 'iPhone16,2',
    osName: 'iPhone',
    timeZone: 'UTC',
    utcOffsetMinutes: 0,
    xClientName: 5,
});

/** Smart TV HTML5 */
export const TVHTML5 = new YouTubeClient({
    clientName: 'TVHTML5',
    clientVersion: '7.20250312.16.00',
    apiKey: 'AIzaSyDCU8hByM-4DrUqRUYnGn-3llEO78bcxq8',
    userAgent: 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.5) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/5.0 Chrome/85.0.4183.93 TV Safari/537.36',
});

/** Smart TV embedded player */
export const TVHTML5_SIMPLY = new YouTubeClient({
    clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER',
    clientVersion: '2.0',
    apiKey: 'AIzaSyDCU8hByM-4DrUqRUYnGn-3llEO78bcxq8',
    userAgent: 'Mozilla/5.0 (PlayStation; PlayStation 4/12.00) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.4 Safari/605.1.15',
});

/** Mobile Web */
export const MWEB = new YouTubeClient({
    clientName: 'MWEB',
    clientVersion: '2.20241202.07.00',
    apiKey: 'AIzaSyC9XL3ZjWddXya6X74dJoCTL-WEYFDNX3',
    userAgent: UA_MWEB,
    timeZone: 'UTC',
    utcOffsetMinutes: 0,
    xClientName: 2,
});

/** Map of all clients by name for lookup */
export const CLIENTS = {
    WEB_REMIX,
    WEB,
    WEB_EMBEDDED,
    ANDROID_MUSIC,
    ANDROID,
    IOS,
    TVHTML5,
    TVHTML5_SIMPLY,
    MWEB,
};
