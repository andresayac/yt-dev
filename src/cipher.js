/**
 * SignatureCipher — Utilities for parsing and decrypting YouTube's
 * signatureCipher/signature-protected stream URLs.
 * 
 * The ES6 player JS uses a complex state-machine cipher (Gf function)
 * that can't be extracted via simple regex. Instead, we extract the
 * relevant functions and evaluate them in a sandboxed VM context.
 */

import { createContext, Script } from 'vm';

// ─── Basic parsing utilities ──────────────────────────────────────

/**
 * Parse a signatureCipher string into its components
 * @param {string} cipher - The signatureCipher value
 * @returns {{ signature: string, signatureParam: string, url: string }}
 */
export function parseSignatureCipher(cipher) {
    const params = new URLSearchParams(cipher);
    return {
        signature: params.get('s'),
        signatureParam: params.get('sp') || 'sig',
        url: params.get('url'),
    };
}

/**
 * Get the usable URL from a format object
 */
export function getStreamUrl(format) {
    if (format.url) {
        return { url: format.url, needsDecryption: false };
    }

    if (format.signatureCipher) {
        const { signature, signatureParam, url } = parseSignatureCipher(format.signatureCipher);
        return { url, needsDecryption: true, signature, signatureParam };
    }

    return null;
}

/**
 * Test if a stream URL is accessible (returns 200 or 206)
 */
export async function testStreamUrl(url) {
    try {
        const response = await fetch(url, {
            method: 'HEAD',
            headers: {
                'Range': 'bytes=0-1',
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
            },
            redirect: 'follow',
        });

        return {
            status: response.status,
            ok: response.status === 200 || response.status === 206,
            contentLength: response.headers.get('content-length'),
            contentType: response.headers.get('content-type'),
        };
    } catch (err) {
        return { status: 0, ok: false, error: err.message };
    }
}

/**
 * Build a URL by appending the signature
 */
export function buildSignedUrl(url, signature, signatureParam = 'sig') {
    const urlObj = new URL(url);
    urlObj.searchParams.set(signatureParam, signature);
    return urlObj.toString();
}

// ─── Player JS extraction ─────────────────────────────────────────

/**
 * Extract the player JS URL from a YouTube watch page HTML
 */
export function extractPlayerJsUrl(html) {
    const match = html.match(/\/s\/player\/([a-zA-Z0-9_-]+)\/player_ias\.vflset\/[a-zA-Z_]+\/base\.js/);
    if (match) return `https://www.youtube.com${match[0]}`;

    // ES6 variant
    const match2 = html.match(/\/s\/player\/([a-zA-Z0-9_-]+)\/player_es6\.vflset\/[a-zA-Z_]+\/base\.js/);
    if (match2) return `https://www.youtube.com${match2[0]}`;

    const match3 = html.match(/"jsUrl":"(\/s\/player\/[^"]+)"/);
    if (match3) return `https://www.youtube.com${match3[1]}`;

    return null;
}

// ─── ES6 Cipher extraction (eval-based) ───────────────────────────

/**
 * Extract the cipher function from YouTube's ES6 player JS.
 * 
 * The modern player uses a state-machine cipher (function Gf) with:
 * - A string lookup table (q array)
 * - A helper object (zu) with splice/reverse/swap operations
 * - A main cipher function (Ox) that encodes the operation sequence
 *
 * We extract these components and evaluate them in a sandboxed VM.
 * 
 * @param {string} playerJs - The full player JS source code
 * @returns {{ descramble: Function, nTransform: Function|null } | null}
 */
export function extractCipherFunction(playerJs) {
    // Try ES6 eval-based approach first
    const evalResult = _extractCipherViaEval(playerJs);
    if (evalResult) return evalResult;

    // Fallback: try classic regex-based approach for older player JS
    const classicResult = _extractClassicCipher(playerJs);
    return classicResult;
}

/**
 * @private Extract cipher by evaluating the relevant code sections in a VM sandbox
 */
