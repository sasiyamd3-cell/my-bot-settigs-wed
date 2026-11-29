import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { MongoClient } from 'mongodb';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

const MONGO_URI = 'mongodb+srv://herovimuvimu_db_user:jA9fT4wdp231lLGX@cluster0.elwnbbz.mongodb.net/MAIRADB';
const client = new MongoClient(MONGO_URI, { maxPoolSize: 5 });
let isDbConnected = false;

const CHAR_MAP = {
    '0': 'c',
    '1': 'j',
    '2': 'k',
    '3': 'm',
    '4': 'p',
    '5': 'q',
    '6': 'r',
    '7': 't',
    '8': 'v',
    '9': 'z'
};

const baseDefaultSettings = {
    prefix: '.',
    name: '𝐌𝐈𝐘𝐎𝐑𝐀 𝐌𝐃 🌸',
    from: 'ꜱʀɪ ʟᴀɴᴋᴀ',
    mode: 'public',
    footer: '𝐌𝐈𝐘𝐎𝐑𝐀 𝐌𝐃 🌸 ᴛᴇᴄʜ',
    antidelete: false,
    antiedit: false
};

function generatePassword(ownerNumber) {
    const cleanNum = String(ownerNumber || '').replace(/\D/g, '');
    return cleanNum
        .split('')
        .map((d) => CHAR_MAP[d] || d)
        .reverse()
        .join('');
}

function verifyPassword(ownerKey, providedPass) {
    if (!ownerKey || !providedPass) return false;
    return String(providedPass).trim() === generatePassword(ownerKey);
}

async function getDb() {
    if (!isDbConnected) {
        await client.connect();
        isDbConnected = true;
    }
    return client.db('MAIRADB');
}

async function getSettingsCollection() {
    const db = await getDb();
    return db.collection('miyora_bot_settings');
}

async function loadSessionSettings(ownerNumber) {
    const ownerKey = String(ownerNumber || '').replace(/\D/g, '');
    let merged = { ...baseDefaultSettings };

    if (!ownerKey) return merged;

    try {
        const settingsCol = await getSettingsCollection();
        const saved = await settingsCol.findOne({ ownerNumber: ownerKey });
        if (saved && saved.settings) {
            merged = { ...baseDefaultSettings, ...saved.settings };
        }
    } catch (err) {
        isDbConnected = false;
        console.error(err.message || err);
    }

    return merged;
}

async function saveSessionSettings(ownerNumber, settingsObj) {
    const ownerKey = String(ownerNumber || '').replace(/\D/g, '');
    const cleanData = {
        prefix: settingsObj.prefix || baseDefaultSettings.prefix,
        name: settingsObj.name || baseDefaultSettings.name,
        from: settingsObj.from || baseDefaultSettings.from,
        mode: settingsObj.mode || baseDefaultSettings.mode,
        footer: settingsObj.footer || baseDefaultSettings.footer,
        antidelete: Boolean(settingsObj.antidelete),
        antiedit: Boolean(settingsObj.antiedit),
        ...(settingsObj.logo ? { logo: settingsObj.logo } : {})
    };

    const settingsCol = await getSettingsCollection();
    await settingsCol.updateOne(
        { ownerNumber: ownerKey },
        {
            $set: {
                ownerNumber: ownerKey,
                settings: cleanData,
                updatedAt: new Date()
            }
        },
        { upsert: true }
    );

    return cleanData;
}

app.use(express.json());
app.use(express.static(__dirname));

app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, x-panel-password');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

app.post('/api/auth/login', async (req, res) => {
    try {
        const ownerKey = String(req.body?.ownerNumber || '').replace(/\D/g, '');
        const password = String(req.body?.password || '').trim();

        if (!ownerKey || ownerKey.length < 11) {
            return res.status(400).json({ ok: false, error: 'Number must be at least 11 digits' });
        }

        if (!password) {
            return res.status(400).json({ ok: false, error: 'Password required' });
        }

        if (!verifyPassword(ownerKey, password)) {
            return res.status(401).json({ ok: false, error: 'Invalid number or password' });
        }

        const settings = await loadSessionSettings(ownerKey);
        res.json({ ok: true, ownerNumber: ownerKey, settings });
    } catch (err) {
        isDbConnected = false;
        res.status(500).json({ ok: false, error: err.message });
    }
});

app.get('/api/settings/:ownerNumber', async (req, res) => {
    try {
        const ownerKey = String(req.params.ownerNumber || '').replace(/\D/g, '');
        const providedPass = req.headers['x-panel-password'] || req.query?.password || '';

        if (!ownerKey || ownerKey.length < 11) {
            return res.status(400).json({ ok: false, error: 'Number must be at least 11 digits' });
        }

        if (!verifyPassword(ownerKey, providedPass)) {
            return res.status(401).json({ ok: false, error: 'Unauthorized' });
        }

        const settings = await loadSessionSettings(ownerKey);
        res.json({ ok: true, ownerNumber: ownerKey, settings });
    } catch (err) {
        isDbConnected = false;
        res.status(500).json({ ok: false, error: err.message });
    }
});

app.post('/api/settings/:ownerNumber', async (req, res) => {
    try {
        const ownerKey = String(req.params.ownerNumber || '').replace(/\D/g, '');
        const providedPass = req.headers['x-panel-password'] || req.body?.password || '';

        if (!ownerKey || ownerKey.length < 11) {
            return res.status(400).json({ ok: false, error: 'Number must be at least 11 digits' });
        }

        if (!verifyPassword(ownerKey, providedPass)) {
            return res.status(401).json({ ok: false, error: 'Unauthorized' });
        }

        const existing = await loadSessionSettings(ownerKey);
        const body = req.body || {};

        const nextSettings = {
            ...existing,
            prefix: typeof body.prefix === 'string' && body.prefix.trim() ? body.prefix.trim() : existing.prefix,
            name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : existing.name,
            mode: body.mode === 'private' || body.mode === 'public' ? body.mode : existing.mode,
            logo: typeof body.logo === 'string' ? body.logo.trim() : (existing.logo || ''),
            antidelete: typeof body.antidelete === 'boolean' ? body.antidelete : Boolean(existing.antidelete),
            antiedit: typeof body.antiedit === 'boolean' ? body.antiedit : Boolean(existing.antiedit)
        };

        if (!nextSettings.logo) {
            delete nextSettings.logo;
        }

        const saved = await saveSessionSettings(ownerKey, nextSettings);
        res.json({ ok: true, ownerNumber: ownerKey, settings: saved });
    } catch (err) {
        isDbConnected = false;
        res.status(500).json({ ok: false, error: err.message });
    }
});

app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
    console.log(`MIYORA MD Settings Web running on port ${PORT}`);
});
