"use client";

import { useState } from "react";

export default function AudioUpload({
  podcastId,
  labels,
}: {
  podcastId: string;
  labels: Record<string, string>;
}) {
  const [state, setState] = useState<{ busy: boolean; progress: number; message?: string; error?: boolean }>({
    busy: false,
    progress: 0,
  });

  function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const file = (e.currentTarget.elements.namedItem("file") as HTMLInputElement).files?.[0];
    if (!file) return;
    setState({ busy: true, progress: 0 });
    // XHR zamiast fetch: daje postęp wysyłania dużego pliku.
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", `/api/admin/audio/${encodeURIComponent(podcastId)}`);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) setState((s) => ({ ...s, progress: Math.round((ev.loaded / ev.total) * 100) }));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        setState({ busy: false, progress: 100, message: labels["admin.audio.done"] });
        window.location.reload();
        return;
      }
      let key = "admin.audio.errGeneric";
      try {
        key = (JSON.parse(xhr.responseText) as { error?: string }).error ?? key;
      } catch {}
      setState({ busy: false, progress: 0, message: labels[key] ?? labels["admin.audio.errGeneric"], error: true });
    };
    xhr.onerror = () =>
      setState({ busy: false, progress: 0, message: labels["admin.audio.errGeneric"], error: true });
    xhr.send(file);
  }

  return (
    <form onSubmit={upload} className="form">
      <label>
        {labels["admin.audio.file"]}
        <input name="file" type="file" accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,.mp3,.m4a,.aac" required />
      </label>
      <button type="submit" disabled={state.busy}>
        {state.busy ? `${labels["admin.audio.uploading"]} ${state.progress}%` : labels["admin.audio.upload"]}
      </button>
      {state.message && <p className={state.error ? "error" : "notice"}>{state.message}</p>}
    </form>
  );
}
