#!/usr/bin/env node
// Asks addons.mozilla.org about one version of puente, and downloads its
// signed package once Mozilla has signed it. The release workflow uses it so
// a run can always start again: web-ext sign refuses a version that Mozilla
// has already, and a first signature can wait in the review queue for hours.
//
//   scripts/amo.mjs exists <version>                       exit 0 when Mozilla has the version
//   scripts/amo.mjs download <version> <file> <minutes>    wait for the signature, then download it
//
// The credentials come from AMO_JWT_ISSUER and AMO_JWT_SECRET.

import { createHmac, randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const ID = 'puente@elpasaporte.github.io';
const API = 'https://addons.mozilla.org/api/v5';
const POLL_SECONDS = 60;

function token() {
    const issuer = process.env.AMO_JWT_ISSUER;
    const secret = process.env.AMO_JWT_SECRET;
    if (!issuer || !secret) {
        throw new Error('AMO_JWT_ISSUER and AMO_JWT_SECRET must be set');
    }
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
        iss: issuer,
        jti: randomBytes(16).toString('hex'),
        iat: now,
        exp: now + 60,
    })}`;
    return `${unsigned}.${createHmac('sha256', secret).update(unsigned).digest('base64url')}`;
}

async function request(url) {
    const response = await fetch(url, { headers: { Authorization: `JWT ${token()}` } });
    if (response.status === 404) {
        return null;
    }
    if (!response.ok) {
        throw new Error(`${url}: HTTP ${response.status}`);
    }
    return response;
}

// The version as AMO describes it, or null when Mozilla does not have it (or the add-on) yet.
async function version(name) {
    const response = await request(
        `${API}/addons/addon/${encodeURIComponent(ID)}/versions/${encodeURIComponent(name)}/`
    );
    return response ? response.json() : null;
}

async function download(name, file, minutes) {
    const deadline = Date.now() + minutes * 60 * 1000;
    for (;;) {
        const found = await version(name);
        const status = found?.file?.status ?? 'missing';
        if (status === 'public' && found.file.url) {
            const response = await request(found.file.url);
            await writeFile(file, Buffer.from(await response.arrayBuffer()));
            console.log(`${name}: signed, written to ${file}`);
            return;
        }
        if (status === 'disabled') {
            throw new Error(`${name}: Mozilla rejected or disabled the version`);
        }
        if (Date.now() > deadline) {
            throw new Error(`${name}: still ${status} after ${minutes} minutes; run the job again later`);
        }
        console.log(`${name}: ${status}, waiting for Mozilla to sign it`);
        await new Promise((resolve) => setTimeout(resolve, POLL_SECONDS * 1000));
    }
}

const [command, name, file, minutes] = process.argv.slice(2);
try {
    if (command === 'exists' && name) {
        // 0: Mozilla has the version, 1: it does not, 2: an error.
        process.exitCode = (await version(name)) ? 0 : 1;
    } else if (command === 'download' && name && file && minutes) {
        await download(name, file, Number(minutes));
    } else {
        console.error('usage: scripts/amo.mjs exists <version> | download <version> <file> <minutes>');
        process.exitCode = 2;
    }
} catch (error) {
    console.error(error.message);
    process.exitCode = 2;
}
