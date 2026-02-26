/**
 * Stream URL Test — Tests if audio stream URLs return 200/206
 * 
 * Run: node test_streams.js
 * 
 * This script:
 * 1. Gets player response with your cookie
 * 2. Extracts the cipher from YouTube's player JS
 * 3. Descrambles the signatureCipher signatures
 * 4. Tests each audio stream URL with HEAD request
 * 5. Shows which ones return 200/206 (working) vs 403 (blocked)
 */

import { YouTube } from './src/index.js';

import 'dotenv/config';

const cookie = process.env.YT_COOKIE || "EMPTY";

const yt = new YouTube({ cookie });

async function main() {
    const videoId = '9qnqYL0eNNI';

    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`  Stream URL Test — videoId: ${videoId}`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log();

    console.log('📥 Step 1: Getting player response...');
    console.log('🔑 Step 2: Extracting cipher from player JS...');
    console.log('🔓 Step 3: Descrambling signatures...');
    console.log('🧪 Step 4: Testing each audio stream URL...');
    console.log();

    const results = await yt.testStreams(videoId);

    console.log();
    console.log('═══════════════════════════════════════════');
    console.log('  Results');
    console.log('═══════════════════════════════════════════');
    console.log();

    // counter time execution
    const start = Date.now();


    for (const r of results) {
        const icon = r.ok ? '✅' : '❌';
        const codec = r.mimeType?.split('codecs="')[1]?.replace('"', '') || '?';
        const quality = r.audioQuality?.replace('AUDIO_QUALITY_', '') || '?';
        const kbps = Math.round(r.bitrate / 1000);

        console.log(`${icon} itag=${r.itag}  ${quality.padEnd(8)} ${kbps}kbps  ${codec.padEnd(8)}  → HTTP ${r.status} ${r.error || ''}`);
    }

    const end = Date.now();
    const time = end - start;
    console.log();
    console.log(`⏱️  Time execution: ${time}ms`);
    console.log();

    const okCount = results.filter(r => r.ok).length;
    console.log();
    console.log(`📊 ${okCount}/${results.length} streams returned 200/206`);
    console.log();


}

main().catch(console.error);
