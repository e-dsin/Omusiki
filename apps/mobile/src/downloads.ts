import AsyncStorage from "@react-native-async-storage/async-storage";
import { File, Paths } from "expo-file-system";

const key = "omusiki_downloads";

export interface SavedDownload {
  titleId: string;
  name: string;
  uri: string;
  expiresAt: string | null;
}

function stillReadable(row: SavedDownload) {
  return !row.expiresAt || Date.parse(row.expiresAt) > Date.now();
}

function removeFile(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    return;
  }
}

export async function listDownloads() {
  const raw = await AsyncStorage.getItem(key);
  const rows = raw ? (JSON.parse(raw) as SavedDownload[]) : [];
  const expired = rows.filter((row) => !stillReadable(row));
  expired.forEach((row) => removeFile(row.uri));
  const fresh = rows.filter(stillReadable);
  if (fresh.length !== rows.length) await AsyncStorage.setItem(key, JSON.stringify(fresh));
  return fresh;
}

export async function clearDownloads() {
  const raw = await AsyncStorage.getItem(key);
  const rows = raw ? (JSON.parse(raw) as SavedDownload[]) : [];
  rows.forEach((row) => removeFile(row.uri));
  await AsyncStorage.removeItem(key);
}

export async function saveDownload(url: string, title: { id: string; name: string }, expiresAt: string | null) {
  const destination = new File(Paths.document, `${title.id}.media`);
  const file = await File.downloadFileAsync(url, destination);
  const next = (await listDownloads()).filter((row) => row.titleId !== title.id);
  next.unshift({ titleId: title.id, name: title.name, uri: file.uri, expiresAt });
  await AsyncStorage.setItem(key, JSON.stringify(next));
  return next;
}
