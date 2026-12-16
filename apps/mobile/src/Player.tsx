import { useCallback, useEffect, useState } from "react";
import { requireOptionalNativeModule } from "expo-modules-core";
import { useVideoPlayer, VideoView } from "expo-video";
import { styles } from "./theme";

const muxPlayerAvailable = requireOptionalNativeModule("MuxReactNativePlayer") != null;
const mux: typeof import("@mux/mux-react-native-player") | null = muxPlayerAvailable
  ? require("@mux/mux-react-native-player")
  : null;

export function muxPlaybackId(playback: { playbackId?: string | null; hlsUrl?: string | null }) {
  const explicit = playback.playbackId?.trim();
  if (explicit && !explicit.startsWith("http")) return explicit;
  const fromUrl = playback.hlsUrl?.match(/stream\.mux\.com\/([^./?]+)/);
  return fromUrl?.[1] ?? null;
}

export function Player({
  playbackId,
  playbackToken,
  hlsUrl,
  title,
  compact = false,
}: {
  playbackId: string;
  playbackToken?: string | null;
  hlsUrl?: string | null;
  title?: string;
  compact?: boolean;
}) {
  if (mux && playbackId) {
    return <MuxPlayer playbackId={playbackId} playbackToken={playbackToken} title={title} compact={compact} />;
  }
  const uri = streamUri(hlsUrl, playbackId, playbackToken);
  if (!uri) return null;
  return <LocalPlayer uri={uri} compact={compact} />;
}

function streamUri(hlsUrl: string | null | undefined, playbackId: string, token?: string | null) {
  const base = hlsUrl || (playbackId ? `https://stream.mux.com/${playbackId}.m3u8` : "");
  if (!base) return "";
  if (!token) return base;
  return `${base}${base.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}`;
}

function MuxPlayer({
  playbackId,
  playbackToken,
  title,
  compact,
}: {
  playbackId: string;
  playbackToken?: string | null;
  title?: string;
  compact: boolean;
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
  return <MuxPlayback playbackId={playbackId} playbackToken={token} title={title} compact={compact} />;
}

function MuxPlayback({
  playbackId,
  playbackToken,
  title,
  compact,
}: {
  playbackId: string;
  playbackToken?: string;
  title?: string;
  compact: boolean;
}) {
  const start = useCallback((instance: { play: () => Promise<void> }) => {
    instance.play().catch(() => undefined);
  }, []);
  const player = mux!.useMuxVideoPlayer(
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
  const View = mux!.MuxVideoView;
  return <View player={player} controls="native" contentFit="contain" style={compact ? styles.playerCompact : styles.player} />;
}

export function LocalPlayer({ uri, compact = false }: { uri: string; compact?: boolean }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.play();
  });
  return <VideoView player={player} style={compact ? styles.playerCompact : styles.player} nativeControls contentFit="contain" />;
}
