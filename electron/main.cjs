const {
    app,
    BrowserWindow,
    globalShortcut,
    ipcMain,
    dialog,
    shell,
    Menu,
    Tray,
    nativeImage,
    session,
    screen,
} = require("electron");
const path = require("path");
const fs = require("fs");
const { execFile, spawn } = require("child_process");
const { promisify } = require("util");
const execFileAsync = promisify(execFile);
// Allow audio autoplay, unthrottled Web Audio, and automatic frameless media permissions
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.commandLine.appendSwitch("disable-background-timer-throttling");
app.commandLine.appendSwitch("use-fake-ui-for-media-stream");
app.commandLine.appendSwitch("allow-file-access-from-files");
app.commandLine.appendSwitch("enable-features", "AudioServiceOutOfProcess");

// Google, user-agent'ında "Electron" geçen tarayıcılarda Google ile girişi
// reddeder; pencereler normal Chrome gibi görünsün.
const CHROME_USER_AGENT = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome || "131.0.0.0"} Safari/537.36`;

app.on("web-contents-created", (_event, contents) => {
    if (contents.getType() === "window") {
        contents.setUserAgent(CHROME_USER_AGENT);
    }
});

// Completely disable default File, Edit, View, Window menu
Menu.setApplicationMenu(null);

let mainWindow = null;
let localApiBaseUrl = "";
let localUiBaseUrl = "";
let stopElectronLocalApi = null;
let subtitleOverlayWindow = null;
let registeredShortcuts = new Set();
let lastRequestedHotkeys = [];
let hotkeyFilterConfig = {
    enabled: false,
    manuallyPaused: false,
    pauseInTextInputs: true,
    allowedApps: [],
};
let hotkeyFilterStatus = {
    paused: false,
    reason: undefined,
    activeProcess: undefined,
    activeTitle: undefined,
    matchedRuleName: undefined,
};
let autoKeysConfig = { enabled: false, rules: [] };
let autoKeySender = null;
let autoKeyTriggerWatcher = null;
let autoKeyTriggerVks = [];
const autoKeyDownSet = new Set();
const autoKeyActiveRules = new Map();
let lastForegroundInfo = { proc: "", title: "", isFullscreen: false };
let fgWatcherTimer = null;
let fgPsProcess = null;
let fgWatchdogTimer = null;
let fgRestartTimer = null;
let fgLastEventAt = 0;
let isAppQuitting = false;
let subtitleOverlayVisible = false;
let subtitleOverlayText = "";
let subtitleOverlaySettings = {
    x: 100,
    y: 4,
    width: 400,
    height: 510,
    fontSize: 17,
};
let tray = null;
let trayVisible = true;
let closeBehavior = "continue";
let startedHidden = process.argv.includes("--hidden") || process.argv.includes("--background") || process.argv.includes("--audio-engine");
let audioEngineWindow = null;
let startupMode = "motor";
let switchingToAudioEngine = false;
let isAppInitialized = false;
let shouldOpenMainWindow = false;

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
    app.quit();
} else {
    app.on("second-instance", () => {
        if (isAppInitialized) showMainWindow();
        else shouldOpenMainWindow = true;
    });
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function syncWindowsStartup(mode) {
    if (process.platform !== "win32") return;
    app.setLoginItemSettings({
        openAtLogin: mode !== "none",
        openAsHidden: mode === "background" || mode === "motor",
        path: app.getPath("exe"),
        name: "Lir",
        args:
            mode === "motor"
                ? ["--audio-engine"]
                : mode === "background"
                  ? ["--hidden"]
                  : [],
    });
}

// Authoritative disk-backed store in Electron userData (immune to localStorage quota & file:// flush issues)
let storeDirPath = "";
let storeFilePath = "";
let storeBakFilePath = "";
let assetsDirPath = "";
let persistedKvStore = Object.create(null);
let storeDirty = false;
let storeFlushTimer = null;
const pendingAssetWrites = new Map();

function isValidStoreKey(key) {
    return typeof key === "string" && /^[a-zA-Z0-9._:-]{1,120}$/.test(key);
}

function isValidAssetId(assetId) {
    return typeof assetId === "string" && /^[a-zA-Z0-9_-]{3,100}$/.test(assetId);
}

function resolveConfinedAssetPath(assetId) {
    if (!assetsDirPath || !isValidAssetId(assetId)) {
        throw new Error("Geçersiz medya varlık kimliği");
    }
    const resolved = path.resolve(assetsDirPath, `${assetId}.dat`);
    if (!resolved.startsWith(assetsDirPath + path.sep)) {
        throw new Error("Geçersiz medya varlık yolu");
    }
    return resolved;
}

function initPersistentStore() {
    storeDirPath = path.join(app.getPath("userData"), "lir-store");
    storeFilePath = path.join(storeDirPath, "app-state.json");
    storeBakFilePath = path.join(storeDirPath, "app-state.json.bak");
    assetsDirPath = path.join(storeDirPath, "assets");
    try {
        fs.mkdirSync(assetsDirPath, { recursive: true });
    } catch (err) {
        console.warn("Lir store dizini oluşturulamadı:", err);
    }

    const candidates = [storeFilePath, storeBakFilePath];
    for (const candidate of candidates) {
        try {
            if (!fs.existsSync(candidate)) continue;
            const raw = fs.readFileSync(candidate, "utf8");
            if (!raw || !raw.trim()) continue;
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                const next = Object.create(null);
                for (const [k, v] of Object.entries(parsed)) {
                    if (isValidStoreKey(k) && typeof v === "string") {
                        next[k] = v;
                    }
                }
                persistedKvStore = next;
                break;
            }
        } catch (err) {
            console.warn(`Lir store okunamadı (${candidate}):`, err);
        }
    }
}

function flushPersistentStoreSync() {
    if (storeFlushTimer) {
        clearTimeout(storeFlushTimer);
        storeFlushTimer = null;
    }
    if (!storeDirty || !storeFilePath) return;
    try {
        fs.mkdirSync(storeDirPath, { recursive: true });
        const payload = JSON.stringify(persistedKvStore);
        const tmpFile = `${storeFilePath}.tmp-${process.pid}-${Date.now()}`;
        fs.writeFileSync(tmpFile, payload, "utf8");
        if (fs.existsSync(storeFilePath)) {
            try {
                fs.copyFileSync(storeFilePath, storeBakFilePath);
            } catch {
                // ignore backup copy failure
            }
        }
        fs.renameSync(tmpFile, storeFilePath);
        storeDirty = false;
    } catch (err) {
        console.error("Lir store diske yazılamadı:", err);
    }
}

function schedulePersistentStoreFlush() {
    storeDirty = true;
    if (storeFlushTimer) return;
    storeFlushTimer = setTimeout(() => {
        storeFlushTimer = null;
        flushPersistentStoreSync();
    }, 80);
}

function applySubtitleOverlaySettings() {
    if (!subtitleOverlayWindow || subtitleOverlayWindow.isDestroyed()) return;

    const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
    const overlayWidth = Math.min(subtitleOverlaySettings.width, width - 16);
    const overlayHeight = Math.min(subtitleOverlaySettings.height, height - 16);
    const maxX = x + width - overlayWidth;
    const maxY = y + height - overlayHeight;
    const bounds = {
        x: Math.round(x + ((maxX - x) * subtitleOverlaySettings.x) / 100),
        y: Math.round(y + ((maxY - y) * subtitleOverlaySettings.y) / 100),
        width: overlayWidth,
        height: overlayHeight,
    };

    subtitleOverlayWindow.setBounds(bounds);
    if (!subtitleOverlayWindow.webContents.isLoading()) {
        subtitleOverlayWindow.webContents.send(
            "subtitle-overlay:settings",
            subtitleOverlaySettings,
        );
    }
}

function sendSubtitleOverlayVisibility() {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(
            "subtitle-overlay:visibility",
            subtitleOverlayVisible,
        );
    }
}

function createSubtitleOverlayWindow() {
    if (subtitleOverlayWindow && !subtitleOverlayWindow.isDestroyed()) {
        return subtitleOverlayWindow;
    }

    subtitleOverlayWindow = new BrowserWindow({
        width: subtitleOverlaySettings.width,
        height: subtitleOverlaySettings.height,
        minWidth: 320,
        maxWidth: 1200,
        frame: false,
        transparent: true,
        backgroundColor: "#00000000",
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        closable: false,
        focusable: false,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: true,
        show: false,
        webPreferences: {
            preload: path.join(__dirname, "preload.cjs"),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false,
            backgroundThrottling: false,
        },
    });
    subtitleOverlayWindow.setAlwaysOnTop(true);
    subtitleOverlayWindow.setContentProtection(true);
    subtitleOverlayWindow.setVisibleOnAllWorkspaces(true, {
        visibleOnFullScreen: true,
    });
    subtitleOverlayWindow.setIgnoreMouseEvents(true, { forward: true });

    const distFile = path.join(__dirname, "../dist/index.html");
    if (process.env.VITE_DEV_SERVER_URL) {
        subtitleOverlayWindow.loadURL(
            `${process.env.VITE_DEV_SERVER_URL}#subtitle-overlay`,
        );
    } else if (fs.existsSync(distFile)) {
        subtitleOverlayWindow.loadFile(distFile, {
            hash: "subtitle-overlay",
        });
    } else {
        subtitleOverlayWindow.loadURL(
            "http://localhost:3000/#subtitle-overlay",
        );
    }

    subtitleOverlayWindow.webContents.on("did-finish-load", () => {
        applySubtitleOverlaySettings();
        if (subtitleOverlayText) {
            subtitleOverlayWindow?.webContents.send(
                "subtitle-overlay:update",
                subtitleOverlayText,
            );
        }
    });
    subtitleOverlayWindow.on("closed", () => {
        subtitleOverlayWindow = null;
        subtitleOverlayVisible = false;
        sendSubtitleOverlayVisibility();
    });

    return subtitleOverlayWindow;
}

