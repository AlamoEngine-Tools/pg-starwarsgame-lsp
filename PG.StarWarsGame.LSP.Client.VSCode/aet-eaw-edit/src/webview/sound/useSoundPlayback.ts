// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A sound's playback (#499): the samples played through the audio device, from where the playhead
// stands, once or looping, at the speed set. The playhead is worked out from the device's clock rather
// than counted, so it stays where the sound is.
//
// Playback stops when the sound changes and when the page goes away: a player that keeps sounding after
// it shows another sound, or after its tab closes, plays what nobody is looking at.
//
// The volume is the listener's, not the sound's: it stays when the sound changes, and it starts at half
// the slider, a quarter of the recording's level, because the games' sounds are mastered loud.

import { useCallback, useEffect, useRef, useState } from "react";

import { type PlayState, playheadAt, volumeGain } from "./soundModel";

export interface SoundPlayback {
    playing: boolean;
    loop: boolean;
    speed: number;
    /** Where the volume slider stands, from 0 to 1. */
    volume: number;
    /** The playhead, in seconds of the sound. */
    position: number;
    /** The sound's length in seconds; 0 with nothing to play. */
    duration: number;
    /** Plays from the playhead; from the start once a sound played once has ended. */
    play: () => void;
    pause: () => void;
    seek: (seconds: number) => void;
    setLoop: (loop: boolean) => void;
    setSpeed: (speed: number) => void;
    setVolume: (volume: number) => void;
}

const STOPPED: PlayState = {
    playing: false,
    from: 0,
    since: 0,
    speed: 1,
    loop: false,
};

/** Where the volume slider starts. */
const START_VOLUME = 0.5;

/** How fast a volume change takes, in seconds: quick, without the click of a jump. */
const VOLUME_RAMP = 0.015;

export function useSoundPlayback(audio: AudioBuffer | null): SoundPlayback {
    const context = useRef<AudioContext | null>(null);
    const gain = useRef<GainNode | null>(null);
    const source = useRef<AudioBufferSourceNode | null>(null);
    const [state, setState] = useState<PlayState>(STOPPED);
    const current = useRef(state);
    const [position, setPosition] = useState(0);
    const [volume, setVolumeState] = useState(START_VOLUME);
    const volumeNow = useRef(volume);
    const duration = audio?.duration ?? 0;

    const commit = useCallback((next: PlayState) => {
        current.current = next;
        setState(next);
    }, []);

    const now = () => context.current?.currentTime ?? 0;
    const at = useCallback(
        () => playheadAt(current.current, now(), duration),
        [duration],
    );

    const stopSource = useCallback(() => {
        const playingSource = source.current;
        source.current = null;
        if (playingSource !== null) {
            playingSource.onended = null;
            try {
                playingSource.stop();
            } catch {
                // Never started, or already stopped.
            }
            playingSource.disconnect();
        }
    }, []);

    /** Starts the samples from `from` seconds, with the loop and the speed the state holds. */
    const startFrom = useCallback(
        (from: number) => {
            if (audio === null) {
                return;
            }
            const device = (context.current ??= new AudioContext());
            if (gain.current === null) {
                gain.current = device.createGain();
                gain.current.gain.value = volumeGain(volumeNow.current);
                gain.current.connect(device.destination);
            }
            void device.resume();
            stopSource();
            const node = device.createBufferSource();
            node.buffer = audio;
            node.loop = current.current.loop;
            node.playbackRate.value = current.current.speed;
            node.connect(gain.current);
            node.onended = () => {
                // A sound played once has reached its end.
                if (source.current === node) {
                    source.current = null;
                    commit({
                        ...current.current,
                        playing: false,
                        from: duration,
                    });
                    setPosition(duration);
                }
            };
            node.start(0, from);
            source.current = node;
            commit({
                ...current.current,
                playing: true,
                from,
                since: device.currentTime,
            });
        },
        [audio, duration, commit, stopSource],
    );

    // Another sound, or none: whatever played stops, and the playhead goes back to the start.
    useEffect(() => {
        stopSource();
        commit({ ...current.current, playing: false, from: 0 });
        setPosition(0);
    }, [audio, commit, stopSource]);

    // The page goes away: the device is let go.
    useEffect(
        () => () => {
            stopSource();
            void context.current?.close();
            context.current = null;
            gain.current = null;
        },
        [stopSource],
    );

    // While it plays, the playhead follows the device's clock, a frame at a time.
    useEffect(() => {
        if (!state.playing) {
            setPosition(state.from);
            return;
        }
        let frame = requestAnimationFrame(function follow() {
            setPosition(at());
            frame = requestAnimationFrame(follow);
        });
        return () => cancelAnimationFrame(frame);
    }, [state, at]);

    const play = useCallback(() => {
        const from = current.current.from;
        startFrom(!current.current.loop && from >= duration - 1e-3 ? 0 : from);
    }, [startFrom, duration]);

    const pause = useCallback(() => {
        const stoppedAt = at();
        stopSource();
        commit({ ...current.current, playing: false, from: stoppedAt });
    }, [at, stopSource, commit]);

    const seek = useCallback(
        (seconds: number) => {
            const to = Math.min(duration, Math.max(0, seconds));
            if (current.current.playing) {
                startFrom(to);
            } else {
                commit({ ...current.current, from: to });
            }
        },
        [duration, startFrom, commit],
    );

    /** Changes how it plays from where the playhead stands, picked up at once if it is playing. */
    const change = useCallback(
        (patch: Partial<PlayState>) => {
            const from = at();
            const playing = current.current.playing;
            commit({ ...current.current, ...patch, from });
            if (playing) {
                startFrom(from);
            }
        },
        [at, commit, startFrom],
    );

    /** Sets the volume, heard at once while it plays, without restarting the sound. */
    const setVolume = useCallback((next: number) => {
        const to = Math.min(1, Math.max(0, next));
        volumeNow.current = to;
        setVolumeState(to);
        const device = context.current;
        if (device !== null && gain.current !== null) {
            gain.current.gain.setTargetAtTime(
                volumeGain(to),
                device.currentTime,
                VOLUME_RAMP,
            );
        }
    }, []);

    return {
        playing: state.playing,
        loop: state.loop,
        speed: state.speed,
        volume,
        position,
        duration,
        play,
        pause,
        seek,
        setLoop: (loop) => change({ loop }),
        setSpeed: (speed) => change({ speed }),
        setVolume,
    };
}
