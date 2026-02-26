/**
 * Request body builders for InnerTube API endpoints.
 * Each function returns a plain JS object ready to be JSON.stringify'd.
 */

/**
 * Build a /player request body
 */
export function playerBody(context, videoId, {
    cpn = null,
    poToken = null,
    contentCheckOk = false,
    racyCheckOk = false,
    signatureTimestamp = 20073,
    html5Preference = 'HTML5_PREF_WANTS',
} = {}) {
    const body = {
        context,
        videoId,
        contentCheckOk,
        racyCheckOk,
        playbackContext: {
            contentPlaybackContext: {
                html5Preference,
                signatureTimestamp,
            },
        },
    };

    if (cpn) body.cpn = cpn;
    if (poToken) {
        body.serviceIntegrityDimensions = { poToken };
    }

    return body;
}

/**
 * Build a /search request body
 */
export function searchBody(context, query, params = null) {
    const body = { context, query };
    if (params) body.params = params;
    return body;
}

/**
 * Build a /browse request body
 */
export function browseBody(context, browseId, {
    params = null,
    continuation = null,
    formData = null,
    enablePersistentPlaylistPanel = null,
    isAudioOnly = null,
    tunerSettingValue = null,
    playlistId = null,
} = {}) {
    const body = { context };

    if (browseId) body.browseId = browseId;
    if (params) body.params = params;
    if (continuation) body.continuation = continuation;
    if (formData) body.formData = formData;
    if (enablePersistentPlaylistPanel !== null) body.enablePersistentPlaylistPanel = enablePersistentPlaylistPanel;
    if (isAudioOnly !== null) body.isAudioOnly = isAudioOnly;
    if (tunerSettingValue) body.tunerSettingValue = tunerSettingValue;
    if (playlistId) body.playlistId = playlistId;

    return body;
}

/**
 * Build a /next request body
 */
export function nextBody(context, videoId, {
    playlistId = null,
    params = null,
    index = null,
    playlistSetVideoId = null,
    continuation = null,
} = {}) {
    const body = { context };

    if (videoId) body.videoId = videoId;
    if (playlistId) body.playlistId = playlistId;
    if (params) body.params = params;
    if (index !== null) body.index = index;
    if (playlistSetVideoId) body.playlistSetVideoId = playlistSetVideoId;
    if (continuation) body.continuation = continuation;

    return body;
}

/**
 * Build a /music/get_queue request body
 */
export function getQueueBody(context, videoIds = null, playlistId = null) {
    const body = { context };
    if (videoIds) body.videoIds = videoIds;
    if (playlistId) body.playlistId = playlistId;
    return body;
}

/**
 * Build a /music/get_search_suggestions request body
 */
export function getSearchSuggestionsBody(context, input) {
    return { context, input };
}

/**
 * Build a /like/like or /like/removelike request body
 */
export function likeBody(context, videoId) {
    return {
        context,
        target: { videoId },
    };
}

/**
 * Build a /browse/edit_playlist request body
 */
export function editPlaylistBody(context, playlistId, actions) {
    return {
        context,
        playlistId: playlistId.startsWith('VL') ? playlistId.slice(2) : playlistId,
        actions,
    };
}

/**
 * Build a /playlist/create request body
 */
export function createPlaylistBody(context, title, videoIds = [], {
    description = null,
    privacyStatus = null,
} = {}) {
    const body = { context, title, videoIds };
    if (description) body.description = description;
    if (privacyStatus) body.privacyStatus = privacyStatus;
    return body;
}

/**
 * Build a /account/account_menu request body
 */
export function accountMenuBody(context) {
    return { context };
}
