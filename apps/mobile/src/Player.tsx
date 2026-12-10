import { useCallback, useEffect, useState } from "react";
import { MuxVideoView, useMuxVideoPlayer } from "@mux/mux-react-native-player";
import { useVideoPlayer, VideoView } from "expo-video";
import { styles } from "./theme";

export function muxPlaybackId(playback: { playbackId?: string | null; hlsUrl?: string | null }) {
  const explicit = playback.playbackId?.trim();
  if (explicit && !explicit.startsWith("http")) return explicit;
  const fromUrl = playback.hlsUrl?.match(/stream\.mux\.com\/([^./?]+)/);
  return fromUrl?.[1] ?? null;
}

export function Player({
  playbackId,
  playbackToken,
  title,
}: {
  playbackId: string;
  playbackToken?: string | null;
  title?: string;
}) {
  const [token, setToken] = useState<string | undefined>(undefined);
  const [ready, setReady] = useState(!playbackToken);
  useEffect(() => {
    if (!playbackToken) {
      setToken(undefined);
      setReady(true);
      return;
    }
    let cancel = false;
    setReady(false);
    fetch(`https://stream.mux.com/${playbackId}.m3u8`)
      .then((response) => {
        if (cancel) return;
        setToken(response.ok ? undefined : playbackToken);
        setReady(true);
      })
      .catch(() => {
        if (cancel) return;
        setToken(playbackToken);
        setReady(true);
      });
    return () => {
      cancel = true;
    };
  }, [playbackId, playbackToken]);
  if (!ready) return null;
  return <MuxPlayback playbackId={playbackId} playbackToken={token} title={title} />;
}

function MuxPlayback({
  playbackId,
  playbackToken,
  title,
}: {
  playbackId: string;
  playbackToken?: string;
  title?: string;
}) {
  const start = useCallback((instance: { play: () => Promise<void> }) => {
    instance.play().catch(() => undefined);
  }, []);
  const player = useMuxVideoPlayer(
    {
      playbackId,
      playbackToken,
      metadata: {
        playerName: "Ô musiki",
        videoTitle: title,
        videoId: playbackId,
      },
    },
    start,
  );
  return <MuxVideoView player={player} controls="native" contentFit="contain" style={styles.player} />;
}

export function LocalPlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.play();
  });
  return <VideoView player={player} style={styles.player} nativeControls contentFit="contain" />;
}