function _extractCipherViaEval(playerJs) {
    try {
        // Step 1: Extract the q array definition
        const qMatch = playerJs.match(/var q='([^']*)'\s*\.split\("\}"\)/);
        if (!qMatch) return null;

        const q = qMatch[1].split('}');

        // Step 2: Find the zu helper object (contains splice/reverse/swap)
        // Pattern: var zu={...function(r,n){var u=r[0]...}};
        const zuMatch = playerJs.match(/var (\w+)=\{(\w+):function\(\w,\w\)\{\w\[\w\[\d+\]\]\(0,\w\)\},\s*(\w+):function\(\w\)\{\w\[\w\[\d+\]\]\(\)\},\s*(\w+):function\(\w,\w\)\{var \w=\w\[0\]/);

        if (!zuMatch) {
            // Try to find it via the swap pattern
            const swapIdx = playerJs.indexOf('var u=r[0];r[0]=r[n%r[q[');
            if (swapIdx < 0) return null;

            // Go backward to find the var declaration start
            let objStart = playerJs.lastIndexOf('var ', swapIdx);
            // Go forward to find the closing of the object
            let objEnd = playerJs.indexOf('}};', swapIdx);
            if (objStart < 0 || objEnd < 0) return null;

            objEnd += 3;
            const zuCode = playerJs.substring(objStart, objEnd);
            const zuNameMatch = zuCode.match(/var (\w+)=/);
            if (!zuNameMatch) return null;
            const zuName = zuNameMatch[1];

            // Step 3: Find the Gf function that contains the cipher ops
            const gfMatch = playerJs.match(/(\w+)=function\(\w,\w,\w,\w?,\w?,\w?,\w?,\w?,\w?\)\{var \w;\(\w>>\d+&\d+\)==\d+&&/);
            if (!gfMatch) return null;
            const gfName = gfMatch[1];

            // Find full Gf function
            const gfStart = playerJs.indexOf(`${gfName}=function(`);
            let gfEnd = playerJs.indexOf(';\n', gfStart);
            if (gfEnd < 0) gfEnd = playerJs.indexOf('};\n', gfStart) + 2;
            const gfCode = playerJs.substring(gfStart, gfEnd + 1);

            // Step 4: Find the Ox function that contains the operation sequence
            const oxMatch = playerJs.match(/(\w+)=function\(\w,\w,\w\)\{\(\w\|\d+\)>>\d+==\d+&&\w\[\w\[\d+\]\]\(\w\[\w\[\d+\]\],0,\w\)/);
            let oxCode = '';
            let oxName = '';
            if (oxMatch) {
                oxName = oxMatch[1];
                const oxStart = playerJs.indexOf(`${oxName}=function(`);
                let oxEnd = playerJs.indexOf(';\n', oxStart);
                if (oxEnd < 0) oxEnd = playerJs.indexOf('};\n', oxStart) + 2;
                oxCode = playerJs.substring(oxStart, oxEnd + 1);
            }

            // Step 5: Find the $t1 function (calls Gf with operations)  
            const st1Match = playerJs.match(/(\w+)=function\(\w,\w\)\{return \w+\[\w\[\d+\]\]\(this,\d+,\w,\w\)\}/);

            // Step 6: Find the main descramble function that calls $t1/Ox
            // This is the function that takes a string, splits it, applies operations, and joins
            // In ES6 this is typically one of the functions declared after q array

            // Look for the function that handles the signature string
            // It will contain calls like: functionName(array, number)
            // where functionName is one of the q-referenced operations

            // Instead of trying to trace the function chain, let's use a
            // more direct approach: evaluate the core functions and expose them
            return _buildCipherFromComponents(q, zuCode, zuName, gfCode, gfName, oxCode, oxName, playerJs);
        }

        return null;
    } catch (err) {
        console.error('[Cipher] Eval extraction failed:', err.message);
        return null;
    }
}

/**
 * @private Build a working cipher function from extracted components
 */
function _buildCipherFromComponents(q, zuCode, zuName, gfCode, gfName, oxCode, oxName, fullJs) {
    try {
        // The actual cipher sequence is encoded in the Ox function's giant array
        // We need to find the function that's called by the URL processing code
        // that takes a signature string, splits it, applies operations, and returns the result

        // Search for the actual decipher function that's called for 'signatureCipher'
        // Look for a function that:
        // 1. Takes a string
        // 2. Splits it with split("")
        // 3. Applies operations from zu/Gf
        // 4. Returns joined string

        // In the modern player, the decipher is done via the Ox function 
        // which is called from the URL handling code with the signature array

        // Let's construct a sandbox that can run the cipher
        const sandbox = {
            q,
            console: { log: () => { }, error: () => { } },
            g: { nr: class extends Error { } },
            Math,
            Array,
            Object,
            String,
            Number,
            parseInt,
            decodeURIComponent,
            encodeURIComponent,
        };

        const ctx = createContext(sandbox);

        // Define q in the sandbox
        const qDef = `var q = ${JSON.stringify(q)};`;

        // We need to provide the helper objects too
        // Build self-contained code
        let code = qDef + '\n';
        code += zuCode + '\n';
        code += gfCode + '\n';

        // Add the Ox function if we have it
        if (oxCode) {
            // Ox has references to other functions/constants that we need to provide
            // For now, let's try a simpler approach
        }

        // The cipher sequence is actually encoded as a series of operation calls
        // Let's find it from the fullJs by looking for the specific array that
        // contains the operation sequence for signatures

        // Find all functions that match the pattern: function(a){...zu.XX(a,N)...}
        // These would be the high-level descramble function

        // Actually, let's try the SIMPLEST approach: find the signatureCipher
        // handling code and extract just the operation sequence

        // The Dx function handles signatureCipher. When it finds signatureCipher=..., 
        // it calls B9(9, r) which runs the cipher on the signature parameter.
        // Let's find B9

        const b9Match = fullJs.match(/B9=function\((\w+),(\w+)\)\{/);
        if (b9Match) {
            const b9Start = b9Match.index;
            // Get the full function
            let depth = 0;
            let b9End = b9Start;
            for (let i = fullJs.indexOf('{', b9Start); i < fullJs.length; i++) {
                if (fullJs[i] === '{') depth++;
                if (fullJs[i] === '}') depth--;
                if (depth === 0) { b9End = i + 1; break; }
            }
            const b9Code = fullJs.substring(b9Start, b9End);

            // B9 likely contains the operation sequence like:
            // helper.VA(a, N); helper.Rb(a, N); helper.Uu(a); etc.
            // Extract the operations
            const opPattern = new RegExp(`(${zuName})\\.(\\w+)\\((\\w+),(\\d+)\\)`, 'g');
            const ops = [...b9Code.matchAll(opPattern)];

            if (ops.length > 0) {
                console.log(`[Cipher] Found ${ops.length} operations in B9`);

                // Map operation names to actual operations
                // We know from the zu object which methods do what
                // Parse zu to identify methods
                const spliceMethod = zuCode.match(/(\w+):function\(\w,\w\)\{\w\[\w\[\d+\]\]\(0,\w\)\}/)?.[1];
                const reverseMethod = zuCode.match(/(\w+):function\(\w\)\{\w\[\w\[\d+\]\]\(\)\}/)?.[1];
                const swapMethod = zuCode.match(/(\w+):function\(\w,\w\)\{var \w=\w\[0\]/)?.[1];

                const methodMap = {};
                if (spliceMethod) methodMap[spliceMethod] = 'splice';
                if (reverseMethod) methodMap[reverseMethod] = 'reverse';
                if (swapMethod) methodMap[swapMethod] = 'swap';

                const steps = ops.map(m => ({
                    op: methodMap[m[2]] || m[2],
                    arg: parseInt(m[4]),
                }));

                return function descramble(signature) {
                    const a = signature.split('');
                    for (const step of steps) {
                        switch (step.op) {
                            case 'reverse':
                                a.reverse();
                                break;
                            case 'splice':
                                a.splice(0, step.arg);
                                break;
                            case 'swap': {
                                const pos = step.arg % a.length;
                                const temp = a[0];
                                a[0] = a[pos];
                                a[pos] = temp;
                                break;
                            }
                        }
                    }
                    return a.join('');
                };
            }
        }

        // If B9 approach didn't work, try to find any function that
        // references the zu helper with a sequence of calls
        const seqPattern = new RegExp(
            `(?:${zuName}\\.(\\w+)\\((\\w+),(\\d+)\\);?\\s*)+`, 'g'
        );
        const seqMatches = [...fullJs.matchAll(seqPattern)];

        if (seqMatches.length > 0) {
            // Use the longest sequence (most likely the cipher)
            const best = seqMatches.sort((a, b) => b[0].length - a[0].length)[0];
            const opsInSeq = [...best[0].matchAll(new RegExp(`${zuName}\\.(\\w+)\\(\\w+,(\\d+)\\)`, 'g'))];

            const spliceMethod = zuCode.match(/(\w+):function\(\w,\w\)\{\w\[\w\[\d+\]\]\(0,\w\)\}/)?.[1];
            const reverseMethod = zuCode.match(/(\w+):function\(\w\)\{\w\[\w\[\d+\]\]\(\)\}/)?.[1];
            const swapMethod = zuCode.match(/(\w+):function\(\w,\w\)\{var \w=\w\[0\]/)?.[1];

            const methodMap = {};
            if (spliceMethod) methodMap[spliceMethod] = 'splice';
            if (reverseMethod) methodMap[reverseMethod] = 'reverse';
            if (swapMethod) methodMap[swapMethod] = 'swap';

            const steps = opsInSeq.map(m => ({
                op: methodMap[m[1]] || m[1],
                arg: parseInt(m[2]),
            }));

            if (steps.length > 0) {
                console.log(`[Cipher] Found ${steps.length} operations via sequence search`);

                return function descramble(signature) {
                    const a = signature.split('');
                    for (const step of steps) {
                        switch (step.op) {
                            case 'reverse':
                                a.reverse();
                                break;
                            case 'splice':
                                a.splice(0, step.arg);
                                break;
                            case 'swap': {
                                const pos = step.arg % a.length;
                                const temp = a[0];
                                a[0] = a[pos];
                                a[pos] = temp;
                                break;
                            }
                        }
                    }
                    return a.join('');
                };
            }
        }

        return null;
    } catch (err) {
        console.error('[Cipher] Build cipher failed:', err.message);
        return null;
    }
}

/**
 * @private Try classic regex-based cipher extraction (for older non-ES6 player JS)
 */
function _extractClassicCipher(playerJs) {
    // Classic pattern: function(a){a=a.split(""); ...operations... return a.join("")}
    const funcMatch = playerJs.match(
        /\b([a-zA-Z0-9$]+)\s*=\s*function\(a\)\{a=a\.split\(""\);((?:(?:[a-zA-Z0-9$]+)\.[a-zA-Z0-9$]+\(a,\d+\);)+)return a\.join\(""\)\}/
    );

    if (!funcMatch) return null;

    const operationsStr = funcMatch[2];
    const helperMatch = operationsStr.match(/([a-zA-Z0-9$]+)\./);
    if (!helperMatch) return null;

    const helperName = helperMatch[1];
    const escapedName = helperName.replace(/\$/g, '\\$');
    const helperRegex = new RegExp(`var ${escapedName}=\\{([\\s\\S]*?)\\};`);
    const helperObjMatch = playerJs.match(helperRegex);
    if (!helperObjMatch) return null;

    const helperBody = helperObjMatch[1];
    const operations = {};

    const reverseMatch = helperBody.match(/([a-zA-Z0-9$]+):function\(a\)\{a\.reverse\(\)\}/);
    if (reverseMatch) operations[reverseMatch[1]] = 'reverse';

    const spliceMatch = helperBody.match(/([a-zA-Z0-9$]+):function\(a,b\)\{a\.splice\(0,b\)\}/);
    if (spliceMatch) operations[spliceMatch[1]] = 'splice';

    const swapMatch = helperBody.match(/([a-zA-Z0-9$]+):function\(a,b\)\{var c=a\[0\];a\[0\]=a\[b%a\.length\];a\[b%a\.length\]=c\}/);
    if (swapMatch) operations[swapMatch[1]] = 'swap';

    const opCalls = operationsStr.match(/[a-zA-Z0-9$]+\.([a-zA-Z0-9$]+)\(a,(\d+)\)/g) || [];
    const steps = opCalls.map(call => {
        const m = call.match(/[a-zA-Z0-9$]+\.([a-zA-Z0-9$]+)\(a,(\d+)\)/);
        return { op: operations[m[1]], arg: parseInt(m[2]) };
    });

    return function descramble(signature) {
        const a = signature.split('');
        for (const step of steps) {
            switch (step.op) {
                case 'reverse': a.reverse(); break;
                case 'splice': a.splice(0, step.arg); break;
                case 'swap': {
                    const pos = step.arg % a.length;
                    const temp = a[0]; a[0] = a[pos]; a[pos] = temp;
                    break;
                }
            }
        }
        return a.join('');
    };
}