function setSubtitleOverlayVisible(visible) {
    if (visible) {
        const overlay = createSubtitleOverlayWindow();
        applySubtitleOverlaySettings();
        overlay.showInactive();
    } else if (subtitleOverlayWindow && !subtitleOverlayWindow.isDestroyed()) {
        subtitleOverlayWindow.hide();
    }

    subtitleOverlayVisible = visible;
    sendSubtitleOverlayVisibility();
}

function registerSubtitleOverlayShortcut() {
    globalShortcut.unregister("Control+Shift+Y");
    const registered = globalShortcut.register("Control+Shift+Y", () => {
        setSubtitleOverlayVisible(!subtitleOverlayVisible);
    });
    if (!registered) {
        console.warn("Altyazı penceresi kısayolu kaydedilemedi: Ctrl+Shift+Y");
    }
}

// Discord Rich Presence (RPC) Configuration
let DiscordRPC = null;
try {
    DiscordRPC = require("discord-rpc");
} catch (e) {
    console.warn("discord-rpc paketi yüklenemedi:", e);
}

const DISCORD_CLIENT_ID = "1558769862053077114";
const DISCORD_DOWNLOAD_URL = "https://lir.anticvalley.com.tr";
const DEFAULT_DISCORD_BUTTONS = [
    { label: "Lir'i İndir", url: DISCORD_DOWNLOAD_URL },
];
let rpcClient = null;
let isRpcConnected = false;
let isRpcEnabled = false;
let appStartTime = Math.floor(Date.now() / 1000);

if (DiscordRPC) {
    try {
        DiscordRPC.register(DISCORD_CLIENT_ID);
    } catch (e) {
        console.warn("DiscordRPC.register uyarısı:", e);
    }
}

function initDiscordRPC() {
    if (!DiscordRPC || !isRpcEnabled) return;
    if (rpcClient) {
        try {
            rpcClient.destroy();
        } catch (e) {}
        rpcClient = null;
    }

    try {
        rpcClient = new DiscordRPC.Client({ transport: "ipc" });

        rpcClient.on("ready", () => {
            if (!isRpcEnabled) return;
            isRpcConnected = true;
            console.log(
                "Discord RPC: Bağlantı kuruldu! Kullanıcı:",
                rpcClient.user?.username || "Lir",
            );
            updateDiscordActivity({
                details: "Lir",
                state: "Hazırda bekliyor",
                startTimestamp: appStartTime,
                largeImageKey: "icon",
                largeImageText: "Lir - Modern Soundpad",
                smallImageKey: "mic",
                smallImageText: "VB-Audio Aktif",
            });
            sendDiscordStatus();
        });

        rpcClient.on("disconnected", () => {
            isRpcConnected = false;
            sendDiscordStatus();
        });

        rpcClient.login({ clientId: DISCORD_CLIENT_ID }).catch((err) => {
            isRpcConnected = false;
            console.log(
                "Discord RPC: Discord istemcisi kapalı veya bağlantı başarısız:",
                err?.message || err,
            );
            sendDiscordStatus({ error: err?.message });
        });
    } catch (err) {
        console.warn("Discord RPC başlatma hatası:", err);
        isRpcConnected = false;
        sendDiscordStatus({ error: err?.message || String(err) });
    }
}

function getDiscordStatus(extra = {}) {
    return {
        connected: isRpcConnected,
        clientId: DISCORD_CLIENT_ID,
        username: rpcClient?.user?.username || undefined,
        ...extra,
    };
}

function sendDiscordStatus(extra = {}) {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("discord:status", getDiscordStatus(extra));
    }
}

function setDiscordRPCEnabled(enabled) {
    isRpcEnabled = enabled;
    if (enabled) {
        initDiscordRPC();
    } else {
        isRpcConnected = false;
        if (rpcClient) {
            try {
                rpcClient.destroy();
            } catch (err) {
                console.warn("Discord RPC kapatma hatası:", err);
            }
            rpcClient = null;
        }
        sendDiscordStatus();
    }
    return getDiscordStatus();
}

function updateDiscordActivity(activity) {
    if (!isRpcEnabled || !rpcClient || !isRpcConnected) return;
    try {
        const act = {
            details: activity.details || "Lir • Gelişmiş Soundpad",
            state: activity.state || "Hazırda bekliyor",
            startTimestamp: activity.startTimestamp || appStartTime,
            largeImageKey: activity.largeImageKey || "icon",
            largeImageText: activity.largeImageText || "Lir - Modern Soundpad",
            smallImageKey: activity.smallImageKey,
            smallImageText: activity.smallImageText,
            instance: false,
            buttons:
                Array.isArray(activity.buttons) && activity.buttons.length > 0
                    ? activity.buttons.slice(0, 2)
                    : DEFAULT_DISCORD_BUTTONS,
        };
        rpcClient.setActivity(act).catch((err) => {
            console.warn("Discord RPC setActivity hatası:", err);
        });
    } catch (err) {
        console.warn("Discord RPC güncelleme hatası:", err);
    }
}

const GITHUB_RELEASES_API =
    "https://api.github.com/repos/SiberizmBey/Lir/releases?per_page=100";

function parseVersion(version) {
    const match =
        /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(
            version,
        );
    if (!match) return null;

    return {
        core: match.slice(1, 4).map(Number),
        prerelease: match[4] ? match[4].split(".") : null,
    };
}

function isNewerVersion(latestVersion, currentVersion) {
    const latest = parseVersion(latestVersion);
    const current = parseVersion(currentVersion);
    if (!latest || !current) {
        throw new Error(
            `Geçersiz sürüm biçimi: ${!latest ? latestVersion : currentVersion}`,
        );
    }

    for (let index = 0; index < latest.core.length; index++) {
        if (latest.core[index] !== current.core[index]) {
            return latest.core[index] > current.core[index];
        }
    }

    if (!latest.prerelease) return !!current.prerelease;
    if (!current.prerelease) return false;

    for (
        let index = 0;
        index < Math.max(latest.prerelease.length, current.prerelease.length);
        index++
    ) {
        const latestPart = latest.prerelease[index];
        const currentPart = current.prerelease[index];
        if (latestPart === undefined) return false;
        if (currentPart === undefined) return true;
        if (latestPart === currentPart) continue;

        const latestNumber = /^\d+$/.test(latestPart)
            ? Number(latestPart)
            : null;
        const currentNumber = /^\d+$/.test(currentPart)
            ? Number(currentPart)
            : null;
        if (latestNumber !== null && currentNumber !== null)
            return latestNumber > currentNumber;
        if (latestNumber !== null) return false;
        if (currentNumber !== null) return true;
        return latestPart > currentPart;
    }

    return false;
}

function getAppIconPath() {
    const possiblePaths = [
        // 1. Packaged resources paths
        path.join(process.resourcesPath, "assets/img/icon.ico"),
        path.join(process.resourcesPath, "public/assets/img/icon.ico"),
        path.join(
            process.resourcesPath,
            "app.asar.unpacked/public/assets/img/icon.ico",
        ),
        // 2. Local development paths
        path.join(__dirname, "../public/assets/img/icon.ico"),
        path.join(__dirname, "../public/assets/img/icon.png"),
        // 3. Built dist paths
        path.join(__dirname, "../dist/assets/img/icon.ico"),
        path.join(__dirname, "../dist/assets/img/icon.png"),
    ];

    for (const p of possiblePaths) {
        if (fs.existsSync(p)) return p;
    }
    return undefined;
}

