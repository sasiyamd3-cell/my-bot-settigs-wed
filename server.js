import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { MongoClient } from 'mongodb';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.SETTINGS_PORT || process.env.PORT || 3000;

const SETTINGS_MONGO_URI =
    process.env.SETTINGS_MONGO_URI ||
    'mongodb+srv://herovimuvimu_db_user:jA9fT4wdp231lLGX@cluster0.elwnbbz.mongodb.net/';
const SETTINGS_DB_NAME = process.env.SETTINGS_DB_NAME || 'MIYORA_SETTINGS';
const SETTINGS_COLLECTION_NAME = process.env.SETTINGS_COLLECTION_NAME || 'miyora_bot_settings';

const settingsClient = new MongoClient(SETTINGS_MONGO_URI, { maxPoolSize: 5 });
let isConnected = false;
let connectPromise = null;

const baseDefaultSettings = {
    prefix: '.',
    name: '𝐌𝐈𝐘𝐎𝐑𝐀 𝐌𝐃 🌸',
    from: 'ꜱʀɪ ʟᴀɴᴋᴀ',
    mode: 'public',
    footer: '𝐌𝐈𝐘𝐎𝐑𝐀 𝐌𝐃 🌸 ᴛᴇᴄʜ',
    logo: 'https://files.catbox.moe/u6ek3x.png',
    antidelete: false,
    antiedit: false,
    channelreact: true,
    channelReactJobs: [],
    panelPassword: ''
};

function cleanOwner(raw = '') {
    return String(raw || '')
        .split('@')[0]
        .split(':')[0]
        .replace(/\D/g, '')
        .trim();
}

async function getClient() {
    if (isConnected) return settingsClient;
    if (!connectPromise) {
        connectPromise = settingsClient
            .connect()
            .then(() => {
                isConnected = true;
                return settingsClient;
            })
            .catch((err) => {
                isConnected = false;
                throw err;
            })
            .finally(() => {
                connectPromise = null;
            });
    }
    await connectPromise;
    return settingsClient;
}

async function getSettingsCol() {
    const c = await getClient();
    return c.db(SETTINGS_DB_NAME).collection(SETTINGS_COLLECTION_NAME);
}

async function lookupPassword(ownerKey) {
    const c = await getClient();
    const col = await getSettingsCol();

    const settingsDoc = await col.findOne({ ownerNumber: ownerKey });
    const fromSettings = String(settingsDoc?.settings?.panelPassword || '').trim();
    if (fromSettings) return fromSettings;

    const passDoc = await c.db('GQueen').collection('PASS').findOne({ _id: ownerKey });
    const fromPass = String(passDoc?.password || '').trim();
    return fromPass;
}

async function readUserSettings(ownerKey) {
    const col = await getSettingsCol();
    const doc = await col.findOne({ ownerNumber: ownerKey });
    const saved = doc?.settings && typeof doc.settings === 'object' ? doc.settings : {};
    const passFromDb = saved.panelPassword || (await lookupPassword(ownerKey));

    return {
        ...baseDefaultSettings,
        ...saved,
        mode: String(saved.mode || baseDefaultSettings.mode).toLowerCase().trim() === 'private'
            ? 'private'
            : 'public',
        channelreact: typeof saved.channelreact === 'boolean' ? saved.channelreact : true,
        channelReactJobs: Array.isArray(saved.channelReactJobs) ? saved.channelReactJobs : [],
        panelPassword: passFromDb || ''
    };
}

