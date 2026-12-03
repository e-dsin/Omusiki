import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Image, Platform, Pressable, SafeAreaView, Text, View, type ImageSourcePropType } from "react-native";
import { StatusBar } from "expo-status-bar";
import { colors, styles } from "./theme";

// Pexels License. Dusk: Abdullahi Santuraki. Continent: Martin Ilunga.
// Écoute: Yan Krukau. Partout: Muhammad-Taha Ibrahim.
const photos = {
  dusk: require("../assets/welcome/dusk.jpg") as ImageSourcePropType,
  continent: require("../assets/welcome/continent.jpg") as ImageSourcePropType,
  listen: require("../assets/welcome/listen.jpg") as ImageSourcePropType,
  anywhere: require("../assets/welcome/anywhere.jpg") as ImageSourcePropType,
};

const slides: { eyebrow: string; title: string; text: string; photo: ImageSourcePropType; dim: number }[] = [
  {
    eyebrow: "Le continent",
    title: "La musique d'ici",
    text: "Makossa, Bikutsi, Afrobeat, Highlife, Rumba et les sons qui voyagent.",
    photo: photos.continent,
    dim: 0.62,
  },
  {
    eyebrow: "Écoute",
    title: "L'extrait, puis le titre",
    text: "Les bandes-annonces sont ouvertes. Le morceau complet suit votre accès : gratuit, abonnement ou achat.",
    photo: photos.listen,
    dim: 0.46,
  },
  {
    eyebrow: "Partout",
    title: "Même hors ligne",
    text: "Enregistrez un titre autorisé et écoutez-le sans réseau jusqu'à la fin de l'accès.",
    photo: photos.anywhere,
    dim: 0.58,
  },
];

function Stage({ photo, dim, children }: { photo: ImageSourcePropType; dim: number; children: ReactNode }) {
  return (
    <View style={welcome.stage}>
      <Image source={photo} resizeMode="cover" style={welcome.photo} />
      <View style={[welcome.veil, { backgroundColor: `rgba(20, 10, 34, ${dim})` }]}>
        <SafeAreaView style={welcome.fill}>{children}</SafeAreaView>
      </View>
      <StatusBar style="light" />
    </View>
  );
}

export function Splash() {
  const opacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: Platform.OS !== "web" }),
        Animated.timing(opacity, { toValue: 0.35, duration: 700, useNativeDriver: Platform.OS !== "web" }),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [opacity]);

  return (
    <Stage photo={photos.dusk} dim={0.42}>
      <View style={welcome.center}>
        <View style={welcome.markLg}>
          <Text style={welcome.markLgText}>Ô</Text>
        </View>
        <Text style={welcome.wordmark}>Ô musiki</Text>
        <Animated.Text style={[styles.eyebrow, { opacity }]}>Chargement</Animated.Text>
      </View>
    </Stage>
  );
}

export const introCount = slides.length;

export function Intro({
  index,
  onBack,
  onNext,
  onDone,
}: {
  index: number;
  onBack: () => void;
  onNext: () => void;
  onDone: () => void;
}) {
  const slide = slides[index] ?? slides[0];
  const last = index >= slides.length - 1;

  return (
    <Stage photo={slide.photo} dim={slide.dim}>
      <View style={welcome.intro}>
        <View style={welcome.introTop}>
          <Text style={styles.eyebrow}>Ô musiki</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Passer" onPress={onDone} hitSlop={8}>
            <Text style={styles.ghostText}>Passer</Text>
          </Pressable>
        </View>
        <View style={welcome.introBody}>
          <Text style={styles.eyebrow}>{slide.eyebrow}</Text>
          <Text style={welcome.introTitle}>{slide.title}</Text>
          <Text style={welcome.introText}>{slide.text}</Text>
        </View>
        <View style={welcome.introFoot}>
          <View style={welcome.dots}>
            {slides.map((item, dot) => (
              <View key={item.title} style={dot === index ? welcome.dotOn : welcome.dot} />
            ))}
          </View>
          <View style={welcome.introActions}>
            {index > 0 && (
              <Pressable accessibilityRole="button" accessibilityLabel="Retour" style={[styles.ghost, welcome.introAction]} onPress={onBack}>
                <Text style={styles.ghostText}>Retour</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" accessibilityLabel={last ? "Commencer" : "Suivant"} style={[styles.primary, welcome.introAction]} onPress={onNext}>
              <Text style={styles.primaryText}>{last ? "Commencer" : "Suivant"}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Stage>
  );
}

export const welcome = {
  stage: {
    flex: 1,
    width: "100%" as const,
    height: "100%" as const,
    backgroundColor: colors.bg,
    position: "relative" as const,
    overflow: "hidden" as const,
  },
  photo: {
    position: "absolute" as const,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: "100%" as const,
    height: "100%" as const,
    objectFit: "cover" as const,
  },
  fill: { flex: 1 },
  veil: { flex: 1 },
  center: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 16,
    padding: 24,
  },
  markLg: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 1,
    borderColor: colors.gold,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: colors.panel,
  },
  markLgText: { color: colors.goldSoft, fontSize: 40 },
  wordmark: { color: colors.goldSoft, fontSize: 36, fontWeight: "700" as const },
  loginScroll: {
    flexGrow: 1,
    justifyContent: "center" as const,
    alignSelf: "center" as const,
    width: "100%" as const,
    maxWidth: 440,
    padding: 24,
    gap: 22,
  },
  brandBlock: { alignItems: "center" as const, gap: 8 },
  card: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  intro: {
    flex: 1,
    width: "100%" as const,
    maxWidth: 560,
    padding: 24,
    justifyContent: "space-between" as const,
  },
  introTop: { flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const },
  introBody: { gap: 12 },
  introTitle: { color: colors.ink, fontSize: 34, fontWeight: "700" as const, lineHeight: 40 },
  introText: { color: colors.muted, fontSize: 17, lineHeight: 26 },
  introFoot: { gap: 18 },
  introActions: { flexDirection: "row" as const, gap: 12 },
  introAction: { flex: 1 },
  dots: { flexDirection: "row" as const, gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "rgba(226, 84, 212, 0.35)" },
  dotOn: { width: 22, height: 8, borderRadius: 4, backgroundColor: colors.gold },
};