function createWindow(showOnReady = !startedHidden) {
    const iconPath = getAppIconPath();

    mainWindow = new BrowserWindow({
        width: 1280,
        height: 820,
        minWidth: 1024,
        minHeight: 680,
        backgroundColor: "#000000",
        title: "Lir - Modern Soundpad",
        icon: iconPath,
        frame: false, // Pure custom frameless window on all platforms
        autoHideMenuBar: true,
        show: false,
        webPreferences: {
            preload: path.join(__dirname, "preload.cjs"),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false,
            webSecurity: false, // Allows loading local file:/// audio URLs without CORS issues
            backgroundThrottling: false, // Soundpad must never throttle or pause audio in background!
        },
    });

    mainWindow.webContents.setUserAgent(CHROME_USER_AGENT);
    mainWindow.webContents.on("before-input-event", (event, input) => {
        const isDevToolsShortcut =
            input.key === "F12" ||
            (input.control && input.shift && input.key.toLowerCase() === "i");

        if (input.type === "keyDown" && isDevToolsShortcut) {
            event.preventDefault();
            mainWindow?.webContents.toggleDevTools();
        }
    });

    // Load local built dist file or dev server
    const distFile = path.join(__dirname, "../dist/index.html");

    if (process.env.VITE_DEV_SERVER_URL) {
        mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
    } else if (fs.existsSync(distFile) && localUiBaseUrl) {
        // Load the built UI from the local HTTP server instead of file://.
        // Supabase/Firebase Auth (Google ile giriş) rejects file:// origins.
        mainWindow.loadURL(localUiBaseUrl).catch(() => {
            mainWindow?.loadFile(distFile);
        });
    } else if (fs.existsSync(distFile)) {
        // Fallback when the local server could not start (Zero network dependency!)
        mainWindow.loadFile(distFile);
    } else {
        // Only attempt localhost if dist is not yet built
        mainWindow.loadURL("http://localhost:3000").catch(() => {
            console.log(
                'Lir: localhost:3000 hazır değil. Lütfen önce "npm run build" yapın.',
            );
        });
    }

    mainWindow.once("ready-to-show", () => {
        if (showOnReady) {
            mainWindow?.show();
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send(
                    "audio-engine:main-window-visibility",
                    true,
                );
            }
        }
    });

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (
            url.startsWith("https://accounts.spotify.com/") ||
            url.startsWith("https://lir.anticvalley.com.tr/auth/callback") ||
            url.startsWith("https://lir-accounts.firebaseapp.com/") ||
            url.startsWith("http://localhost:") ||
            url.startsWith("http://127.0.0.1:")
        ) {
            return {
                action: "allow",
                overrideBrowserWindowOptions: {
                    width: 580,
                    height: 740,
                    autoHideMenuBar: true,
                    backgroundColor: "#09090b",
                    webPreferences: {
                        nodeIntegration: false,
                        contextIsolation: true,
                        sandbox: true,
                        webSecurity: true,
                    },
                },
            };
        }
        if (url.startsWith("https://") || url.startsWith("http://")) {
            shell.openExternal(url);
        }
        return { action: "deny" };
    });

    mainWindow.on("close", (event) => {
        if (switchingToAudioEngine) return;
        if (!isAppQuitting && closeBehavior === "continue" && trayVisible) {
            event.preventDefault();
            mainWindow.hide();
            flushPersistentStoreSync();
            return;
        }
        flushPersistentStoreSync();
        try {
            session.defaultSession.flushStorageData();
        } catch {
            // ignore
        }
    });

    mainWindow.on("closed", () => {
        flushPersistentStoreSync();
        mainWindow = null;
        if (subtitleOverlayWindow && !subtitleOverlayWindow.isDestroyed()) {
            subtitleOverlayWindow.close();
        }
    });
}

function sendAudioEngineCommand(command) {
    if (
        audioEngineWindow &&
        !audioEngineWindow.isDestroyed() &&
        !audioEngineWindow.webContents.isDestroyed()
    ) {
        audioEngineWindow.webContents.send("audio-engine:command", command);
    }
}

function startAudioEngineWorker() {
    sendAudioEngineCommand("start");
}

function stopAudioEngineWorker() {
    sendAudioEngineCommand("stop");
    const workerWindow = audioEngineWindow;
    audioEngineWindow = null;
    if (workerWindow && !workerWindow.isDestroyed()) {
        workerWindow.close();
    }
}

function createAudioEngineWorkerWindow() {
    if (audioEngineWindow && !audioEngineWindow.isDestroyed()) return;

    const iconPath = getAppIconPath();
    const workerWindow = new BrowserWindow({
        width: 320,
        height: 240,
        show: false,
        skipTaskbar: true,
        frame: false,
        title: "Lir Audio Engine",
        icon: iconPath,
        webPreferences: {
            preload: path.join(__dirname, "preload.cjs"),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false,
            backgroundThrottling: false,
            webSecurity: false,
        },
    });
    audioEngineWindow = workerWindow;

    const distFile = path.join(__dirname, "../dist/index.html");
    if (process.env.VITE_DEV_SERVER_URL) {
        void workerWindow.loadURL(`${process.env.VITE_DEV_SERVER_URL}#audio-engine`);
    } else if (fs.existsSync(distFile) && localUiBaseUrl) {
        void workerWindow.loadURL(`${localUiBaseUrl}#audio-engine`);
    } else if (fs.existsSync(distFile)) {
        void workerWindow.loadFile(distFile, { hash: "audio-engine" });
    }

    workerWindow.on("closed", () => {
        if (audioEngineWindow === workerWindow) audioEngineWindow = null;
    });
}

function startAudioEngineOnly() {
    stopAudioEngineWorker();
    const windowToClose = mainWindow;
    if (!windowToClose || windowToClose.isDestroyed()) {
        mainWindow = null;
        createAudioEngineWorkerWindow();
        setTimeout(startAudioEngineWorker, 150);
        return;
    }

    flushPersistentStoreSync();
    switchingToAudioEngine = true;
    windowToClose.close();
    switchingToAudioEngine = false;
    setTimeout(() => {
        if (!windowToClose.isDestroyed()) windowToClose.destroy();
        if (mainWindow === windowToClose) mainWindow = null;
        createAudioEngineWorkerWindow();
        setTimeout(startAudioEngineWorker, 150);
    }, 180);
}

function showMainWindow() {
    const hadWorker = Boolean(audioEngineWindow && !audioEngineWindow.isDestroyed());
    stopAudioEngineWorker();
    if (!mainWindow || mainWindow.isDestroyed()) {
        if (hadWorker) {
            setTimeout(() => createWindow(true), 180);
        } else {
            createWindow(true);
        }
        return;
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send(
        "audio-engine:main-window-visibility",
        true,
    );
}

function destroyTray() {
    if (tray) {
        tray.destroy();
        tray = null;
    }
}

function createTray() {
    if (tray || process.platform !== "win32") return;
    const iconPath = getAppIconPath();
    const trayIcon = iconPath
        ? nativeImage.createFromPath(iconPath)
        : nativeImage.createEmpty();
    tray = new Tray(trayIcon);
    tray.setToolTip("Lir");
    const contextMenu = Menu.buildFromTemplate([
        {
            label: "Lir'i Aç",
            click: showMainWindow,
        },
        { type: "separator" },
        {
            label: "Çıkış",
            click: () => {
                isAppQuitting = true;
                app.quit();
            },
        },
    ]);
    tray.setContextMenu(contextMenu);
    tray.on("double-click", showMainWindow);
}

function setTrayVisible(visible) {
    trayVisible = Boolean(visible);
    if (trayVisible) createTray();
    else destroyTray();
}

// Global shortcut registration
function registerGlobalHotkeys(hotkeyList) {
    // Clear existing
    globalShortcut.unregisterAll();
    registeredShortcuts.clear();
    registerSubtitleOverlayShortcut();

    if (!Array.isArray(hotkeyList))
        return { success: false, registeredCount: 0 };

    let successCount = 0;
    const failedKeys = [];

    for (const item of hotkeyList) {
        const key = item.hotkey;
        if (!key || typeof key !== "string") continue;

        // Normalize accelerator for Electron (e.g. "CTRL+1" -> "CommandOrControl+1")
        let accelerator = key
            .replace(/CTRL/gi, "CommandOrControl")
            .replace(/CONTROL/gi, "CommandOrControl")
            .replace(/WIN/gi, "Super")
            .replace(/META/gi, "Super")
            .replace(/\bNUMPAD\s*([0-9])\b/gi, "num$1")
            .replace(/^ESC$/i, "Escape")
            .replace(/\+ESC$/i, "+Escape")
            .replace(/^SPACE$/i, "Space")
            .replace(/\+SPACE$/i, "+Space");

        try {
            const isRegistered = globalShortcut.register(accelerator, () => {
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.webContents.send("hotkey:triggered", key);
                }
            });

            if (isRegistered) {
                registeredShortcuts.add(key);
                successCount++;
            } else {
                failedKeys.push(key);
            }
        } catch (err) {
            console.warn(`Failed to register shortcut ${key}:`, err);
            failedKeys.push(key);
        }
    }

    return {
        success: true,
        registeredCount: successCount,
        failedKeys,
    };
}

const ELECTRON_COMMON_APPS = [
    { name: "Google Chrome", processName: "chrome.exe", source: "catalog" },
    { name: "Microsoft Edge", processName: "msedge.exe", source: "catalog" },
    { name: "Mozilla Firefox", processName: "firefox.exe", source: "catalog" },
    { name: "Brave Browser", processName: "brave.exe", source: "catalog" },
    { name: "Opera", processName: "opera.exe", source: "catalog" },
    { name: "Opera GX", processName: "opera_gx.exe", source: "catalog" },
    { name: "1Password", processName: "1Password.exe", source: "catalog" },
    { name: "Bitwarden", processName: "Bitwarden.exe", source: "catalog" },
    { name: "KeePassXC", processName: "KeePassXC.exe", source: "catalog" },
    { name: "Discord", processName: "Discord.exe", source: "catalog" },
    { name: "Steam", processName: "steam.exe", source: "catalog" },
    { name: "Valorant", processName: "VALORANT-Win64-Shipping.exe", source: "catalog" },
    { name: "Counter-Strike 2", processName: "cs2.exe", source: "catalog" },
    { name: "League of Legends", processName: "League of Legends.exe", source: "catalog" },
    { name: "Minecraft / Java", processName: "javaw.exe", source: "catalog" },
    { name: "Roblox", processName: "RobloxPlayerBeta.exe", source: "catalog" },
    { name: "Visual Studio Code", processName: "Code.exe", source: "catalog" },
];

function normProcName(name) {
    return String(name || "").trim().toLowerCase().replace(/\.exe$/, "");
}

