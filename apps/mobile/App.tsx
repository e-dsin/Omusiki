import AsyncStorage from "@react-native-async-storage/async-storage";
import { StatusBar } from "expo-status-bar";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Google from "expo-auth-session/providers/google";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { GoogleAuthProvider, OAuthProvider, onAuthStateChanged, signInWithCredential } from "firebase/auth";
import {
  ActivityIndicator,
  Image,
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  Share,
  Text,
  TextInput,
  View,
} from "react-native";
import { accessLabel, api, explain, money, onSessionReplaced, type Ad, type Concert, type HomeShelves, type Library, type Plan, type Playback, type PlaylistSummary, type Title, type Viewer } from "./src/api";
import { clearDownloads, listDownloads, saveDownload, type SavedDownload } from "./src/downloads";
import { beginSessionClaim, claimSignedInUser, endSessionClaim, firebaseAuth, firebaseReady, sessionClaimInProgress, signInWithEmail, signOutFirebase, signUpWithEmail } from "./firebase";
import { LocalPlayer, Player, muxPlaybackId } from "./src/Player";
import { buyStoreProduct } from "./src/purchases";
import { colors, styles } from "./src/theme";
import { Intro, Splash, introCount, welcome } from "./src/welcome";

WebBrowser.maybeCompleteAuthSession();

const tokenKey = "omusiki_mobile_token";
const introKey = "omusiki_intro_seen";
type Tab = "catalog" | "library" | "plans" | "account";
type NowPlaying = { title: Title; kind: "trailer" | "full"; playback: Playback };
type Frame = { screen?: string; intro?: number; id?: string };

function frame(): Frame {
  if (Platform.OS !== "web" || typeof window === "undefined") return {};
  return (window.history.state ?? {}) as Frame;
}