async function writeUserSettings(ownerKey, patch = {}) {
    const col = await getSettingsCol();
    const existingDoc = await col.findOne({ ownerNumber: ownerKey });
    const rawSaved = existingDoc?.settings && typeof existingDoc.settings === 'object'
        ? existingDoc.settings
        : {};
    const current = await readUserSettings(ownerKey);

    const incomingMode = String(patch.mode || '').toLowerCase().trim();
    const nextMode = (incomingMode === 'private' || incomingMode === 'public')
        ? incomingMode
        : current.mode;

    const next = {
        prefix: typeof patch.prefix === 'string' && patch.prefix.trim() ? patch.prefix.trim() : current.prefix,
        name: typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim() : current.name,
        from: typeof patch.from === 'string' && patch.from.trim() ? patch.from.trim() : current.from,
        mode: nextMode,
        footer: typeof patch.footer === 'string' && patch.footer.trim() ? patch.footer.trim() : current.footer,
        logo: typeof patch.logo === 'string' ? patch.logo.trim() : (current.logo || ''),
        antidelete: typeof patch.antidelete === 'boolean' ? patch.antidelete : Boolean(current.antidelete),
        antiedit: typeof patch.antiedit === 'boolean' ? patch.antiedit : Boolean(current.antiedit),
        channelreact: typeof patch.channelreact === 'boolean'
            ? patch.channelreact
            : (typeof rawSaved.channelreact === 'boolean' ? rawSaved.channelreact : true),
        channelReactJobs: Array.isArray(patch.channelReactJobs)
            ? patch.channelReactJobs
            : (Array.isArray(rawSaved.channelReactJobs) ? rawSaved.channelReactJobs : []),
        panelPassword: current.panelPassword || ''
    };

    await col.updateOne(
        { ownerNumber: ownerKey },
        {
            $set: {
                ownerNumber: ownerKey,
                settings: next,
                updatedAt: new Date()
            },
            $setOnInsert: {
                createdAt: new Date()
            }
        },
        { upsert: true }
    );

    return next;
}

app.use(express.json());
app.use(express.static(__dirname));

app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, x-panel-password');
    if (req.method === 'OPTIONS') return res.sendStatus(200);
    next();
});

app.post('/api/auth/login', async (req, res) => {
    try {
        const ownerKey = cleanOwner(req.body?.ownerNumber);
        const password = String(req.body?.password || '').trim();

        if (!ownerKey || ownerKey.length < 9) {
            return res.status(400).json({ ok: false, error: 'Valid WhatsApp number required (e.g. 9477xxxxxxx)' });
        }
        if (!password) {
            return res.status(400).json({ ok: false, error: 'Panel password required' });
        }

        const expectedPass = await lookupPassword(ownerKey);
        if (!expectedPass || password !== expectedPass) {
            return res.status(401).json({ ok: false, error: 'Invalid number or panel password' });
        }

        const settings = await readUserSettings(ownerKey);
        return res.json({ ok: true, ownerNumber: ownerKey, settings });
    } catch (err) {
        isConnected = false;
        return res.status(500).json({ ok: false, error: err.message });
    }
});

app.get('/api/settings/:ownerNumber', async (req, res) => {
    try {
        const ownerKey = cleanOwner(req.params.ownerNumber);
        const pass = String(req.headers['x-panel-password'] || req.query?.password || '').trim();
        const expectedPass = await lookupPassword(ownerKey);

        if (!ownerKey || !expectedPass || pass !== expectedPass) {
            return res.status(401).json({ ok: false, error: 'Unauthorized' });
        }

        const settings = await readUserSettings(ownerKey);
        return res.json({ ok: true, ownerNumber: ownerKey, settings });
    } catch (err) {
        isConnected = false;
        return res.status(500).json({ ok: false, error: err.message });
    }
});

app.post('/api/settings/:ownerNumber', async (req, res) => {
    try {
        const ownerKey = cleanOwner(req.params.ownerNumber);
        const pass = String(req.headers['x-panel-password'] || req.body?.password || '').trim();
        const expectedPass = await lookupPassword(ownerKey);

        if (!ownerKey || !expectedPass || pass !== expectedPass) {
            return res.status(401).json({ ok: false, error: 'Unauthorized' });
        }

        const saved = await writeUserSettings(ownerKey, req.body || {});
        console.log(`🛠️ [Panel Save] Owner=${ownerKey} | ReceivedMode=${req.body?.mode} | SavedMode=${saved.mode}`);
        return res.json({ ok: true, ownerNumber: ownerKey, settings: saved });
    } catch (err) {
        isConnected = false;
        return res.status(500).json({ ok: false, error: err.message });
    }
});

app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
    console.log(`🌸 MIYORA MD Settings Panel running on http://localhost:${PORT}`);
});
