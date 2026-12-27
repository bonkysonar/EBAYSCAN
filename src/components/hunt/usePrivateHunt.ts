import { useEffect, useRef, useState } from "react";
import { readHunt, type Hunt } from "../../lib/arbitrage/hunt";

type LinkedFile = FileSystemFileHandle & {
  queryPermission(): Promise<PermissionState>;
  requestPermission(): Promise<PermissionState>;
};
type LocalFile = LinkedFile | File;
const picker = (
  window as Window & {
    showOpenFilePicker?: (options: object) => Promise<LinkedFile[]>;
  }
).showOpenFilePicker;
const workstation = import.meta.env.DEV && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

async function savedFile(next?: LocalFile | null): Promise<LocalFile | undefined> {
  if (!window.indexedDB) return;
  return new Promise((resolve, reject) => {
    const db = indexedDB.open("record-scanner-private-hunt", 1);
    db.onupgradeneeded = () => db.result.createObjectStore("files");
    db.onerror = () => reject(db.error);
    db.onsuccess = () => {
      const tx = db.result.transaction("files", next === undefined ? "readonly" : "readwrite");
      const store = tx.objectStore("files");
      const read = next === undefined ? store.get("hunt") : null;
      if (next === null) store.delete("hunt");
      else if (next) store.put(next, "hunt");
      tx.oncomplete = () => {
        db.result.close();
        resolve(read?.result);
      };
      tx.onabort = () => {
        db.result.close();
        reject(tx.error);
      };
    };
  });
}

async function readFile(file: LocalFile) {
  const blob = "getFile" in file ? await file.getFile() : file;
  if (blob.size > 8_000_000) throw new Error("This file is too large.");
  return readHunt(JSON.parse(await blob.text()));
}

export function usePrivateHunt() {
  const [data, setData] = useState<Hunt | null>(null);
  const [mode, setMode] = useState<"loading" | "local" | "linked" | "snapshot" | "none">("loading");
  const [message, setMessage] = useState("");
  const [source, setSource] = useState<LocalFile | null>();
  const revision = useRef(0);
  useEffect(() => {
    let disposed = false;
    if (source === undefined) {
      void savedFile()
        .catch(() => null)
        .then((file) => {
          if (!disposed) setSource(file ?? null);
        });
      return () => {
        disposed = true;
      };
    }
    const load = async () => {
      const version = ++revision.current;
      try {
        let next: Hunt | null = null;
        if (source) {
          if ("queryPermission" in source && (await source.queryPermission()) !== "granted")
            throw new Error("Allow read access to resume automatic refresh.");
          next = await readFile(source);
        } else if (workstation) {
          const response = await fetch("/api/arbitrage/hunt", {
            cache: "no-store",
            headers: { "X-Record-Scanner": "hunt" },
            signal: AbortSignal.timeout(8000),
          });
          if (response.ok) next = readHunt(await response.json());
        }
        if (disposed || version !== revision.current) return;
        setData(next);
        setMode(source ? ("getFile" in source ? "linked" : "snapshot") : next ? "local" : "none");
        setMessage("");
      } catch (error) {
        if (disposed || version !== revision.current) return;
        setMode("none");
        setData(null);
        if (source)
          setMessage(
            error instanceof Error && error.message.startsWith("Allow")
              ? error.message
              : "Couldn’t read the hunt file. Link the current hunt.json.",
          );
      }
    };
    const refresh = () => {
      if (document.visibilityState !== "hidden") void load();
    };
    void load();
    const timer = setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      disposed = true;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [source]);

  async function connect(file?: File) {
    try {
      const next =
        file ??
        (
          await picker!.call(window, {
            multiple: false,
            types: [{ description: "Hunt snapshot", accept: { "application/json": [".json"] } }],
          })
        )[0];
      await readFile(next);
      await savedFile(next);
      setSource(next);
    } catch (error) {
      if ((error as Error).name !== "AbortError")
        setMessage("Couldn’t link this file. Select a valid hunt.json.");
    }
  }
  async function disconnect() {
    try {
      await savedFile(null);
      setSource(null);
      setData(null);
      setMessage("");
    } catch {
      setMessage("Couldn’t remove the saved link in this browser.");
    }
  }
  async function allow() {
    try {
      if (source && "requestPermission" in source && (await source.requestPermission()) === "granted") {
        setData(await readFile(source));
        setMode("linked");
        setMessage("");
      }
    } catch {
      setMessage("Couldn’t reopen that file. Link the current hunt.json.");
    }
  }
  return {
    data,
    mode,
    message,
    connect,
    disconnect,
    canLink: !!picker,
    linked: !!source,
    allow: mode === "none" && source && "getFile" in source ? allow : undefined,
  };
}