function sendHotkeyFilterStatus(nextStatus) {
    const changed =
        hotkeyFilterStatus.paused !== nextStatus.paused ||
        hotkeyFilterStatus.reason !== nextStatus.reason ||
        hotkeyFilterStatus.activeProcess !== nextStatus.activeProcess ||
        hotkeyFilterStatus.matchedRuleName !== nextStatus.matchedRuleName;
    hotkeyFilterStatus = nextStatus;
    if (changed && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("shortcuts:filterStatus", hotkeyFilterStatus);
    }
}

function applyEffectiveHotkeyState(nextStatus) {
    const wasPaused = hotkeyFilterStatus.paused;
    sendHotkeyFilterStatus(nextStatus);
    if (nextStatus.paused && !wasPaused) {
        globalShortcut.unregisterAll();
        registeredShortcuts.clear();
        registerSubtitleOverlayShortcut();
    } else if (!nextStatus.paused && wasPaused) {
        registerGlobalHotkeys(lastRequestedHotkeys);
    }
}

function evaluateForegroundApp(activeProcess, activeTitle, isTextInput) {
    if (hotkeyFilterConfig.manuallyPaused) {
        applyEffectiveHotkeyState({
            paused: true,
            reason: "manual",
            activeProcess,
            activeTitle,
        });
        return;
    }

    if (hotkeyFilterConfig.pauseInTextInputs && isTextInput === true) {
        applyEffectiveHotkeyState({
            paused: true,
            reason: "input",
            activeProcess,
            activeTitle,
        });
        return;
    }

    if (!hotkeyFilterConfig.enabled) {
        applyEffectiveHotkeyState({
            paused: false,
            activeProcess,
            activeTitle,
        });
        return;
    }

    const enabledRules = (hotkeyFilterConfig.allowedApps || []).filter((r) => r && r.enabled);
    if (enabledRules.length === 0) {
        // Filter is on but no app is whitelisted yet: block shortcuts everywhere
        // until the user adds at least one allowed app.
        applyEffectiveHotkeyState({
            paused: true,
            reason: "allowlist",
            activeProcess,
            activeTitle,
        });
        return;
    }

    const procNorm = normProcName(activeProcess);
    const titleLower = String(activeTitle || "").toLowerCase();

    const matchedRule = enabledRules.find((rule) => {
        const ruleProc = normProcName(rule.processName);
        if (!ruleProc || ruleProc !== procNorm) return false;
        if (rule.titleMatch && rule.titleMatch.trim()) {
            return titleLower.includes(rule.titleMatch.trim().toLowerCase());
        }
        return true;
    });

    if (matchedRule) {
        applyEffectiveHotkeyState({
            paused: false,
            activeProcess,
            activeTitle,
            matchedRuleName: matchedRule.name || matchedRule.processName,
        });
    } else {
        applyEffectiveHotkeyState({
            paused: true,
            reason: "app",
            activeProcess,
            activeTitle,
        });
    }
}

// ---------------------------------------------------------------------------
// Auto keys (Soundpad-style): press a key automatically while a sound plays.
// ---------------------------------------------------------------------------

const AUTO_KEY_VK = {
    CTRL: 0x11,
    CONTROL: 0x11,
    ALT: 0x12,
    SHIFT: 0x10,
    WIN: 0x5b,
    META: 0x5b,
    SPACE: 0x20,
    ENTER: 0x0d,
    RETURN: 0x0d,
    TAB: 0x09,
    ESC: 0x1b,
    ESCAPE: 0x1b,
    BACKSPACE: 0x08,
    DELETE: 0x2e,
    INSERT: 0x2d,
    HOME: 0x24,
    END: 0x23,
    PAGEUP: 0x21,
    PAGEDOWN: 0x22,
    UP: 0x26,
    DOWN: 0x28,
    LEFT: 0x25,
    RIGHT: 0x27,
    "`": 0xc0,
    "-": 0xbd,
    "=": 0xbb,
    "[": 0xdb,
    "]": 0xdd,
    "\\": 0xdc,
    ";": 0xba,
    "'": 0xde,
    ",": 0xbc,
    ".": 0xbe,
    "/": 0xbf,
};

function resolveAutoKeyVk(part) {
    if (!part) return 0;
    if (Object.prototype.hasOwnProperty.call(AUTO_KEY_VK, part)) {
        return AUTO_KEY_VK[part];
    }
    if (/^[A-Z]$/.test(part)) return part.charCodeAt(0);
    if (/^[0-9]$/.test(part)) return 0x30 + Number(part);
    const fnKey = /^F([1-9]|1[0-9]|2[0-4])$/.exec(part);
    if (fnKey) return 0x70 + Number(fnKey[1]) - 1;
    const numpadKey = /^NUMPAD\s*([0-9])$/.exec(part);
    if (numpadKey) return 0x60 + Number(numpadKey[1]);
    return 0;
}

function resolveAutoKeyVkList(rawHotkey) {
    const parts = String(rawHotkey || "")
        .toUpperCase()
        .split("+")
        .map((part) => part.trim())
        .filter(Boolean);
    if (parts.length === 0 || parts.length > 3) return null;
    const codes = [];
    for (const part of parts) {
        const vk = resolveAutoKeyVk(part);
        if (!vk) return null;
        codes.push(vk);
    }
    return codes;
}

