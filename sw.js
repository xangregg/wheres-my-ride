// Lets the game open without a connection. The browser runs this apart from the page, once the game has been opened online.
//
// Each time the page is opened, all files are fetched again, and stored only if every one arrived. The page and its scripts
// then come from that set, so a connection that drops halfway can't mix an old script with a new one. The browser
// asks only whether each file has changed, so this is quick.
'use strict';

const CACHE = 'wheres-my-ride';     // other projects at the same address share the storage, so leave other names alone
const FILES = [
    './', 'rules.js', 'sound.js', 'ui.js', 'font/overpass.woff2', 'favicon.svg', 'apple-touch-icon.png',
    'manifest.webmanifest', 'image/icon.png', 'image/icon-maskable.png'
];
const PATIENCE = 3000;  // ms to wait for the files before opening the stored ones
const SETTLE = 10000;   // ms before a late set is stored, so that it doesn't replace files while a page is loading them

const urlOf = file => new URL(file, self.registration.scope).href;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// Everything on the server now, as [url, response] pairs. Fails unless all of it arrives. A file that is gone is only
// left out, or a renamed one would keep players on the old version for good.
async function download() {
    const set = await Promise.all(FILES.map(async file => {
        const response = await fetch(urlOf(file), {cache: 'no-cache'});
        if (response.status === 404)
            return null;
        if (!response.ok)
            throw new Error(`${response.status} for ${file}`);
        await response.clone().arrayBuffer();       // the headers can arrive without the rest
        return [urlOf(file), response];
    }));
    return set.filter(Boolean);
}

async function store(set) {
    const cache = await caches.open(CACHE);
    await Promise.all(set.map(([url, response]) => cache.put(url, response)));
}

async function stored(url) {
    const cache = await caches.open(CACHE);
    return cache.match(url);
}

async function openPage(event) {
    const page = urlOf('./');
    const coming = download();
    const inTime = await Promise.race([coming.then(() => true, () => false), wait(PATIENCE).then(() => false)]);
    if (inTime)
        await store(await coming);
    else
        event.waitUntil(coming.then(set => wait(SETTLE).then(() => store(set))).catch(() => {}));
    return await stored(page) ?? fetch(event.request);
}

self.addEventListener('install', event => {
    self.skipWaiting();
    event.waitUntil(download().then(store));
});

self.addEventListener('fetch', event => {
    const url = event.request.url.replace(/[?#].*/, '');
    if (event.request.method !== 'GET')
        return;
    if (event.request.mode === 'navigate' && [urlOf('./'), urlOf('index.html')].includes(url))
        event.respondWith(openPage(event).catch(() => fetch(event.request)));    // no room to store anything, say
    else if (FILES.some(file => urlOf(file) === url))
        event.respondWith(stored(url).then(found => found ?? fetch(event.request)));
});
