/** @type {import('next').NextConfig} */

const { version } = require("./package.json");

const remotePatterns = [
    {
        protocol: "https",
        hostname: "**",
    },
];

// Local development only: allow pictures served over plain http from these hosts
// (comma-separated "host" or "host:port", e.g. "host.docker.internal:8333"), including
// hosts on private addresses. Empty by default, so normal builds are unchanged.
const allowHttpImageHosts = (process.env.ALLOW_HTTP_IMAGE_HOSTS || "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean);
for (const entry of allowHttpImageHosts) {
    const [hostname, port] = entry.split(":");
    remotePatterns.push({ protocol: "http", hostname, ...(port ? { port } : {}) });
}

const nextConfig = {
    output: "standalone",
    // Don't tell visitors which framework answers .
    poweredByHeader: false,
    env: {
        version,
    },
    reactStrictMode: false,
    typescript: {},
    images: {
        remotePatterns,
        ...(allowHttpImageHosts.length ? { dangerouslyAllowLocalIP: true } : {}),
    },
    transpilePackages: [
        "@courselit/page-blocks",
        "@courselit/components-library",
    ],
    serverExternalPackages: [
        "pug",
        "liquidjs",
        "mongoose",
        "mongodb",
        "jsonwebtoken",
    ],
    experimental: {},
};

module.exports = nextConfig;