const AUTO_KEY_SENDER_SCRIPT = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class LirKeySender {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
}
"@
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  $parts = $line.Trim().Split(' ')
  if ($parts.Length -lt 2) { continue }
  $codes = @()
  for ($i = 1; $i -lt $parts.Length; $i++) {
    $codes += [Convert]::ToInt32($parts[$i], 16)
  }
  if ($parts[0] -eq 'D') {
    foreach ($c in $codes) {
      [LirKeySender]::keybd_event([byte]$c, 0, 0, [UIntPtr]::Zero)
      Start-Sleep -Milliseconds 12
    }
  } elseif ($parts[0] -eq 'U') {
    foreach ($c in $codes) {
      [LirKeySender]::keybd_event([byte]$c, 0, 2, [UIntPtr]::Zero)
      Start-Sleep -Milliseconds 12
    }
  }
}
`;

function ensureAutoKeySender() {
    if (process.platform !== "win32") return false;
    if (autoKeySender && !autoKeySender.killed && autoKeySender.stdin.writable) {
        return true;
    }
    try {
        const child = spawn(
            "powershell",
            ["-NoProfile", "-WindowStyle", "Hidden", "-Command", AUTO_KEY_SENDER_SCRIPT],
            { windowsHide: true, stdio: ["pipe", "ignore", "ignore"] },
        );
        child.stdin.on("error", () => {});
        child.on("error", (err) => {
            console.warn("Auto key sender failed:", err);
            if (autoKeySender === child) {
                autoKeySender = null;
                autoKeyHeldVks = [];
            }
        });
        child.on("exit", () => {
            if (autoKeySender === child) {
                autoKeySender = null;
                autoKeyHeldVks = [];
            }
        });
        autoKeySender = child;
        return true;
    } catch (err) {
        console.warn("Auto key sender could not start:", err);
        autoKeySender = null;
        return false;
    }
}

function sendAutoKeyEvent(direction, vkList) {
    if (!vkList || vkList.length === 0) return false;
    if (!ensureAutoKeySender() || !autoKeySender?.stdin.writable) return false;
    const payload = `${direction} ${vkList.map((vk) => vk.toString(16)).join(" ")}\n`;
    try {
        autoKeySender.stdin.write(payload);
        return true;
    } catch (err) {
        console.warn("Auto key write failed:", err);
        return false;
    }
}

function autoKeyConditionMatches(rule) {
    if (rule.condition === "fullscreen") {
        return lastForegroundInfo.isFullscreen === true;
    }
    if (rule.condition === "app-foreground") {
        const apps = (rule.apps || []).map(normProcName).filter(Boolean);
        if (apps.length === 0) return false;
        return apps.includes(normProcName(lastForegroundInfo.proc));
    }
    return true;
}

function releaseAutoKeys() {
    for (const active of autoKeyActiveRules.values()) {
        if (active && active.target) {
            sendAutoKeyEvent("U", [...active.target].reverse());
        }
    }
    autoKeyActiveRules.clear();
    return true;
}

// A macro key: while the trigger key is held down, the rule's target key is
// held (hold) or pressed once (tap). The trigger is watched globally through
// GetAsyncKeyState so it works while another app has focus.
const AUTO_KEY_TRIGGER_SCRIPT = (vkList) => `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class LirKeyWatch {
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
}
"@
$keys = @(${vkList.join(",")})
$state = @{}
foreach ($k in $keys) { $state[$k] = $false }
$out = [Console]::Out
while ($true) {
  foreach ($k in $keys) {
    $down = (([LirKeyWatch]::GetAsyncKeyState($k)) -band 0x8000) -ne 0
    if ($down -ne $state[$k]) {
      $state[$k] = $down
      if ($down) { $out.WriteLine("D $k") } else { $out.WriteLine("U $k") }
      $out.Flush()
    }
  }
  Start-Sleep -Milliseconds 25
}
`;

function stopAutoKeyTriggerWatcher() {
    if (autoKeyTriggerWatcher) {
        try {
            autoKeyTriggerWatcher.kill();
        } catch {}
        autoKeyTriggerWatcher = null;
    }
    autoKeyTriggerVks = [];
    autoKeyDownSet.clear();
}

function handleAutoKeyTriggerEdge(direction, vk) {
    if (!Number.isFinite(vk) || !vk) return;
    if (direction === "D") {
        autoKeyDownSet.add(vk);
    } else {
        autoKeyDownSet.delete(vk);
    }

    if (!autoKeysConfig.enabled) return;
    const rules = autoKeysConfig.rules || [];

    if (direction === "D") {
        for (const rule of rules) {
            if (!rule || !rule.enabled) continue;
            if (autoKeyActiveRules.has(rule.id)) continue;
            const trigger = resolveAutoKeyVkList(rule.triggerHotkey);
            if (!trigger || !trigger.includes(vk)) continue;
            if (!trigger.every((code) => autoKeyDownSet.has(code))) continue;
            if (!autoKeyConditionMatches(rule)) continue;
            const target = resolveAutoKeyVkList(rule.hotkey);
            if (!target) continue;

            if (rule.mode === "tap") {
                sendAutoKeyEvent("D", target);
                setTimeout(
                    () => sendAutoKeyEvent("U", [...target].reverse()),
                    70,
                );
                autoKeyActiveRules.set(rule.id, { target: null });
            } else {
                sendAutoKeyEvent("D", target);
                autoKeyActiveRules.set(rule.id, { target });
            }
        }
        return;
    }

    for (const [ruleId, active] of [...autoKeyActiveRules]) {
        const rule = rules.find((item) => item && item.id === ruleId);
        const trigger = rule ? resolveAutoKeyVkList(rule.triggerHotkey) : null;
        if (!trigger) {
            if (active.target) {
                sendAutoKeyEvent("U", [...active.target].reverse());
            }
            autoKeyActiveRules.delete(ruleId);
            continue;
        }
        if (trigger.every((code) => autoKeyDownSet.has(code))) continue;
        if (active.target) {
            sendAutoKeyEvent("U", [...active.target].reverse());
        }
        autoKeyActiveRules.delete(ruleId);
    }
}

function syncAutoKeyTriggerWatcher() {
    if (process.platform !== "win32") return;

    const codes = new Set();
    if (autoKeysConfig.enabled) {
        for (const rule of autoKeysConfig.rules || []) {
            if (!rule || !rule.enabled) continue;
            const trigger = resolveAutoKeyVkList(rule.triggerHotkey);
            if (trigger) trigger.forEach((vk) => codes.add(vk));
        }
    }
    const list = [...codes].sort((a, b) => a - b);
    if (
        autoKeyTriggerWatcher &&
        list.join(",") === autoKeyTriggerVks.join(",")
    ) {
        return;
    }

    stopAutoKeyTriggerWatcher();
    releaseAutoKeys();
    autoKeyTriggerVks = list;
    if (list.length === 0) return;

    try {
        const child = spawn(
            "powershell",
            [
                "-NoProfile",
                "-WindowStyle",
                "Hidden",
                "-Command",
                AUTO_KEY_TRIGGER_SCRIPT(list),
            ],
            { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] },
        );
        let buffer = "";
        child.stdout.setEncoding("utf8");
        child.stdout.on("data", (chunk) => {
            buffer += chunk;
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() || "";
            for (const line of lines) {
                const parts = line.trim().split(/\s+/);
                if (parts.length !== 2) continue;
                handleAutoKeyTriggerEdge(parts[0], parseInt(parts[1], 10));
            }
        });
        child.on("error", (err) => {
            console.warn("Auto key trigger watcher failed:", err);
            if (autoKeyTriggerWatcher === child) {
                autoKeyTriggerWatcher = null;
                autoKeyDownSet.clear();
            }
        });
        child.on("exit", () => {
            if (autoKeyTriggerWatcher === child) {
                autoKeyTriggerWatcher = null;
                autoKeyDownSet.clear();
            }
        });
        autoKeyTriggerWatcher = child;
    } catch (err) {
        console.warn("Auto key trigger watcher could not start:", err);
        autoKeyTriggerWatcher = null;
    }
}

function stopAutoKeySender() {
    releaseAutoKeys();
    stopAutoKeyTriggerWatcher();
    if (autoKeySender) {
        try {
            autoKeySender.stdin.end();
        } catch {}
        try {
            autoKeySender.kill();
        } catch {}
        autoKeySender = null;
    }
}

function stopForegroundWatcher() {
    if (fgWatcherTimer) {
        clearInterval(fgWatcherTimer);
        fgWatcherTimer = null;
    }
    if (fgWatchdogTimer) {
        clearInterval(fgWatchdogTimer);
        fgWatchdogTimer = null;
    }
    if (fgRestartTimer) {
        clearTimeout(fgRestartTimer);
        fgRestartTimer = null;
    }
    if (fgPsProcess) {
        try {
            fgPsProcess.kill();
        } catch {}
        fgPsProcess = null;
    }
}

function scheduleForegroundWatcherRestart() {
    if (isAppQuitting || fgRestartTimer) return;
    fgRestartTimer = setTimeout(() => {
        fgRestartTimer = null;
        startForegroundWatcherIfNeeded();
    }, 3000);
}

function startForegroundWatcherHeartbeat(child) {
    if (fgWatchdogTimer) clearInterval(fgWatchdogTimer);
    fgLastEventAt = Date.now();
    fgWatchdogTimer = setInterval(() => {
        if (isAppQuitting || fgPsProcess !== child) return;
        if (Date.now() - fgLastEventAt < 12000) return;
        console.warn("Foreground watcher stalled; restarting.");
        try {
            child.kill();
        } catch {}
        if (fgPsProcess === child) fgPsProcess = null;
        if (fgWatchdogTimer) {
            clearInterval(fgWatchdogTimer);
            fgWatchdogTimer = null;
        }
        startForegroundWatcherIfNeeded();
    }, 4000);
}

function startForegroundWatcherIfNeeded() {
    const hasRules =
        hotkeyFilterConfig.enabled &&
        Array.isArray(hotkeyFilterConfig.allowedApps) &&
        hotkeyFilterConfig.allowedApps.some((r) => r && r.enabled);

    // The text/password input guard and the empty-allowlist block apply
    // independently from the app allowlist, so the watcher must also run when
    // only one of those options is enabled.
    // Auto keys also need foreground data for their conditions.
    const needsAutoKeyContext =
        autoKeysConfig.enabled &&
        Array.isArray(autoKeysConfig.rules) &&
        autoKeysConfig.rules.some(
            (rule) => rule && rule.enabled && rule.condition && rule.condition !== "always",
        );

    const needsWatcher =
        hasRules ||
        hotkeyFilterConfig.enabled ||
        hotkeyFilterConfig.pauseInTextInputs ||
        needsAutoKeyContext;

    if (!needsWatcher || isAppQuitting) {
        stopForegroundWatcher();
        if (hotkeyFilterConfig.manuallyPaused) {
            applyEffectiveHotkeyState({ paused: true, reason: "manual" });
        } else {
            applyEffectiveHotkeyState({ paused: false });
        }
        return;
    }

    if (fgWatcherTimer || fgPsProcess) return;

    if (process.platform === "win32") {
        // NOTE: $PID is a read-only PowerShell automatic variable; using it as the
        // target process id made every loop iteration throw and the watcher never
        // reported a foreground app (app allowlist silently ignored).
        // Text detection combines the focused control class (native Win32/WinForms
        // edit controls report ControlType.Pane through UIA) with UI Automation
        // (Chromium/browser/Electron text fields report ControlType.Edit).
        const psScript = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
[StructLayout(LayoutKind.Sequential)]
public struct LirRect { public int left; public int top; public int right; public int bottom; }
[StructLayout(LayoutKind.Sequential)]
public struct LirGuiThreadInfo {
  public int cbSize;
  public int flags;
  public IntPtr hwndActive;
  public IntPtr hwndFocus;
  public IntPtr hwndCapture;
  public IntPtr hwndMenuOwner;
  public IntPtr hwndMoveSize;
  public IntPtr hwndCaret;
  public LirRect rcCaret;
}
[StructLayout(LayoutKind.Sequential)]
public struct LirMonitorInfo {
  public int cbSize;
  public LirRect rcMonitor;
  public LirRect rcWork;
  public uint dwFlags;
}
public class LirFg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Auto)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll", CharSet=CharSet.Auto)] public static extern int GetClassName(IntPtr hWnd, StringBuilder name, int count);
  [DllImport("user32.dll")] public static extern bool GetGUIThreadInfo(uint idThread, ref LirGuiThreadInfo info);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out LirRect rect);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr hWnd, uint dwFlags);
  [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr hMonitor, ref LirMonitorInfo info);
}
"@
$uiaReady = $false
try {
  Add-Type -AssemblyName UIAutomationClient
  Add-Type -AssemblyName UIAutomationTypes
  $uiaReady = $true
} catch {}
while ($true) {
  try {
    $hwnd = [LirFg]::GetForegroundWindow()
    if ($hwnd -ne [IntPtr]::Zero) {
      [uint32]$fgProcId = 0
      $fgThreadId = [LirFg]::GetWindowThreadProcessId($hwnd, [ref]$fgProcId)
      $sb = New-Object System.Text.StringBuilder 256
      [void][LirFg]::GetWindowText($hwnd, $sb, 256)
      $p = Get-Process -Id $fgProcId -ErrorAction SilentlyContinue
      if ($p) {
        $isTextInput = $false
        try {
          $gti = New-Object LirGuiThreadInfo
          $gti.cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf($gti)
          if ([LirFg]::GetGUIThreadInfo([uint32]$fgThreadId, [ref]$gti)) {
            if ($gti.hwndFocus -ne [IntPtr]::Zero) {
              $cls = New-Object System.Text.StringBuilder 256
              [void][LirFg]::GetClassName($gti.hwndFocus, $cls, 256)
              $clsName = $cls.ToString()
              if ($clsName -match 'EDIT|RichEdit|Scintilla|TEdit|TMemo') { $isTextInput = $true }
            }
            if (-not $isTextInput -and $gti.hwndCaret -ne [IntPtr]::Zero) { $isTextInput = $true }
          }
        } catch {}
        if (-not $isTextInput -and $uiaReady) {
          try {
            $focused = [System.Windows.Automation.AutomationElement]::FocusedElement
            if ($focused -ne $null) {
              $ctrlType = $focused.Current.ControlType.ProgrammaticName
              if ($ctrlType -eq 'ControlType.Edit' -or $focused.Current.IsPassword) {
                $isTextInput = $true
              }
            }
          } catch {}
        }
        $isFullscreen = $false
        try {
          $wrect = New-Object LirRect
          if ([LirFg]::GetWindowRect($hwnd, [ref]$wrect)) {
            $monitor = [LirFg]::MonitorFromWindow($hwnd, 2)
            $minfo = New-Object LirMonitorInfo
            $minfo.cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf($minfo)
            if ([LirFg]::GetMonitorInfo($monitor, [ref]$minfo)) {
              $dx = [math]::Abs($wrect.left - $minfo.rcMonitor.left) + [math]::Abs($wrect.right - $minfo.rcMonitor.right)
              $dy = [math]::Abs($wrect.top - $minfo.rcMonitor.top) + [math]::Abs($wrect.bottom - $minfo.rcMonitor.bottom)
              if ($dx -le 4 -and $dy -le 4) { $isFullscreen = $true }
            }
          }
        } catch {}
        $obj = @{ proc = "$($p.ProcessName).exe"; title = $sb.ToString(); isTextInput = $isTextInput; isFullscreen = $isFullscreen } | ConvertTo-Json -Compress
        Write-Output $obj
      }
    }
  } catch {}
  Start-Sleep -Milliseconds 400
}
`;
        try {
            const child = spawn("powershell", ["-NoProfile", "-WindowStyle", "Hidden", "-Command", psScript], {
                windowsHide: true,
            });
            fgPsProcess = child;
            startForegroundWatcherHeartbeat(child);
            let buffer = "";
            child.stdout.on("data", (chunk) => {
                fgLastEventAt = Date.now();
                buffer += chunk.toString("utf8");
                const lines = buffer.split(/\r?\n/);
                buffer = lines.pop() || "";
                for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed) continue;
                    try {
                        const parsed = JSON.parse(trimmed);
                        lastForegroundInfo = {
                            proc: parsed.proc || "",
                            title: parsed.title || "",
                            isFullscreen: parsed.isFullscreen === true,
                        };
                        evaluateForegroundApp(
                            parsed.proc,
                            parsed.title,
                            parsed.isTextInput === true,
                        );
                    } catch {}
                }
            });
            child.on("error", (err) => {
                console.warn("Foreground watcher failed:", err);
                if (fgPsProcess === child) fgPsProcess = null;
                scheduleForegroundWatcherRestart();
            });
            child.on("exit", () => {
                if (fgPsProcess === child) fgPsProcess = null;
                scheduleForegroundWatcherRestart();
            });
            return;
        } catch (err) {
            console.warn("Foreground watcher fallback:", err);
        }
    }

    // macOS / Linux lightweight poll fallback
    fgWatcherTimer = setInterval(async () => {
        try {
            if (process.platform === "darwin") {
                const { stdout } = await execFileAsync("osascript", [
                    "-e",
                    'tell application "System Events" to get {name of first application process whose frontmost is true, ""}',
                ]);
                const proc = stdout.split(",")[0]?.trim();
                if (proc) evaluateForegroundApp(proc, "");
            } else if (process.platform === "linux") {
                const { stdout } = await execFileAsync("sh", [
                    "-c",
                    'wid=$(xprop -root _NET_ACTIVE_WINDOW 2>/dev/null | awk "{print \\$NF}"); if [ -n "$wid" ] && [ "$wid" != "0x0" ]; then pid=$(xprop -id "$wid" _NET_WM_PID 2>/dev/null | awk "{print \\$NF}"); title=$(xprop -id "$wid" _NET_WM_NAME 2>/dev/null | cut -d\\\" -f2); proc=$(ps -p "$pid" -o comm= 2>/dev/null); echo "$proc|$title"; fi',
                ]);
                const [proc, title] = stdout.trim().split("|");
                if (proc) evaluateForegroundApp(proc, title || "");
            }
        } catch {}
    }, 800);
}