export function App() {
  const [ready, setReady] = useState(false);
  const [introSeen, setIntroSeen] = useState(true);
  const [introIndex, setIntroIndex] = useState(0);
  const [token, setToken] = useState<string | null>(null);
  const [replaced, setReplaced] = useState("");
  const [tab, setTab] = useState<Tab>("catalog");
  const [openId, setOpenId] = useState<string | null>(null);
  const [now, setNow] = useState<NowPlaying | null>(null);
  const opened = useRef(false);
  const rooted = useRef(false);
  const settlingLogin = useRef(false);
  const place = useRef({ openId: null as string | null, token: null as string | null, introSeen: true, introIndex: 0, ready: false });
  place.current = { openId, token, introSeen, introIndex, ready };

  useEffect(() => {
    const started = Date.now();
    let active = true;

    async function open(session: string | null) {
      if (opened.current || !active) return;
      opened.current = true;
      const seen = await AsyncStorage.getItem(introKey);
      const wait = Math.max(0, 1100 - (Date.now() - started));
      await new Promise((resolve) => setTimeout(resolve, wait));
      if (!active) return;
      if (!firebaseReady) setToken(session);
      setIntroSeen(seen === "1");
      setReady(true);
    }

    if (!firebaseReady) {
      AsyncStorage.getItem(tokenKey).then((value) => open(value));
      return () => {
        active = false;
      };
    }
    const unsubscribe = onAuthStateChanged(firebaseAuth(), (user) => {
      if (sessionClaimInProgress()) return;
      if (!user) {
        if (!active) return;
        setToken(null);
        open(null);
        return;
      }
      void user.getIdToken().then((session) => {
        if (!active) return;
        setToken(session);
        open(session);
      });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!ready || Platform.OS !== "web" || rooted.current) return;
    rooted.current = true;
    const now = place.current;
    const screen = now.token ? "app" : now.introSeen ? "login" : "intro";
    window.history.replaceState({ screen, intro: now.introIndex }, "");
  }, [ready]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    function onPop() {
      if (settlingLogin.current) {
        settlingLogin.current = false;
        window.history.replaceState({ screen: "login" }, "");
        setIntroSeen(true);
        return;
      }
      const state = frame();
      if (state.screen === "title" && state.id) {
        setOpenId(state.id);
        return;
      }
      setOpenId(null);
      if (state.screen === "intro") {
        setIntroIndex(state.intro ?? 0);
        setIntroSeen(false);
        AsyncStorage.removeItem(introKey).catch(() => undefined);
        return;
      }
      if (state.screen === "login") {
        setIntroSeen(true);
        AsyncStorage.setItem(introKey, "1").catch(() => undefined);
      }
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      const now = place.current;
      if (!now.ready) return false;
      if (now.openId) {
        setOpenId(null);
        return true;
      }
      if (!now.token && !now.introSeen && now.introIndex > 0) {
        setIntroIndex(now.introIndex - 1);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, []);

  function openTitle(id: string) {
    if (Platform.OS === "web") window.history.pushState({ screen: "title", id }, "");
    setOpenId(id);
  }

  function closeTitle() {
    if (Platform.OS === "web" && frame().screen === "title") {
      window.history.back();
      return;
    }
    setOpenId(null);
  }

  function selectTab(id: Tab) {
    setTab(id);
    if (place.current.openId) closeTitle();
  }

  function advanceIntro() {
    const now = place.current;
    if (now.introIndex >= introCount - 1) {
      finishIntro();
      return;
    }
    const next = now.introIndex + 1;
    setIntroIndex(next);
    if (Platform.OS === "web") window.history.pushState({ screen: "intro", intro: next }, "");
  }

  function retreatIntro() {
    const now = place.current;
    if (now.introIndex <= 0) return;
    if (Platform.OS === "web" && frame().screen === "intro" && (frame().intro ?? 0) > 0) {
      window.history.back();
      return;
    }
    setIntroIndex(now.introIndex - 1);
  }

  async function finishIntro() {
    await AsyncStorage.setItem(introKey, "1");
    setIntroSeen(true);
    if (Platform.OS !== "web") return;
    const steps = place.current.introIndex;
    if (steps > 0) {
      settlingLogin.current = true;
      window.history.go(-steps);
      return;
    }
    window.history.replaceState({ screen: "login" }, "");
  }

  async function acceptToken(value: string) {
    if (!firebaseReady) await AsyncStorage.setItem(tokenKey, value);
    setToken(value);
  }

  useEffect(() => {
    onSessionReplaced(() => {
      setReplaced("Ce compte est ouvert sur un autre appareil.");
      void signOut();
    });
  }, []);

  async function signOut() {
    if (firebaseReady) await signOutFirebase().catch(() => undefined);
    await AsyncStorage.removeItem(tokenKey);
    setToken(null);
    setOpenId(null);
    setNow(null);
    setTab("catalog");
  }

  if (!ready) return <Splash />;

  if (!token && !introSeen) return <Intro index={introIndex} onBack={retreatIntro} onNext={advanceIntro} onDone={finishIntro} />;

  if (!token) {
    return firebaseReady ? <FirebaseGate notice={replaced} onToken={acceptToken} /> : <DevGate notice={replaced} onToken={acceptToken} />;
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={{ flex: 1, minHeight: 0 }}>
        {openId ? (
          <TitleScreen token={token} id={openId} playing={now} onPlay={setNow} onBack={closeTitle} />
        ) : tab === "catalog" ? (
          <Catalog token={token} onOpen={openTitle} />
        ) : tab === "library" ? (
          <LibraryScreen token={token} onOpen={openTitle} />
        ) : tab === "plans" ? (
          <Plans token={token} />
        ) : (
          <Account token={token} onSignOut={signOut} />
        )}
      </View>
      {now ? <PlaybackDock now={now} expanded={openId === now.title.id && now.playback.audio !== true} onOpen={openTitle} onClose={() => setNow(null)} /> : null}
      <View style={styles.tabs}>
        {(
          [
            ["catalog", "Catalogue"],
            ["library", "Listes"],
            ["plans", "Abonnement"],
            ["account", "Compte"],
          ] as const
        ).map(([id, label]) => (
          <Pressable key={id} accessibilityRole="button" accessibilityLabel={label} style={styles.tab} onPress={() => selectTab(id)}>
            <Text style={!openId && tab === id ? styles.tabOn : styles.tabOff}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <StatusBar style="light" />
    </SafeAreaView>
  );
}

function DevGate({ notice = "", onToken }: { notice?: string; onToken: (token: string) => void }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState(notice);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const session = await api<{ token: string }>("/api/auth/dev-session", null, {
        method: "POST",
        body: JSON.stringify({ email, ...(name.trim() ? { name: name.trim() } : {}), role: "SUBSCRIBER" }),
      });
      onToken(session.token);
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell message={message}>
      <Field label="Nom" value={name} onChangeText={setName} placeholder="Votre nom" editable={!busy} />
      <Field label="Email" value={email} onChangeText={setEmail} placeholder="vous@exemple.com" keyboard="email-address" editable={!busy} />
      <BusyButton label="Entrer" pendingLabel="Connexion…" busy={busy} onPress={submit} />
    </AuthShell>
  );
}

function FirebaseGate({ notice = "", onToken }: { notice?: string; onToken: (token: string) => void }) {
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState(notice);
  const [busy, setBusy] = useState<string | null>(null);
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "000000000000-placeholder.apps.googleusercontent.com";
  const googleConfigured = Boolean(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID);
  const [googleRequest, googleResponse, promptGoogle] = Google.useAuthRequest({
    webClientId,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
  });

  useEffect(() => {
    const idToken =
      googleResponse?.type === "success"
        ? googleResponse.authentication?.idToken || googleResponse.params.id_token
        : undefined;
    if (!idToken) return;
    let active = true;
    setBusy("google");
    beginSessionClaim();
    signInWithCredential(firebaseAuth(), GoogleAuthProvider.credential(idToken))
      .then(async () => {
        const token = await claimSignedInUser();
        if (active) onToken(token);
      })
      .catch((error: Error) => {
        if (active) setMessage(error.message);
      })
      .finally(() => {
        endSessionClaim();
        if (active) setBusy(null);
      });
    return () => {
      active = false;
    };
  }, [googleResponse, onToken]);

  async function submit() {
    if (busy) return;
    setBusy("email");
    setMessage("");
    try {
      onToken(creating ? await signUpWithEmail(email, password, name) : await signInWithEmail(email, password));
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setBusy(null);
    }
  }

  async function apple() {
    if (busy) return;
    setBusy("apple");
    setMessage("");
    try {
      await signInWithApple();
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setBusy(null);
    }
  }

  async function signInWithApple() {
    const result = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });
    if (!result.identityToken) return;
    const provider = new OAuthProvider("apple.com");
    beginSessionClaim();
    try {
      await signInWithCredential(
        firebaseAuth(),
        provider.credential({ idToken: result.identityToken }),
      );
      onToken(await claimSignedInUser());
    } finally {
      endSessionClaim();
    }
  }

  return (
    <AuthShell message={message}>
      {creating && <Field label="Nom" value={name} onChangeText={setName} placeholder="Votre nom" editable={!busy} />}
      <Field label="Email" value={email} onChangeText={setEmail} placeholder="vous@exemple.com" keyboard="email-address" editable={!busy} />
      <Field label="Mot de passe" value={password} onChangeText={setPassword} placeholder="6 caractères minimum" secure editable={!busy} />
      <BusyButton
        label={creating ? "Créer un compte" : "Entrer"}
        pendingLabel={creating ? "Création du compte…" : "Connexion…"}
        busy={busy === "email"}
        disabled={busy !== null}
        onPress={submit}
      />
      <BusyButton
        label={creating ? "J'ai déjà un compte" : "Créer un compte"}
        pendingLabel={creating ? "J'ai déjà un compte" : "Créer un compte"}
        busy={false}
        disabled={busy !== null}
        variant="ghost"
        onPress={() => setCreating((value) => !value)}
      />
      {googleConfigured && (
        <BusyButton
          label="Continuer avec Google"
          pendingLabel="Connexion avec Google…"
          busy={busy === "google"}
          disabled={!googleRequest || busy !== null}
          variant="ghost"
          onPress={() => {
            if (busy || !googleRequest) return;
            setBusy("google");
            setMessage("");
            promptGoogle()
              .then((result) => {
                if (!result || result.type !== "success") setBusy(null);
              })
              .catch((error: Error) => {
                setMessage(explain(error));
                setBusy(null);
              });
          }}
        />
      )}
      {Platform.OS === "ios" && (
        <BusyButton label="Continuer avec Apple" pendingLabel="Connexion avec Apple…" busy={busy === "apple"} disabled={busy !== null} variant="ghost" onPress={apple} />
      )}
    </AuthShell>
  );
}

function AuthShell({ message, children }: { message: string; children: ReactNode }) {
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={welcome.loginScroll} keyboardShouldPersistTaps="handled">
          <View style={welcome.brandBlock}>
            <View style={welcome.markLg}><Text style={welcome.markLgText}>Ô</Text></View>
            <Text style={styles.eyebrow}>Streaming africain</Text>
            <Text style={welcome.wordmark}>Ô musiki</Text>
            <Text style={[styles.lede, { textAlign: "center" }]}>Entrez pour écouter le continent.</Text>
          </View>
          <View style={welcome.card}>
            {message ? <Text style={styles.notice}>{message}</Text> : null}
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <StatusBar style="light" />
    </SafeAreaView>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secure,
  keyboard,
  editable = true,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  secure?: boolean;
  keyboard?: "email-address" | "default";
  editable?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        secureTextEntry={secure}
        autoCapitalize="none"
        keyboardType={keyboard || "default"}
        editable={editable}
      />
    </View>
  );
}

function BusyButton({
  label,
  pendingLabel,
  busy,
  onPress,
  disabled,
  variant = "primary",
}: {
  label: string;
  pendingLabel: string;
  busy: boolean;
  onPress: () => void;
  disabled?: boolean;
  variant?: "primary" | "ghost";
}) {
  const locked = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: locked }}
      style={variant === "primary" ? styles.primary : styles.ghost}
      disabled={locked}
      onPress={onPress}
    >
      <View style={styles.busyRow}>
        {busy ? <ActivityIndicator color={variant === "primary" ? colors.inkOnGold : colors.goldSoft} size="small" /> : null}
        <Text style={variant === "primary" ? styles.primaryText : styles.ghostText}>{busy ? pendingLabel : label}</Text>
      </View>
    </Pressable>
  );
}

