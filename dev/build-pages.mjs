// Builds a static version of the client that can be hosted without the Node.js server (e.g. on GitHub Pages).
//
// Usage: node dev/build-pages.mjs [output directory]
//
// Environment variables:
//   SIGNALING_SERVER  Server used by devices to discover each other, without protocol prefix. Default: pairdrop.net
//   BUILD_ID          Added to the version of the service worker cache, so installed apps update on each deployment
import fs from "fs";
import path from "path";
import {fileURLToPath} from "url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");
const outDir = path.resolve(process.argv[2] || path.join(root, "_site"));

let signalingServer = process.env.SIGNALING_SERVER || "pairdrop.net";
if (signalingServer.includes("://")) {
    console.error("SIGNALING_SERVER must not include the protocol prefix. Example: pairdrop.net");
    process.exit(1);
}
if (!signalingServer.endsWith("/")) signalingServer += "/";

const buildId = (process.env.BUILD_ID || Date.now().toString(36)).substring(0, 12);

fs.cpSync(publicDir, outDir, {
    recursive: true,
    // Omit files that are not part of the website
    filter: src => ![".sketch", ".cmd"].includes(path.extname(src))
});

// Replaces the '/config' route of the Node.js server (see server/server.js)
fs.writeFileSync(path.join(outDir, "config"), JSON.stringify({
    signalingServer: signalingServer,
    buttons: {
        donation_button: {},
        twitter_button: {},
        mastodon_button: {},
        bluesky_button: {},
        custom_button: {},
        privacypolicy_button: {}
    }
}));

const swPath = path.join(outDir, "service-worker.js");
const sw = fs.readFileSync(swPath, "utf8");
const versionPattern = /const cacheVersion = '([^']+)';/;
if (!versionPattern.test(sw)) {
    console.error("cacheVersion not found in service-worker.js");
    process.exit(1);
}
fs.writeFileSync(swPath, sw.replace(versionPattern, (_, version) => `const cacheVersion = '${version}-${buildId}';`));

console.log(`Static client written to ${outDir}\nSignaling server: ${signalingServer}\nBuild: ${buildId}`);