async function scanElectronSystemApps() {
    const appMap = new Map();
    const put = (item) => {
        if (!item || !item.processName) return;
        const key = normProcName(item.processName);
        if (!key) return;
        const existing = appMap.get(key);
        if (!existing || (existing.source === "catalog" && item.source !== "catalog")) {
            appMap.set(key, item);
        }
    };

    try {
        if (process.platform === "win32") {
            const { stdout } = await execFileAsync(
                "powershell",
                [
                    "-NoProfile",
                    "-Command",
                    "Get-Process | Where-Object {$_.MainWindowTitle -ne ''} | Select-Object ProcessName,MainWindowTitle,Path | ConvertTo-Json -Compress",
                ],
                { timeout: 4500, windowsHide: true },
            );
            const parsed = JSON.parse(stdout || "[]");
            const list = Array.isArray(parsed) ? parsed : [parsed];
            for (const p of list) {
                if (!p || !p.ProcessName) continue;
                put({
                    name: p.ProcessName,
                    processName: `${p.ProcessName}.exe`,
                    windowTitle: p.MainWindowTitle || undefined,
                    path: p.Path || undefined,
                    source: "running",
                });
            }

            // Start Menu shortcuts
            const { stdout: lnkOut } = await execFileAsync(
                "powershell",
                [
                    "-NoProfile",
                    "-Command",
                    "$sh=New-Object -ComObject WScript.Shell; @(\"$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\",\"$env:AppData\\Microsoft\\Windows\\Start Menu\\Programs\") | ForEach-Object { if (Test-Path $_) { Get-ChildItem $_ -Filter *.lnk -Recurse -ErrorAction SilentlyContinue } } | Select-Object -First 80 | ForEach-Object { try { $s=$sh.CreateShortcut($_.FullName); if($s.TargetPath -like '*.exe'){ [PSCustomObject]@{Name=$_.BaseName;Exe=[System.IO.Path]::GetFileName($s.TargetPath);Path=$s.TargetPath} } } catch {} } | ConvertTo-Json -Compress",
                ],
                { timeout: 6000, windowsHide: true },
            );
            const lnkParsed = JSON.parse(lnkOut || "[]");
            const lnkList = Array.isArray(lnkParsed) ? lnkParsed : [lnkParsed];
            for (const item of lnkList) {
                if (!item || !item.Exe) continue;
                put({
                    name: item.Name || item.Exe.replace(/\.exe$/i, ""),
                    processName: item.Exe,
                    path: item.Path,
                    source: "installed",
                });
            }
        } else if (process.platform === "darwin") {
            if (fs.existsSync("/Applications")) {
                for (const entry of fs.readdirSync("/Applications")) {
                    if (entry.endsWith(".app")) {
                        const base = entry.replace(/\.app$/, "");
                        put({
                            name: base,
                            processName: base,
                            path: `/Applications/${entry}`,
                            source: "installed",
                        });
                    }
                }
            }
        } else {
            const { stdout } = await execFileAsync("ps", ["-e", "-o", "comm="], { timeout: 2500 });
            for (const line of stdout.split(/\r?\n/)) {
                const comm = line.trim();
                if (comm && !comm.startsWith("kworker")) {
                    put({ name: comm, processName: comm, source: "running" });
                }
            }
            for (const dir of ["/usr/share/applications", path.join(os.homedir(), ".local/share/applications")]) {
                if (!fs.existsSync(dir)) continue;
                for (const file of fs.readdirSync(dir)) {
                    if (!file.endsWith(".desktop")) continue;
                    try {
                        const txt = fs.readFileSync(path.join(dir, file), "utf8");
                        const nm = txt.match(/^Name=(.+)$/m)?.[1]?.trim();
                        const ex = txt.match(/^Exec=(.+)$/m)?.[1]?.trim()?.split(/\s+/)[0];
                        if (nm && ex) {
                            put({ name: nm, processName: path.basename(ex), source: "installed" });
                        }
                    } catch {}
                }
            }
        }
    } catch (err) {
        console.warn("App scan error:", err);
    }

    const rank = { running: 0, installed: 1 };
    return Array.from(appMap.values()).sort((a, b) => {
        if (rank[a.source] !== rank[b.source]) return rank[a.source] - rank[b.source];
        return a.name.localeCompare(b.name);
    });
}

