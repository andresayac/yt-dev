/**
 * SimpMusic API — Test script
 * 
 * Run: node test.js
 */

import { YouTube, SearchFilter } from './src/index.js';
// import env 
import 'dotenv/config';


const cookie = process.env.YT_COOKIE || "EMPTY";

const yt = new YouTube({
    cookie,
});





async function main() {
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('  SimpMusic API — InnerTube Test');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log();

    // ─── Test 1: Search ──────────────────────────────────────────────
    console.log('🔍 Test 1: Searching for "Despacito"...');
    try {
        const searchResults = await yt.search('Despacito');
        const tabs = searchResults?.contents?.tabbedSearchResultsRenderer?.tabs;
        const sections = tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents;

        if (sections && sections.length > 0) {
            console.log(`   ✅ Search returned ${sections.length} section(s)`);

            // Try to extract first result info
            const firstSection = sections[0];
            const shelf = firstSection?.musicShelfRenderer || firstSection?.musicCardShelfRenderer;
            if (shelf) {
                const title = shelf?.title?.runs?.[0]?.text;
                console.log(`   📁 First section: "${title || 'Unknown'}"`);
            }
        } else {
            console.log('   ⚠️  No sections in search response');
        }
    } catch (err) {
        console.log(`   ❌ Search failed: ${err.message}`);
    }
    console.log();

    // ─── Test 2: Player ──────────────────────────────────────────────
    const testVideoId = 'dQw4w9WgXcQ'; // Rick Astley - Never Gonna Give You Up
    console.log(`🎵 Test 2: Getting player for videoId="${testVideoId}"...`);
    try {
        const playerData = await yt.player(testVideoId);

        const title = playerData?.videoDetails?.title;
        const author = playerData?.videoDetails?.author;
        const duration = playerData?.videoDetails?.lengthSeconds;

        console.log(`   📌 Title: "${title || 'Unknown'}"`);
        console.log(`   👤 Author: "${author || 'Unknown'}"`);
        console.log(`   ⏱️  Duration: ${duration ? `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, '0')}` : 'Unknown'}`);

        // Check streaming data
        const streamingData = playerData?.streamingData;
        if (streamingData) {
            const adaptiveCount = streamingData.adaptiveFormats?.length || 0;
            const regularCount = streamingData.formats?.length || 0;
            console.log(`   🎶 Adaptive formats: ${adaptiveCount}`);
            console.log(`   📺 Regular formats: ${regularCount}`);

            // Get best audio stream
            const bestAudio = yt.getBestAudioStream(playerData);
            if (bestAudio) {
                console.log(`   🔊 Best audio: itag=${bestAudio.itag}, bitrate=${bestAudio.bitrate}, mime=${bestAudio.mimeType}`);
                if (bestAudio.url) {
                    console.log(`   🔗 Has direct URL: ✅`);
                } else if (bestAudio.signatureCipher) {
                    console.log(`   🔗 Has signatureCipher (needs decryption): ⚠️`);
                }
            } else {
                console.log('   ⚠️  No audio streams found');
            }
        } else {
            console.log(`   ⚠️  No streamingData (playability: ${playerData?.playabilityStatus?.status || 'Unknown'})`);
            if (playerData?.playabilityStatus?.reason) {
                console.log(`   💬 Reason: ${playerData.playabilityStatus.reason}`);
            }
        }
    } catch (err) {
        console.log(`   ❌ Player failed: ${err.message}`);
    }
    console.log();

    // ─── Test 3: Search Suggestions ──────────────────────────────────
    console.log('💡 Test 3: Getting search suggestions for "bad bun"...');
    try {
        const suggestions = await yt.getSearchSuggestions('bad bun');
        const contents = suggestions?.contents;
        if (contents && contents.length > 0) {
            const items = contents[0]?.searchSuggestionsSectionRenderer?.contents || [];
            const texts = items
                .map(i => i?.searchSuggestionRenderer?.suggestion?.runs?.map(r => r.text).join(''))
                .filter(Boolean)
                .slice(0, 5);
            console.log(`   ✅ Got ${texts.length} suggestion(s):`);
            texts.forEach(t => console.log(`      → ${t}`));
        } else {
            console.log('   ⚠️  No suggestions returned');
        }
    } catch (err) {
        console.log(`   ❌ Suggestions failed: ${err.message}`);
    }
    console.log();

    // ─── Test 4: Return YouTube Dislike ──────────────────────────────
    console.log(`👎 Test 4: Getting dislike count for "${testVideoId}"...`);
    try {
        const dislike = await yt.getDislikeCount(testVideoId);
        console.log(`   👍 Likes: ${dislike.likes?.toLocaleString() || 'N/A'}`);
        console.log(`   👎 Dislikes: ${dislike.dislikes?.toLocaleString() || 'N/A'}`);
        console.log(`   👁️  Views: ${dislike.viewCount?.toLocaleString() || 'N/A'}`);
    } catch (err) {
        console.log(`   ❌ Dislike API failed: ${err.message}`);
    }
    console.log();

    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('  All tests completed!');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
}

main().catch(console.error);
