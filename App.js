import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View
} from "react-native";
import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import { StatusBar } from "expo-status-bar";
import {
  ClipboardPaste,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Link,
  Play,
  ShieldCheck,
  Trash2
} from "lucide-react-native";

const RESOLVER_URL = process.env.EXPO_PUBLIC_RESOLVER_URL;
const DIRECT_MEDIA_PATTERN = /^https?:\/\/.+\.(mp4|mov|jpg|jpeg|png|webp)(\?.*)?$/i;
const INSTAGRAM_PATTERN = /^https?:\/\/(www\.)?instagram\.com\/(p|reel|tv)\/[^/?#]+/i;

function extensionFor(item) {
  if (item.filename && item.filename.includes(".")) {
    return item.filename.split(".").pop();
  }

  const match = item.url.match(/\.(mp4|mov|jpg|jpeg|png|webp)(\?|$)/i);
  if (match) return match[1].toLowerCase();

  return item.type === "video" ? "mp4" : "jpg";
}

function filenameFor(item, index) {
  const safeName = item.filename?.replace(/[^a-z0-9._-]/gi, "_");
  if (safeName) return safeName;

  return `instagram-media-${Date.now()}-${index + 1}.${extensionFor(item)}`;
}

function normalizeResolverResponse(data, originalUrl) {
  if (!data || !Array.isArray(data.media)) {
    throw new Error("Resolver returned an invalid response.");
  }

  return {
    sourceUrl: data.sourceUrl || originalUrl,
    ownerUsername: data.ownerUsername || "",
    caption: data.caption || "",
    media: data.media.map((item, index) => ({
      id: `${item.url}-${index}`,
      type: item.type === "video" ? "video" : "image",
      url: item.url,
      filename: filenameFor(item, index),
      thumbnailUrl: item.thumbnailUrl || (item.type === "video" ? "" : item.url),
      saved: false
    }))
  };
}

async function resolveMedia(inputUrl, consent) {
  const url = inputUrl.trim();

  if (!url) {
    throw new Error("Paste an Instagram post, reel, or direct media URL.");
  }

  if (DIRECT_MEDIA_PATTERN.test(url)) {
    const isVideo = /\.(mp4|mov)(\?|$)/i.test(url);
    return normalizeResolverResponse(
      {
        sourceUrl: url,
        media: [
          {
            url,
            type: isVideo ? "video" : "image"
          }
        ]
      },
      url
    );
  }

  if (!INSTAGRAM_PATTERN.test(url)) {
    throw new Error("Use an Instagram post/reel URL or a direct media URL.");
  }

  if (!consent) {
    throw new Error("Confirm that you own this media or have permission to save it.");
  }

  if (!RESOLVER_URL) {
    throw new Error("Set EXPO_PUBLIC_RESOLVER_URL to your authorized resolver backend.");
  }

  const response = await fetch(RESOLVER_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ url, consent })
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Resolver failed with HTTP ${response.status}.`);
  }

  return normalizeResolverResponse(await response.json(), url);
}

async function saveMediaItem(item, index) {
  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (!permission.granted) {
    throw new Error("Photo library permission is required to save media.");
  }

  const target = `${FileSystem.cacheDirectory}${filenameFor(item, index)}`;
  const download = await FileSystem.downloadAsync(item.url, target);
  const asset = await MediaLibrary.createAssetAsync(download.uri);
  const album = await MediaLibrary.getAlbumAsync("Insta Media Saver");

  if (album) {
    await MediaLibrary.addAssetsToAlbumAsync([asset], album, false);
  } else {
    await MediaLibrary.createAlbumAsync("Insta Media Saver", asset, false);
  }

  return asset;
}

function PrimaryButton({ disabled, icon: Icon, label, loading, onPress }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryButton,
        (disabled || loading) && styles.disabledButton,
        pressed && styles.pressed
      ]}
    >
      {loading ? <ActivityIndicator color="#ffffff" /> : <Icon color="#ffffff" size={19} />}
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

function IconButton({ accessibilityLabel, children, onPress }) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

function MediaCard({ index, item, onSaved }) {
  const [saving, setSaving] = useState(false);
  const icon = item.type === "video" ? <Play color="#25312C" size={18} /> : <ImageIcon color="#25312C" size={18} />;

  async function handleSave() {
    try {
      setSaving(true);
      await saveMediaItem(item, index);
      onSaved(item.id);
    } catch (error) {
      Alert.alert("Save failed", error.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleShare() {
    if (!(await Sharing.isAvailableAsync())) {
      Alert.alert("Sharing is unavailable on this device.");
      return;
    }

    try {
      setSaving(true);
      const target = `${FileSystem.cacheDirectory}${filenameFor(item, index)}`;
      const download = await FileSystem.downloadAsync(item.url, target);
      await Sharing.shareAsync(download.uri);
    } catch (error) {
      Alert.alert("Share failed", error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.mediaCard}>
      {item.thumbnailUrl ? (
        <Image source={{ uri: item.thumbnailUrl }} style={styles.thumbnail} />
      ) : (
        <View style={styles.thumbnailPlaceholder}>
          <Play color="#386C5F" size={28} />
        </View>
      )}
      <View style={styles.mediaBody}>
        <View style={styles.mediaTitleRow}>
          {icon}
          <Text numberOfLines={1} style={styles.mediaTitle}>
            {item.filename}
          </Text>
        </View>
        <Text style={styles.mediaMeta}>{item.type}</Text>
        <View style={styles.cardActions}>
          <PrimaryButton disabled={item.saved} icon={Download} label={item.saved ? "Saved" : "Save"} loading={saving} onPress={handleSave} />
          <IconButton accessibilityLabel="Share media" onPress={handleShare}>
            <ExternalLink color="#25312C" size={20} />
          </IconButton>
        </View>
      </View>
    </View>
  );
}

export default function App() {
  const [inputUrl, setInputUrl] = useState("");
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resolved, setResolved] = useState(null);

  const canResolve = useMemo(() => inputUrl.trim().length > 0 && !loading, [inputUrl, loading]);

  async function handlePaste() {
    const value = await Clipboard.getStringAsync();
    setInputUrl(value);
  }

  async function handleResolve() {
    try {
      setLoading(true);
      setResolved(await resolveMedia(inputUrl, consent));
    } catch (error) {
      Alert.alert("Cannot resolve media", error.message);
    } finally {
      setLoading(false);
    }
  }

  function markSaved(id) {
    setResolved((current) => ({
      ...current,
      media: current.media.map((item) => (item.id === id ? { ...item, saved: true } : item))
    }));
  }

  function clearAll() {
    setInputUrl("");
    setResolved(null);
    setConsent(false);
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.screen}>
        <View style={styles.header}>
          <Text style={styles.title}>Insta Media Saver</Text>
          <Text style={styles.subtitle}>Save posts and reels you own or have permission to download.</Text>
        </View>

        <View style={styles.inputPanel}>
          <View style={styles.labelRow}>
            <Link color="#25312C" size={18} />
            <Text style={styles.label}>Post or reel URL</Text>
          </View>
          <View style={styles.inputRow}>
            <TextInput
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              onChangeText={setInputUrl}
              placeholder="https://www.instagram.com/reel/..."
              placeholderTextColor="#807970"
              style={styles.input}
              value={inputUrl}
            />
            <IconButton accessibilityLabel="Paste URL" onPress={handlePaste}>
              <ClipboardPaste color="#25312C" size={20} />
            </IconButton>
          </View>

          <View style={styles.consentRow}>
            <ShieldCheck color="#386C5F" size={21} />
            <Text style={styles.consentText}>I own this media or have permission to save it.</Text>
            <Switch
              onValueChange={setConsent}
              thumbColor={consent ? "#FFFFFF" : "#F5F0E8"}
              trackColor={{ false: "#CFC6B8", true: "#386C5F" }}
              value={consent}
            />
          </View>

          <View style={styles.actionRow}>
            <PrimaryButton disabled={!canResolve} icon={Download} label="Find media" loading={loading} onPress={handleResolve} />
            <IconButton accessibilityLabel="Clear" onPress={clearAll}>
              <Trash2 color="#25312C" size={20} />
            </IconButton>
          </View>
        </View>

        {resolved ? (
          <View style={styles.resultsPanel}>
            <View style={styles.resultsHeader}>
              <Text style={styles.resultsTitle}>{resolved.media.length} item{resolved.media.length === 1 ? "" : "s"} ready</Text>
              {resolved.ownerUsername ? <Text style={styles.owner}>@{resolved.ownerUsername}</Text> : null}
            </View>
            {resolved.caption ? <Text numberOfLines={2} style={styles.caption}>{resolved.caption}</Text> : null}
            <FlatList
              contentContainerStyle={styles.listContent}
              data={resolved.media}
              keyExtractor={(item) => item.id}
              renderItem={({ item, index }) => <MediaCard index={index} item={item} onSaved={markSaved} />}
              showsVerticalScrollIndicator={false}
            />
          </View>
        ) : (
          <View style={styles.emptyState}>
            <Download color="#386C5F" size={34} />
            <Text style={styles.emptyTitle}>Paste a permitted Instagram link</Text>
            <Text style={styles.emptyText}>The app will ask your resolver for downloadable media, then save images or videos to your device library.</Text>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#F7F4EF"
  },
  screen: {
    flex: 1,
    gap: 18,
    padding: 18
  },
  header: {
    gap: 8,
    paddingTop: 12
  },
  title: {
    color: "#25312C",
    fontSize: 32,
    fontWeight: "800",
    letterSpacing: 0
  },
  subtitle: {
    color: "#5F5A52",
    fontSize: 15,
    lineHeight: 21
  },
  inputPanel: {
    backgroundColor: "#FFFFFF",
    borderColor: "#E4DDD2",
    borderRadius: 8,
    borderWidth: 1,
    gap: 14,
    padding: 14
  },
  labelRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8
  },
  label: {
    color: "#25312C",
    fontSize: 15,
    fontWeight: "700"
  },
  inputRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10
  },
  input: {
    backgroundColor: "#F7F4EF",
    borderColor: "#D8CFC1",
    borderRadius: 8,
    borderWidth: 1,
    color: "#25312C",
    flex: 1,
    fontSize: 15,
    minHeight: 48,
    paddingHorizontal: 12
  },
  iconButton: {
    alignItems: "center",
    backgroundColor: "#F2EEE6",
    borderColor: "#D8CFC1",
    borderRadius: 8,
    borderWidth: 1,
    height: 48,
    justifyContent: "center",
    width: 48
  },
  consentRow: {
    alignItems: "center",
    backgroundColor: "#EEF6F2",
    borderRadius: 8,
    flexDirection: "row",
    gap: 10,
    minHeight: 50,
    paddingHorizontal: 12
  },
  consentText: {
    color: "#25312C",
    flex: 1,
    fontSize: 14,
    lineHeight: 19
  },
  actionRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10
  },
  primaryButton: {
    alignItems: "center",
    backgroundColor: "#25312C",
    borderRadius: 8,
    flex: 1,
    flexDirection: "row",
    gap: 9,
    height: 48,
    justifyContent: "center",
    paddingHorizontal: 14
  },
  disabledButton: {
    opacity: 0.55
  },
  pressed: {
    opacity: 0.78
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800"
  },
  emptyState: {
    alignItems: "center",
    borderColor: "#D8CFC1",
    borderRadius: 8,
    borderStyle: "dashed",
    borderWidth: 1,
    flex: 1,
    gap: 12,
    justifyContent: "center",
    padding: 26
  },
  emptyTitle: {
    color: "#25312C",
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center"
  },
  emptyText: {
    color: "#5F5A52",
    fontSize: 14,
    lineHeight: 20,
    maxWidth: 310,
    textAlign: "center"
  },
  resultsPanel: {
    flex: 1,
    gap: 10
  },
  resultsHeader: {
    alignItems: "baseline",
    flexDirection: "row",
    justifyContent: "space-between"
  },
  resultsTitle: {
    color: "#25312C",
    fontSize: 19,
    fontWeight: "800"
  },
  owner: {
    color: "#386C5F",
    fontSize: 14,
    fontWeight: "700"
  },
  caption: {
    color: "#5F5A52",
    fontSize: 14,
    lineHeight: 19
  },
  listContent: {
    gap: 12,
    paddingBottom: 28
  },
  mediaCard: {
    backgroundColor: "#FFFFFF",
    borderColor: "#E4DDD2",
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 10
  },
  thumbnail: {
    backgroundColor: "#E9E1D6",
    borderRadius: 8,
    height: 104,
    width: 82
  },
  thumbnailPlaceholder: {
    alignItems: "center",
    backgroundColor: "#E9E1D6",
    borderRadius: 8,
    height: 104,
    justifyContent: "center",
    width: 82
  },
  mediaBody: {
    flex: 1,
    gap: 8,
    justifyContent: "center"
  },
  mediaTitleRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8
  },
  mediaTitle: {
    color: "#25312C",
    flex: 1,
    fontSize: 15,
    fontWeight: "800"
  },
  mediaMeta: {
    color: "#807970",
    fontSize: 13,
    textTransform: "capitalize"
  },
  cardActions: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10
  }
});