// App lifecycle
app.whenReady().then(async () => {
    if (!hasSingleInstanceLock) return;
    if (process.platform === "win32") {
        app.setAppUserModelId("com.lir.soundboard");
    }

    // Automatically grant microphone and media permissions without OS prompt blocking
    session.defaultSession.setPermissionCheckHandler(
        (_webContents, permission) => {
            return true;
        },
    );

    session.defaultSession.setPermissionRequestHandler(
        (_webContents, permission, callback) => {
            callback(true);
        },
    );

    if (session.defaultSession.setDevicePermissionHandler) {
        session.defaultSession.setDevicePermissionHandler(() => true);
    }

    initPersistentStore();
    const savedStartupMode = persistedKvStore["lir.startupMode"];
    startupMode = ["motor", "normal", "background", "none"].includes(
        savedStartupMode,
    )
        ? savedStartupMode
        : "motor";
    if (startupMode !== savedStartupMode) {
        persistedKvStore["lir.startupMode"] = startupMode;
        storeDirty = true;
    }
    // Re-register on every launch so existing installations are migrated from
    // Electron's runtime executable to the packaged Lir executable.
    syncWindowsStartup(startupMode);
    if (persistedKvStore["lir.trayVisible"] === undefined) {
        persistedKvStore["lir.trayVisible"] = "true";
        storeDirty = true;
    }
    trayVisible = persistedKvStore["lir.trayVisible"] !== "false";
    if (persistedKvStore["lir.closeBehavior"] === undefined) {
        persistedKvStore["lir.closeBehavior"] = "continue";
        storeDirty = true;
    }
    closeBehavior =
        persistedKvStore["lir.closeBehavior"] === "quit"
            ? "quit"
            : "continue";
    startedHidden =
        process.argv.includes("--hidden") ||
        process.argv.includes("--background") ||
        process.argv.includes("--audio-engine") ||
        startupMode === "motor" ||
        startupMode === "background";
    flushPersistentStoreSync();
    setTrayVisible(trayVisible);

    try {
        const mod = await import("./localApiServer.mjs");
        localApiBaseUrl = await mod.startLocalApiServer({
            dataDir: path.join(app.getPath("userData"), "lir-cache"),
        });
        localUiBaseUrl = mod.getUiBaseUrl?.() || "";
        stopElectronLocalApi = mod.stopLocalApiServer;
    } catch (err) {
        console.warn("Electron local API server failed to start:", err);
    }

    ipcMain.on("api:getBaseUrlSync", (event) => {
        event.returnValue = localApiBaseUrl || "";
    });

    ipcMain.on("store:getSnapshotSync", (event) => {
        if (mainWindow && event.sender !== mainWindow.webContents) {
            event.returnValue = {};
            return;
        }
        event.returnValue = { ...persistedKvStore };
    });

    ipcMain.on("store:setItemSync", (event, key, value) => {
        if (
            (mainWindow && event.sender !== mainWindow.webContents) ||
            !isValidStoreKey(key) ||
            typeof value !== "string"
        ) {
            event.returnValue = false;
            return;
        }
        persistedKvStore[key] = value;
        storeDirty = true;
        flushPersistentStoreSync();
        event.returnValue = true;
    });

    ipcMain.handle("store:setItem", (event, key, value) => {
        if (
            (mainWindow && event.sender !== mainWindow.webContents) ||
            !isValidStoreKey(key) ||
            typeof value !== "string"
        ) {
            return false;
        }
        persistedKvStore[key] = value;
        schedulePersistentStoreFlush();
        return true;
    });

    ipcMain.handle("store:removeItem", (event, key) => {
        if (
            (mainWindow && event.sender !== mainWindow.webContents) ||
            !isValidStoreKey(key)
        ) {
            return false;
        }
        delete persistedKvStore[key];
        schedulePersistentStoreFlush();
        return true;
    });

    ipcMain.handle("assets:saveAudio", async (event, assetId, dataUrl) => {
        if (
            (mainWindow && event.sender !== mainWindow.webContents) ||
            !isValidAssetId(assetId) ||
            typeof dataUrl !== "string" ||
            !dataUrl
        ) {
            return false;
        }
        const writeTask = (async () => {
            await fs.promises.mkdir(assetsDirPath, { recursive: true });
            const targetPath = resolveConfinedAssetPath(assetId);
            const tmpPath = `${targetPath}.tmp-${Date.now()}`;
            await fs.promises.writeFile(tmpPath, dataUrl, "utf8");
            await fs.promises.rename(tmpPath, targetPath);
            return true;
        })();
        pendingAssetWrites.set(assetId, writeTask);
        try {
            return await writeTask;
        } catch (err) {
            console.warn("Medya varlığı diske yazılamadı:", err);
            return false;
        } finally {
            if (pendingAssetWrites.get(assetId) === writeTask) {
                pendingAssetWrites.delete(assetId);
            }
        }
    });

    ipcMain.handle("assets:readAudio", async (event, assetId) => {
        if (
            (mainWindow && event.sender !== mainWindow.webContents) ||
            !isValidAssetId(assetId)
        ) {
            return null;
        }
        const inFlight = pendingAssetWrites.get(assetId);
        if (inFlight) {
            await inFlight.catch(() => {});
        }
        try {
            const targetPath = resolveConfinedAssetPath(assetId);
            if (!fs.existsSync(targetPath)) return null;
            return await fs.promises.readFile(targetPath, "utf8");
        } catch {
            return null;
        }
    });

    ipcMain.handle("assets:deleteAudio", async (event, assetId) => {
        if (
            (mainWindow && event.sender !== mainWindow.webContents) ||
            !isValidAssetId(assetId)
        ) {
            return false;
        }
        try {
            const targetPath = resolveConfinedAssetPath(assetId);
            await fs.promises.unlink(targetPath).catch(() => {});
            return true;
        } catch {
            return false;
        }
    });

    if (startupMode === "motor" || process.argv.includes("--audio-engine")) {
        createAudioEngineWorkerWindow();
        setTimeout(startAudioEngineWorker, 500);
    } else {
        createWindow(
            startupMode !== "background" &&
                !process.argv.includes("--hidden") &&
                !process.argv.includes("--background"),
        );
    }
    // Setup IPC Handlers
    registerSubtitleOverlayShortcut();

    ipcMain.handle("subtitle-overlay:setVisible", (event, visible) => {
        if (
            !mainWindow ||
            event.sender !== mainWindow.webContents ||
            typeof visible !== "boolean"
        ) {
            return false;
        }

        setSubtitleOverlayVisible(visible);
        return true;
    });

    ipcMain.handle("subtitle-overlay:setSettings", (event, settings) => {
        if (
            !mainWindow ||
            event.sender !== mainWindow.webContents ||
            !settings ||
            !["x", "y", "width", "height", "fontSize"].every((key) =>
                Number.isFinite(settings[key]),
            )
        ) {
            return false;
        }

        subtitleOverlaySettings = {
            x: clamp(Math.round(settings.x), 0, 100),
            y: clamp(Math.round(settings.y), 0, 100),
            width: clamp(Math.round(settings.width), 320, 1200),
            height: clamp(Math.round(settings.height), 100, 700),
            fontSize: clamp(Math.round(settings.fontSize), 14, 48),
        };
        applySubtitleOverlaySettings();
        return true;
    });

    ipcMain.on("subtitle-overlay:update", (event, translation) => {
        if (
            !mainWindow ||
            event.sender !== mainWindow.webContents ||
            typeof translation !== "string"
        ) {
            return;
        }

        subtitleOverlayText = translation.slice(0, 2000);
        if (
            subtitleOverlayWindow &&
            !subtitleOverlayWindow.isDestroyed() &&
            subtitleOverlayWindow.webContents.isLoading() === false
        ) {
            subtitleOverlayWindow.webContents.send(
                "subtitle-overlay:update",
                subtitleOverlayText,
            );
        }
    });

    ipcMain.handle("dialog:openSoundFile", async () => {
        if (!mainWindow) return null;

        const result = await dialog.showOpenDialog(mainWindow, {
            title: "Ses Dosyası Seç (Lir)",
            buttonLabel: "Soundboard'a Ekle",
            filters: [
                {
                    name: "Ses Dosyaları",
                    extensions: ["mp3", "wav", "ogg", "flac", "m4a", "aac"],
                },
                { name: "Tüm Dosyalar", extensions: ["*"] },
            ],
            properties: ["openFile", "multiSelections"],
        });

        if (result.canceled || result.filePaths.length === 0) {
            return null;
        }

        // Process chosen files and extract metadata
        return result.filePaths.map((filePath) => {
            const fileName = path.basename(filePath);
            const ext = path.extname(filePath).replace(".", "").toUpperCase();
            let size = 0;
            try {
                const stats = fs.statSync(filePath);
                size = stats.size;
            } catch (e) {
                // ignore
            }

            return {
                path: filePath,
                name: fileName.replace(/\.[^/.]+$/, ""),
                format: ext,
                fileUrl: `file://${filePath.replace(/\\/g, "/")}`,
                size,
            };
        });
    });

    ipcMain.handle("shortcuts:registerAll", (_event, hotkeyList) => {
        lastRequestedHotkeys = Array.isArray(hotkeyList) ? hotkeyList : [];
        if (hotkeyFilterStatus.paused) {
            return {
                success: true,
                registeredCount: 0,
                failedKeys: [],
            };
        }
        return registerGlobalHotkeys(lastRequestedHotkeys);
    });

    ipcMain.handle("shortcuts:unregisterAll", () => {
        lastRequestedHotkeys = [];
        globalShortcut.unregisterAll();
        registeredShortcuts.clear();
        registerSubtitleOverlayShortcut();
        return true;
    });

    ipcMain.handle("apps:listInstalled", async () => {
        return await scanElectronSystemApps();
    });

    ipcMain.handle("autokeys:setConfig", (_event, cfg) => {
        // Never leave a target key stuck down across a config change.
        releaseAutoKeys();
        autoKeysConfig = {
            enabled: Boolean(cfg && cfg.enabled),
            rules: cfg && Array.isArray(cfg.rules) ? cfg.rules : [],
        };
        if (autoKeysConfig.enabled) {
            // Warm up the key sender so the first press does not wait for PowerShell.
            ensureAutoKeySender();
        }
        syncAutoKeyTriggerWatcher();
        startForegroundWatcherIfNeeded();
        return true;
    });

    ipcMain.handle("shortcuts:setFilterConfig", (_event, cfg) => {
        if (!cfg || typeof cfg !== "object") return false;
        hotkeyFilterConfig = {
            enabled: Boolean(cfg.enabled),
            manuallyPaused: Boolean(cfg.manuallyPaused),
            pauseInTextInputs: Boolean(cfg.pauseInTextInputs),
            allowedApps: Array.isArray(cfg.allowedApps) ? cfg.allowedApps : [],
        };
        if (hotkeyFilterConfig.manuallyPaused) {
            applyEffectiveHotkeyState({ paused: true, reason: "manual" });
        } else if (!hotkeyFilterConfig.enabled) {
            applyEffectiveHotkeyState({ paused: false });
        } else if (
            !(hotkeyFilterConfig.allowedApps || []).some((rule) => rule && rule.enabled)
        ) {
            // Enabled but nothing whitelisted: pause right away instead of waiting
            // for the first foreground poll, so the toggle has an immediate effect.
            applyEffectiveHotkeyState({ paused: true, reason: "allowlist" });
        }
        startForegroundWatcherIfNeeded();
        return true;
    });

    ipcMain.handle("updates:check", async () => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);

        try {
            const response = await fetch(GITHUB_RELEASES_API, {
                headers: {
                    Accept: "application/vnd.github+json",
                    "User-Agent": "Lir-Desktop-Updater",
                },
                signal: controller.signal,
            });

            if (!response.ok) {
                throw new Error(
                    `GitHub releases API yanıtı: ${response.status} ${response.statusText}`,
                );
            }

            const releases = await response.json();
            if (!Array.isArray(releases)) {
                throw new Error(
                    "GitHub yanıtında geçerli bir release listesi bulunamadı.",
                );
            }

            const currentVersion = app.getVersion();
            const release = releases.reduce((latest, candidate) => {
                if (
                    !candidate ||
                    candidate.draft ||
                    typeof candidate.tag_name !== "string" ||
                    typeof candidate.html_url !== "string" ||
                    !candidate.html_url.startsWith(
                        "https://github.com/SiberizmBey/Lir/releases/",
                    ) ||
                    !parseVersion(candidate.tag_name) ||
                    !isNewerVersion(candidate.tag_name, currentVersion)
                ) {
                    return latest;
                }

                return !latest ||
                    isNewerVersion(candidate.tag_name, latest.tag_name)
                    ? candidate
                    : latest;
            }, null);

            if (!release) return null;

            return {
                version: release.tag_name,
                title:
                    typeof release.name === "string" && release.name.trim()
                        ? release.name
                        : `Lir ${release.tag_name}`,
                notes: typeof release.body === "string" ? release.body : "",
                url: release.html_url,
            };
        } finally {
            clearTimeout(timeout);
        }
    });

    ipcMain.on("updates:openRelease", (_event, url) => {
        if (
            typeof url === "string" &&
            url.startsWith("https://github.com/SiberizmBey/Lir/releases/")
        ) {
            shell.openExternal(url);
        }
    });

    // Window operations
    ipcMain.on("window:minimize", () => {
        if (mainWindow) mainWindow.minimize();
    });

    ipcMain.on("window:maximize", () => {
        if (mainWindow) {
            if (mainWindow.isMaximized()) {
                mainWindow.unmaximize();
            } else {
                mainWindow.maximize();
            }
        }
    });

    ipcMain.on("window:close", () => {
        if (mainWindow) {
            if (closeBehavior === "continue" && trayVisible) {
                mainWindow.hide();
            } else {
                mainWindow.close();
            }
        }
    });

    ipcMain.handle("window:isMaximized", () => {
        return mainWindow ? mainWindow.isMaximized() : false;
    });

    ipcMain.handle("app:getVersion", () => app.getVersion());

    ipcMain.handle("startup:getStatus", () => ({
        startupMode: ["motor", "normal", "background", "none"].includes(
            startupMode,
        )
            ? startupMode
            : app.getLoginItemSettings().openAtLogin
              ? app.getLoginItemSettings().openAsHidden
                  ? (app.getLoginItemSettings().args || []).includes("--audio-engine")
                      ? "motor"
                      : "background"
                  : "normal"
              : "none",
        trayVisible,
        closeBehavior,
    }));

    ipcMain.handle("startup:setMode", (event, mode) => {
        if (!mainWindow || event.sender !== mainWindow.webContents) return false;
        if (!["motor", "normal", "background", "none"].includes(mode)) return false;
        syncWindowsStartup(mode);
        startupMode = mode;
        persistedKvStore["lir.startupMode"] = mode;
        storeDirty = true;
        schedulePersistentStoreFlush();

        if (mode === "motor") {
            setTimeout(startAudioEngineOnly, 100);
        } else if (mode === "background") {
            const hadWorker = Boolean(
                audioEngineWindow && !audioEngineWindow.isDestroyed(),
            );
            stopAudioEngineWorker();
            if (!mainWindow || mainWindow.isDestroyed()) {
                if (hadWorker) setTimeout(() => createWindow(false), 180);
                else createWindow(false);
            }
            else mainWindow.hide();
        } else if (mode === "normal") {
            stopAudioEngineWorker();
            if (!mainWindow || mainWindow.isDestroyed()) createWindow(true);
            else showMainWindow();
        } else {
            stopAudioEngineWorker();
            if (!mainWindow || mainWindow.isDestroyed()) createWindow(true);
            else showMainWindow();
        }
        return true;
    });

    ipcMain.handle("startup:setTrayVisible", (event, visible) => {
        if (!mainWindow || event.sender !== mainWindow.webContents) return false;
        if (typeof visible !== "boolean") return false;
        persistedKvStore["lir.trayVisible"] = String(visible);
        storeDirty = true;
        schedulePersistentStoreFlush();
        setTrayVisible(visible);
        return true;
    });

    ipcMain.handle("startup:setCloseBehavior", (event, behavior) => {
        if (!mainWindow || event.sender !== mainWindow.webContents) return false;
        if (behavior !== "continue" && behavior !== "quit") return false;
        closeBehavior = behavior;
        persistedKvStore["lir.closeBehavior"] = behavior;
        storeDirty = true;
        schedulePersistentStoreFlush();
        return true;
    });

    ipcMain.on("shell:openExternal", (_event, url) => {
        if (url && (url.startsWith("https://") || url.startsWith("http://"))) {
            shell.openExternal(url);
        }
    });

    // Discord Rich Presence IPC
    ipcMain.handle("discord:getStatus", () => getDiscordStatus());

    ipcMain.handle("discord:setEnabled", (_event, enabled) => {
        if (typeof enabled !== "boolean") {
            throw new Error("Discord RPC ayarı geçersiz.");
        }
        return setDiscordRPCEnabled(enabled);
    });

    ipcMain.handle("discord:setActivity", (_event, activity) => {
        updateDiscordActivity(activity);
        return true;
    });

    ipcMain.handle("discord:reconnect", () => {
        if (!isRpcEnabled) return false;
        initDiscordRPC();
        return isRpcConnected;
    });

    app.on("activate", () => {
        showMainWindow();
    });

    isAppInitialized = true;
    if (shouldOpenMainWindow) {
        shouldOpenMainWindow = false;
        showMainWindow();
    }
});

