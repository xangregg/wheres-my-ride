// The service worker can only store the files it knows of. A file missing from its list works online and fails offline.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const files = [...read('sw.js').match(/const FILES = \[([^\]]*)]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);

test('the service worker stores every file that the game uses', () => {
    const html = read('index.html');
    const used = [
        ...[...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map(m => m[1]),
        ...[...html.matchAll(/url\(([^)#]+)\)/g)].map(m => m[1]),
        ...JSON.parse(read('manifest.webmanifest')).icons.map(icon => icon.src)
    ].filter(file => !/^(https?|data):/.test(file));
    assert.ok(used.length >= 9, `found only ${used}`);
    assert.deepEqual(used.filter(file => !files.includes(file)), []);
});

test('the service worker lists no file that is gone', () => {
    assert.deepEqual(files.filter(file => !fs.existsSync(path.join(ROOT, file))), []);
});
