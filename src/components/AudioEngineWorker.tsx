import { useEffect } from "react";
import { audioEngine } from "../utils/audioEngine";
import { getPersistentItem } from "../utils/persistentStore";
import { DEFAULT_VOICE_CHANGER_CONFIG } from "../utils/voicePresets";
import type { AudioRoutingConfig, VoiceChangerConfig } from "../types/sound";

const ROUTING_KEY = "lir_soundboard_config_v1";
const VOICE_KEY = "lir_voice_changer_v1";

const DEFAULT_ROUTING: Partial<AudioRoutingConfig> = {
    primaryDeviceId: "default",
    secondaryDeviceId: "default",
    dualOutputEnabled: false,
    masterVolume: 0.85,
    micPassThrough: false,
    micDeviceId: "default",
    micVolume: 1,
};

function readWorkerSettings() {
    let routing = DEFAULT_ROUTING as AudioRoutingConfig;
    let voice = { ...DEFAULT_VOICE_CHANGER_CONFIG } as VoiceChangerConfig;

    try {
        const savedRouting = getPersistentItem(ROUTING_KEY);
        if (savedRouting) routing = { ...routing, ...JSON.parse(savedRouting) };
    } catch {
        // Keep defaults if the persisted routing is invalid.
    }

    try {
        const savedVoice = getPersistentItem(VOICE_KEY);
        if (savedVoice) voice = { ...voice, ...JSON.parse(savedVoice) };
    } catch {
        // Keep defaults if the persisted voice settings are invalid.
    }

    return { routing, voice };
}

async function startWorker() {
    const { routing, voice } = readWorkerSettings();
    audioEngine.setRoutingConfig(
        routing.primaryDeviceId,
        routing.secondaryDeviceId,
        routing.dualOutputEnabled,
        routing.masterVolume,
        routing.muteMicOnPlay,
        routing.monitorVolume,
    );
    audioEngine.setVoiceChangerConfig(voice);
    await audioEngine.setMicrophonePassThrough(
        routing.micPassThrough,
        routing.micDeviceId,
        routing.micVolume,
    );
}

async function stopWorker() {
    await audioEngine.setMicrophonePassThrough(false);
}

export function AudioEngineWorker() {
    useEffect(() => {
        void startWorker();

        const unsubscribe = window.electronAPI?.onAudioEngineCommand?.(
            async (command) => {
                if (command === "start") await startWorker();
                if (command === "stop") await stopWorker();
            },
        );

        const stopOnUnload = () => {
            void stopWorker();
        };
        window.addEventListener("beforeunload", stopOnUnload);

        return () => {
            unsubscribe?.();
            window.removeEventListener("beforeunload", stopOnUnload);
            void stopWorker();
        };
    }, []);

    return null;
}