let isQuittingAfterFlush = false;

app.on("before-quit", (event) => {
    isAppQuitting = true;
    flushPersistentStoreSync();
    try {
        session.defaultSession.flushStorageData();
    } catch {
        // ignore
    }
    if (!isQuittingAfterFlush && pendingAssetWrites.size > 0) {
        event.preventDefault();
        isQuittingAfterFlush = true;
        Promise.allSettled(Array.from(pendingAssetWrites.values())).finally(() => {
            flushPersistentStoreSync();
            app.quit();
        });
    }
});

app.on("will-quit", () => {
    isAppQuitting = true;
    flushPersistentStoreSync();
    try {
        session.defaultSession.flushStorageData();
    } catch {
        // ignore
    }
    stopForegroundWatcher();
    stopAutoKeySender();
    if (stopElectronLocalApi) {
        void stopElectronLocalApi().catch(() => {});
    }
    // Clean up Discord RPC
    if (rpcClient) {
        try {
            rpcClient.destroy();
        } catch (e) {}
        rpcClient = null;
    }
    // Unregister all global shortcuts to avoid locking OS shortcuts
    globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
    flushPersistentStoreSync();
    if (
        process.platform !== "darwin" &&
        (closeBehavior === "quit" || !trayVisible)
    ) {
        app.quit();
    }
});