function AdSpace({ token }: { token: string }) {
  const [ads, setAds] = useState<Ad[]>([]);

  useEffect(() => {
    api<Ad[]>("/api/ads", token).then(setAds).catch(() => setAds([]));
  }, [token]);

  if (ads.length === 0) return null;
  return (
    <View style={{ gap: 10 }}>
      {ads.map((ad) => (
        <Pressable
          key={ad.id}
          style={styles.ad}
          disabled={!ad.linkUrl}
          accessibilityRole={ad.linkUrl ? "link" : "text"}
          onPress={() => {
            if (ad.linkUrl) Linking.openURL(ad.linkUrl).catch(() => undefined);
          }}
        >
          <Text style={styles.eyebrow}>Publicité</Text>
          {ad.imageUrl ? <Image source={{ uri: ad.imageUrl }} style={styles.adImage} accessibilityIgnoresInvertColors /> : null}
          <Text style={styles.cardTitle}>{ad.name}</Text>
          <Text style={styles.muted}>{ad.message}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Catalog({ token, onOpen }: { token: string; onOpen: (id: string) => void }) {
  const [shelves, setShelves] = useState<HomeShelves | null>(null);
  const [results, setResults] = useState<Title[] | null>(null);
  const [name, setName] = useState("");
  const [concerts, setConcerts] = useState<Concert[]>([]);
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState("Tous");
  const [album, setAlbum] = useState("Tous");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    api<HomeShelves>("/api/home", token).then(setShelves).catch((error) => {
      setMessage(explain(error));
      setShelves({ recent: [], popular: [], interests: [], albums: [] });
    });
    api<Viewer>("/api/me", token).then((me) => setName(me.name)).catch(() => undefined);
    api<Concert[]>("/api/concerts", token).then(setConcerts).catch(() => undefined);
    registerPush(token);
  }, [token]);

  async function search() {
    if (busy) return;
    setBusy("search");
    setMessage("");
    try {
      const term = query.trim();
      setGenre("Tous");
      setAlbum("Tous");
      if (!term) {
        setResults(null);
        return;
      }
      setResults(await api<Title[]>(`/api/search?q=${encodeURIComponent(term)}`, token));
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setBusy(null);
    }
  }

  async function takeTicket(concert: Concert) {
    if (busy) return;
    setBusy(concert.id);
    setMessage("");
    try {
      setMessage(await buyConcert(token, concert));
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setBusy(null);
    }
  }

  const featured = shelves?.popular[0] || shelves?.interests[0] || shelves?.recent[0] || null;
  const searching = results !== null;
  const visibleResults = (results || []).filter((title) => (genre === "Tous" || title.genre === genre) && (album === "Tous" || title.album === album));

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body}>
      <View style={styles.brandRow}>
        <View style={styles.mark}><Text style={styles.markText}>Ô</Text></View>
        <Text style={styles.brand}>Ô musiki</Text>
      </View>
      {!searching && (
        <View style={{ gap: 2 }}>
          <Text style={styles.eyebrow}>{greeting()}</Text>
          <Text style={styles.title}>{name || "Votre écoute"}</Text>
        </View>
      )}
      <AdSpace token={token} />
      {message ? <Text style={styles.notice}>{message}</Text> : null}
      <Field label="Recherche" value={query} onChangeText={setQuery} placeholder="Titre, artiste, genre, album" editable={!busy} />
      <BusyButton label="Rechercher" pendingLabel="Recherche…" busy={busy === "search"} disabled={busy !== null} onPress={search} />
      {searching ? (
        <View style={{ gap: 12 }}>
          <Text style={styles.title}>{`Résultats pour « ${query.trim()} »`}</Text>
          <FilterChips label="Genres" options={["Tous", ...new Set(results.map((title) => title.genre).filter(Boolean))]} value={genre} onChange={setGenre} />
          <FilterChips label="Albums" options={["Tous", ...new Set(results.map((title) => title.album).filter((item): item is string => Boolean(item)))]} value={album} onChange={setAlbum} />
          {visibleResults.length === 0 && <Text style={styles.muted}>{results.length === 0 ? "Aucun titre pour cette recherche." : "Aucun titre pour ce filtre."}</Text>}
          {visibleResults.map((title) => <TitleCard key={title.id} title={title} onOpen={onOpen} />)}
        </View>
      ) : shelves === null ? (
        <ActivityIndicator color={colors.goldSoft} />
      ) : !featured ? (
        <Text style={styles.muted}>Aucun titre dans le catalogue.</Text>
      ) : (
        <View style={{ gap: 22 }}>
          <Pressable style={[styles.card, styles.hero]} onPress={() => onOpen(featured.id)}>
            <Cover title={featured} />
            <Text style={styles.eyebrow}>À écouter</Text>
            <Text style={styles.title}>{featured.name}</Text>
            <ArtistRow url={featured.artistAvatarUrl}>{`${featured.artistName} · ${featured.genre}`}</ArtistRow>
          </Pressable>
          <TitleShelf
            title="Écoutés récemment"
            lede="Les titres que vous avez lancés."
            titles={shelves.recent}
            empty="Lancez un titre, il reviendra ici."
            onOpen={onOpen}
          />
          <TitleShelf
            title="Les plus écoutés"
            lede="Ce que le catalogue joue le plus."
            titles={shelves.popular}
            empty="Les écoutes du catalogue apparaîtront ici."
            onOpen={onOpen}
          />
          <TitleShelf
            title="Intérêts possibles"
            lede={shelves.recent.length ? "Proche des genres et des artistes que vous écoutez." : "Une sélection à découvrir dans le catalogue."}
            titles={shelves.interests}
            empty="Le catalogue n'a pas encore d'autre piste à proposer."
            onOpen={onOpen}
          />
          <View style={{ gap: 14 }}>
            <Text style={styles.cardTitle}>Albums</Text>
            <Text style={styles.muted}>Les titres d'un même album, réunis.</Text>
            {shelves.albums.length === 0 ? <Text style={styles.muted}>Aucun album dans le catalogue.</Text> : shelves.albums.map((group) => (
              <TitleShelf
                key={`${group.artistName}-${group.name}`}
                title={group.name}
                lede={group.artistName}
                titles={group.titles}
                empty=""
                onOpen={onOpen}
              />
            ))}
          </View>
        </View>
      )}
      <View style={{ gap: 12, marginTop: 8 }}>
        <Text style={styles.eyebrow}>Concerts</Text>
        {concerts.length === 0 && <Text style={styles.muted}>Aucun concert annoncé.</Text>}
        {concerts.map((concert) => (
          <Pressable key={concert.id} style={styles.card} disabled={busy !== null} onPress={() => takeTicket(concert)}>
            <Text style={styles.cardTitle}>{concert.name}</Text>
            <ArtistRow url={concert.artistAvatarUrl}>{`${concert.artistName} · ${new Date(concert.startsAt).toLocaleString("fr-FR")}`}</ArtistRow>
            <View style={styles.busyRow}>
              {busy === concert.id ? <ActivityIndicator color={colors.goldSoft} size="small" /> : null}
              <Text style={styles.ghostText}>
                {busy === concert.id ? (concert.streamUrl ? "Ouverture…" : "Billet…") : concert.streamUrl ? "Rejoindre" : `Billet · ${money(concert.ticketPriceCents, concert.currency)}`}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

function FilterChips({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (value: string) => void }) {
  if (options.length < 2) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.eyebrow}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {options.map((item) => {
          const on = item === value;
          return (
            <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.chip, on ? styles.chipOn : null]} onPress={() => onChange(item)}>
              <Text style={on ? styles.chipTextOn : styles.chipText}>{item}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function TitleShelf({
  title,
  lede,
  titles,
  empty,
  onOpen,
}: {
  title: string;
  lede: string;
  titles: Title[];
  empty: string;
  onOpen: (id: string) => void;
}) {
  return (
    <View style={styles.shelf}>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.muted}>{lede}</Text>
      {titles.length === 0 ? <Text style={styles.muted}>{empty}</Text> : (
        <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
          {titles.map((item) => <TitleCard key={item.id} title={item} onOpen={onOpen} compact />)}
        </ScrollView>
      )}
    </View>
  );
}

function TitleCard({ title, onOpen, compact }: { title: Title; onOpen: (id: string) => void; compact?: boolean }) {
  const plays = title.stats?.plays;
  return (
    <Pressable style={[styles.card, compact ? styles.shelfCard : null]} onPress={() => onOpen(title.id)}>
      <Cover title={title} />
      <View style={styles.pill}><Text style={styles.pillText}>{accessLabel(title.access)}</Text></View>
      <Text style={styles.cardTitle}>{title.name}</Text>
      <ArtistRow url={title.artistAvatarUrl}>
        {`${title.artistName} · ${[title.genre, title.album, title.country].filter(Boolean).join(" · ")}${plays ? ` · ${plays} lecture${plays > 1 ? "s" : ""}` : ""}`}
      </ArtistRow>
    </Pressable>
  );
}

function ArtistRow({ url, children }: { url?: string | null; children: string }) {
  return (
    <View style={styles.artistRow}>
      {url ? (
        <Image source={{ uri: url }} style={styles.artistFace} accessibilityIgnoresInvertColors />
      ) : (
        <View style={styles.artistFaceFallback}><Text style={styles.artistFaceText}>Ô</Text></View>
      )}
      <Text style={[styles.muted, { flex: 1 }]}>{children}</Text>
    </View>
  );
}

function Cover({ title }: { title: Title }) {
  if (title.coverUrl) {
    return <Image source={{ uri: title.coverUrl }} style={styles.cover} accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={styles.coverFallback}>
      <View style={styles.mark}><Text style={styles.markText}>Ô</Text></View>
    </View>
  );
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Bonjour";
  if (hour < 18) return "Bon après-midi";
  return "Bonsoir";
}

function PlaybackDock({
  now,
  expanded,
  onOpen,
  onClose,
}: {
  now: NowPlaying;
  expanded: boolean;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const streamId = muxPlaybackId(now.playback);
  const audio = now.playback.audio === true;
  return (
    <View style={expanded ? styles.dockHere : styles.dockAway}>
      {audio && now.title.coverUrl ? <Image source={{ uri: now.title.coverUrl }} style={styles.playerCompact} accessibilityIgnoresInvertColors /> : null}
      <Player
        key={`${now.title.id}:${now.kind}`}
        playbackId={streamId ?? ""}
        playbackToken={now.playback.token}
        hlsUrl={now.playback.hlsUrl}
        title={now.title.name}
        compact={!expanded}
      />
      {expanded ? null : (
        <Pressable accessibilityRole="button" accessibilityLabel={now.title.name} style={{ flex: 1 }} onPress={() => onOpen(now.title.id)}>
          <Text style={styles.cardTitle} numberOfLines={1}>{now.title.name}</Text>
          <Text style={styles.muted} numberOfLines={1}>{now.title.artistName}</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel="Fermer le lecteur" onPress={onClose} hitSlop={8}>
        <Text style={styles.ghostText}>Fermer</Text>
      </Pressable>
    </View>
  );
}

function LibraryScreen({ token, onOpen }: { token: string; onOpen: (id: string) => void }) {
  const [library, setLibrary] = useState<Library | null>(null);
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [listId, setListId] = useState<string | null>(null);
  const [listName, setListName] = useState("");
  const [items, setItems] = useState<Title[] | null>(null);

  async function load() {
    setLibrary(await api<Library>("/api/library", token));
  }

  useEffect(() => {
    load().catch((error) => setMessage(explain(error)));
  }, [token]);

  async function create() {
    const next = name.trim();
    if (!next || busy) return;
    setBusy(true);
    setMessage("");
    try {
      await api("/api/playlists", token, { method: "POST", body: JSON.stringify({ name: next }) });
      setName("");
      await load();
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setBusy(false);
    }
  }

  async function openList(id: string, label: string) {
    setListId(id);
    setListName(label);
    setItems(null);
    setMessage("");
    try {
      const playlist = await api<{ name: string; titles: Title[] }>(`/api/playlists/${id}`, token);
      setListName(playlist.name);
      setItems(playlist.titles);
    } catch (error) {
      setMessage(explain(error));
    }
  }

  async function removeItem(titleId: string) {
    if (!listId) return;
    try {
      await api(`/api/playlists/${listId}/items/${titleId}`, token, { method: "DELETE" });
      setItems((current) => (current || []).filter((item) => item.id !== titleId));
      await load();
    } catch (error) {
      setMessage(explain(error));
    }
  }

  async function unfavorite(titleId: string) {
    try {
      await api(`/api/favorites/${titleId}`, token, { method: "DELETE" });
      await load();
    } catch (error) {
      setMessage(explain(error));
    }
  }

  async function destroy() {
    if (!listId || busy) return;
    setBusy(true);
    setMessage("");
    try {
      await api(`/api/playlists/${listId}`, token, { method: "DELETE" });
      setListId(null);
      setItems(null);
      await load();
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setBusy(false);
    }
  }

  if (listId) {
    return (
      <View style={{ flex: 1 }}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" onPress={() => setListId(null)} hitSlop={8}>
            <Text style={styles.ghostText}>Listes</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.title}>{listName}</Text>
          {message ? <Text style={styles.notice}>{message}</Text> : null}
          {items && items.length === 0 ? <Text style={styles.muted}>Cette liste est vide.</Text> : null}
          {items?.map((item) => (
            <View key={item.id} style={{ gap: 6 }}>
              <Pressable accessibilityRole="button" onPress={() => onOpen(item.id)}>
                <Text style={styles.cardTitle}>{item.name}</Text>
                <Text style={styles.muted}>{item.artistName}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => removeItem(item.id)}>
                <Text style={styles.ghostText}>Retirer</Text>
              </Pressable>
            </View>
          ))}
          <BusyButton label="Supprimer la liste" pendingLabel="Suppression…" busy={busy} disabled={busy} variant="ghost" onPress={destroy} />
        </ScrollView>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.body}>
      <Text style={styles.eyebrow}>Bibliothèque</Text>
      <Text style={styles.title}>Listes</Text>
      <Text style={styles.lede}>Vos favoris et les listes que vous composez.</Text>
      {message ? <Text style={styles.notice}>{message}</Text> : null}
      <TextInput value={name} onChangeText={setName} placeholder="Nouvelle liste" placeholderTextColor={colors.muted} style={styles.input} maxLength={60} />
      <BusyButton label="Créer" pendingLabel="Création…" busy={busy} disabled={busy || !name.trim()} onPress={create} />
      <Text style={styles.cardTitle}>Vos listes</Text>
      {library && library.playlists.length === 0 ? <Text style={styles.muted}>Aucune liste pour le moment.</Text> : null}
      {library?.playlists.map((playlist) => (
        <Pressable key={playlist.id} accessibilityRole="button" onPress={() => openList(playlist.id, playlist.name)}>
          <Text style={styles.cardTitle}>{playlist.name}</Text>
          <Text style={styles.muted}>{`${playlist.count} titre${playlist.count > 1 ? "s" : ""}`}</Text>
        </Pressable>
      ))}
      <Text style={styles.cardTitle}>Favoris</Text>
      {library && library.favorites.length === 0 ? <Text style={styles.muted}>Aucun favori pour le moment. Une étoile sur un titre l'ajoute ici.</Text> : null}
      {library?.favorites.map((item) => (
        <View key={item.id} style={{ gap: 6 }}>
          <Pressable accessibilityRole="button" onPress={() => onOpen(item.id)}>
            <Text style={styles.cardTitle}>{item.name}</Text>
            <Text style={styles.muted}>{item.artistName}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => unfavorite(item.id)}>
            <Text style={styles.ghostText}>Retirer</Text>
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}

function TitleScreen({
  token,
  id,
  playing,
  onPlay,
  onBack,
}: {
  token: string;
  id: string;
  playing: NowPlaying | null;
  onPlay: (session: NowPlaying) => void;
  onBack: () => void;
}) {
  const [title, setTitle] = useState<Title | null>(null);
  const [favorite, setFavorite] = useState(false);
  const [listsOpen, setListsOpen] = useState(false);
  const [lists, setLists] = useState<PlaylistSummary[] | null>(null);
  const [listName, setListName] = useState("");
  const [subscribed, setSubscribed] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    api<Title>(`/api/titles/${id}`, token).then((next) => {
      setTitle(next);
      setFavorite(Boolean(next.favorite));
    }).catch((error) => setMessage(explain(error)));
    api<Viewer>("/api/me", token).then((me) => setSubscribed(Boolean(me.subscription))).catch(() => setSubscribed(false));
  }, [id, token]);

  async function play(kind: "trailer" | "full") {
    if (busy) return;
    setBusy(kind);
    setMessage("");
    try {
      const next = await api<Playback>(`/api/titles/${id}/playback?kind=${kind}`, token);
      if (!next.hlsUrl) {
        setMessage(kind === "trailer" ? "Bande-annonce pas encore disponible." : "Le fichier n'est pas encore disponible.");
        return;
      }
      const current = title || await api<Title>(`/api/titles/${id}`, token);
      setTitle(current);
      onPlay({ title: current, kind, playback: next });
      if (kind === "full") {
        api(`/api/titles/${id}/plays`, token, { method: "POST", body: JSON.stringify({ secondsHeard: 0 }) }).catch(() => undefined);
      }
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setBusy(null);
    }
  }

  async function toggleFavorite() {
    if (!title || busy) return;
    setBusy("favorite");
    setMessage("");
    try {
      if (favorite) {
        await api(`/api/favorites/${id}`, token, { method: "DELETE" });
        setFavorite(false);
      } else {
        await api(`/api/favorites/${id}`, token, { method: "POST", body: "{}" });
        setFavorite(true);
      }
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setBusy(null);
    }
  }

  async function openLists() {
    setListsOpen((open) => !open);
    if (lists) return;
    try {
      const library = await api<Library>("/api/library", token);
      setLists(library.playlists);
    } catch (error) {
      setMessage(explain(error));
    }
  }

  async function addTo(list: PlaylistSummary) {
    if (!title || busy) return;
    setBusy("list");
    setMessage("");
    try {
      await api(`/api/playlists/${list.id}/items`, token, { method: "POST", body: JSON.stringify({ titleId: title.id }) });
      setMessage(`Ajouté à « ${list.name} ».`);
      setListsOpen(false);
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setBusy(null);
    }
  }

  async function createList() {
    const next = listName.trim();
    if (!title || !next || busy) return;
    setBusy("list");
    setMessage("");
    try {
      const created = await api<PlaylistSummary>("/api/playlists", token, { method: "POST", body: JSON.stringify({ name: next }) });
      await api(`/api/playlists/${created.id}/items`, token, { method: "POST", body: JSON.stringify({ titleId: title.id }) });
      setListName("");
      setLists((current) => [{ ...created, count: 1 }, ...(current || [])]);
      setMessage(`Ajouté à « ${created.name} ».`);
      setListsOpen(false);
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setBusy(null);
    }
  }

  async function buy() {
    if (!title || busy) return;
    setBusy("buy");
    const sku = Platform.OS === "ios"
      ? title.price?.appleProductId || "fr.omusiki.title.standard"
      : title.price?.googleProductId || "title_standard";
    try {
      const transactionId = await buyStoreProduct(sku);
      const path = Platform.OS === "ios" ? "/api/billing/apple" : "/api/billing/google";
      await api(path, token, {
        method: "POST",
        body: JSON.stringify({ productId: sku, transactionId, purchaseToken: transactionId }),
      });
      setMessage("Accès enregistré.");
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setBusy(null);
    }
  }

  async function download() {
    if (!title || busy) return;
    setBusy("download");
    try {
      const grant = await api<{ url: string; expiresAt: string | null }>(`/api/titles/${id}/download`, token);
      await saveDownload(grant.url, title, grant.expiresAt);
      setMessage("Titre enregistré sur l'appareil jusqu'à l'expiration de l'accès.");
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Retour" onPress={onBack} hitSlop={8}>
          <Text style={styles.ghostText}>Retour</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
      {message ? <Text style={styles.notice}>{message}</Text> : null}
      {title && (
        <View style={{ gap: 12 }}>
          <View style={styles.pill}><Text style={styles.pillText}>{accessLabel(title.access)}</Text></View>
          <Text style={styles.title}>{title.name}</Text>
          <ArtistRow url={title.artistAvatarUrl}>{`${title.artistName} · ${[title.genre, title.album, title.country].filter(Boolean).join(" · ")}`}</ArtistRow>
          {title.description ? <Text style={styles.muted}>{title.description}</Text> : null}
          {playing?.title.id === id && playing.playback.audio !== true ? null : <Cover title={title} />}
          {playing?.title.id === id ? <Text style={styles.muted}>{playing.playback.audio ? "Lecture audio en cours." : "Lecture en cours, en bas de l'écran."}</Text> : null}
          <AdSpace token={token} />
          <BusyButton label="Bande-annonce" pendingLabel="Bande-annonce…" busy={busy === "trailer"} disabled={busy !== null} variant="ghost" onPress={() => play("trailer")} />
          <BusyButton label="Écouter" pendingLabel="Lecture…" busy={busy === "full"} disabled={busy !== null} onPress={() => play("full")} />
          <BusyButton label={favorite ? "★ Favori" : "☆ Favori"} pendingLabel="Favori…" busy={busy === "favorite"} disabled={busy !== null} variant="ghost" onPress={toggleFavorite} />
          <BusyButton label="Ajouter à une liste" pendingLabel="Liste…" busy={false} disabled={busy !== null} variant="ghost" onPress={openLists} />
          {listsOpen && (
            <View style={{ gap: 8 }}>
              <TextInput value={listName} onChangeText={setListName} placeholder="Nouvelle liste" placeholderTextColor={colors.muted} style={styles.input} maxLength={60} />
              <BusyButton label="Créer et ajouter" pendingLabel="Ajout…" busy={busy === "list"} disabled={busy !== null || !listName.trim()} onPress={createList} />
              {lists && lists.length === 0 ? <Text style={styles.muted}>Aucune liste pour le moment.</Text> : null}
              {lists?.map((list) => (
                <BusyButton key={list.id} label={list.name} pendingLabel={list.name} busy={false} disabled={busy !== null} variant="ghost" onPress={() => addTo(list)} />
              ))}
            </View>
          )}
          <BusyButton label="Partager" pendingLabel="Partage…" busy={false} disabled={busy !== null} variant="ghost" onPress={() => shareTitle(title)} />
          {title.access === "PURCHASE" && (
            <BusyButton
              label={`Acheter${title.price ? ` · ${money(title.price.amountCents, title.price.currency)}` : ""}`}
              pendingLabel="Achat…"
              busy={busy === "buy"}
              disabled={busy !== null}
              variant="ghost"
              onPress={buy}
            />
          )}
          {Platform.OS !== "web" && subscribed && (
            <BusyButton label="Télécharger hors ligne" pendingLabel="Téléchargement…" busy={busy === "download"} disabled={busy !== null} variant="ghost" onPress={download} />
          )}
        </View>
      )}
      </ScrollView>
    </View>
  );
}

async function buyConcert(token: string, concert: Concert) {
  if (concert.streamUrl) {
    await Linking.openURL(concert.streamUrl);
    return "Le concert est ouvert.";
  }
  const session = await api<{ url: string | null; message?: string }>("/api/checkout/stripe", token, {
    method: "POST",
    body: JSON.stringify({ concertId: concert.id }),
  });
  if (session.url) {
    await Linking.openURL(session.url);
    return "Paiement du billet ouvert.";
  }
  return session.message || "Billet enregistré.";
}

async function shareTitle(title: Title) {
  const url = Platform.OS === "web" ? `${window.location.origin}/?titre=${title.id}` : `https://omusiki.fr/?titre=${title.id}`;
  await Share.share({ message: `${title.name} — ${title.artistName} sur Ô musiki\n${url}` });
}

function Plans({ token }: { token: string }) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    api<Plan[]>("/api/plans", token).then(setPlans).catch((error) => setMessage(explain(error)));
  }, [token]);

  async function subscribe(plan: Plan) {
    if (busyId) return;
    setBusyId(plan.id);
    setMessage("");
    const sku = Platform.OS === "ios" ? plan.appleProductId : plan.googleProductId;
    try {
      const transactionId = await buyStoreProduct(sku, "subscription");
      const path = Platform.OS === "ios" ? "/api/billing/apple" : "/api/billing/google";
      await api(path, token, {
        method: "POST",
        body: JSON.stringify({ productId: sku, transactionId, purchaseToken: transactionId }),
      });
      setMessage(plan.interval === "year" ? "Abonnement annuel enregistré." : "Abonnement mensuel enregistré.");
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.body}>
      <Text style={styles.eyebrow}>Abonnement</Text>
      <Text style={styles.title}>Écouter sans limite</Text>
      <Text style={styles.lede}>Sans abonnement, seuls les titres gratuits sont ouverts. Le mois ou l'année ouvre le catalogue.</Text>
      {message ? <Text style={styles.notice}>{message}</Text> : null}
      {plans.length === 0 && <Text style={styles.muted}>Aucun forfait publié.</Text>}
      {plans.map((plan) => (
        <Pressable key={plan.id} style={styles.card} disabled={busyId !== null} onPress={() => subscribe(plan)}>
          <Text style={styles.cardTitle}>{plan.name}</Text>
          <Text style={styles.lede}>{money(plan.amountCents, plan.currency)} / {plan.interval === "year" ? "an" : "mois"}</Text>
          <View style={styles.busyRow}>
            {busyId === plan.id ? <ActivityIndicator color={colors.goldSoft} size="small" /> : null}
            <Text style={styles.ghostText}>{busyId === plan.id ? "Abonnement…" : "S'abonner"}</Text>
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function Account({ token, onSignOut }: { token: string; onSignOut: () => void }) {
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [name, setName] = useState("");
  const [downloads, setDownloads] = useState<SavedDownload[]>([]);
  const [offlineLibrary, setOfflineLibrary] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancel = false;
    api<Viewer>("/api/me", token).then(async (me) => {
      if (cancel) return;
      setViewer(me);
      setName(me.name);
      if (!me.subscription || Platform.OS === "web") {
        setOfflineLibrary(false);
        await clearDownloads();
        setDownloads([]);
        setPlaying(null);
        return;
      }
      setOfflineLibrary(false);
      setDownloads(await listDownloads());
    }).catch(async () => {
      if (cancel || Platform.OS === "web") return;
      setOfflineLibrary(true);
      setDownloads(await listDownloads());
    });
    return () => {
      cancel = true;
    };
  }, [token]);

  async function save() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const updated = await api<Viewer>("/api/me", token, { method: "PATCH", body: JSON.stringify({ name }) });
      setViewer(updated);
      setMessage("Compte mis à jour.");
    } catch (error) {
      setMessage(explain(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.eyebrow}>Compte</Text>
        <Text style={styles.title}>{viewer?.name || "Profil"}</Text>
        <Text style={styles.muted}>{viewer?.email}</Text>
        {message ? <Text style={styles.notice}>{message}</Text> : null}
        <Field label="Nom" value={name} onChangeText={setName} editable={!busy} />
        <BusyButton label="Enregistrer" pendingLabel="Enregistrement…" busy={busy} onPress={save} />
        {Platform.OS !== "web" && (viewer?.subscription || offlineLibrary) && (
          <>
            <Text style={styles.cardTitle}>Hors ligne</Text>
            {downloads.length === 0 && <Text style={styles.muted}>Aucun titre enregistré sur cet appareil.</Text>}
            {downloads.map((item) => (
              <Pressable
                key={item.titleId}
                style={styles.card}
                onPress={() => {
                  if (item.expiresAt && Date.parse(item.expiresAt) <= Date.now()) return;
                  setPlaying(item.uri);
                }}
              >
                <Text style={styles.cardTitle}>{item.name}</Text>
                <Text style={styles.muted}>
                  {item.expiresAt ? `Disponible jusqu'au ${new Date(item.expiresAt).toLocaleString("fr-FR")}` : "Disponible avec l'abonnement en cours"}
                </Text>
              </Pressable>
            ))}
            {playing ? <LocalPlayer uri={playing} /> : null}
          </>
        )}
        <Pressable style={styles.ghost} onPress={onSignOut}>
          <Text style={styles.ghostText}>Sortir</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

async function registerPush(token: string) {
  if (Platform.OS === "web") return;
  try {
    const Notifications = await import("expo-notifications");
    const permission = await Notifications.requestPermissionsAsync();
    if (permission.status !== "granted") return;
    const push = await Notifications.getExpoPushTokenAsync();
    await api("/api/me/device-token", token, {
      method: "POST",
      body: JSON.stringify({ token: push.data, platform: Platform.OS }),
    });
  } catch {
    return;
  }
}
