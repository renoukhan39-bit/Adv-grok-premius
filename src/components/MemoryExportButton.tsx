import { Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { t } from "@/lib/i18n";
import { downloadMemory, exportMemory } from "@/lib/memory-export";

export function MemoryExportButton({ botId, botName, mine = false }: { botId: string; botName: string; mine?: boolean }) {
  const request = useRef<AbortController | null>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => () => request.current?.abort(), []);

  const run = async () => {
    if (request.current) return;
    const operation = new AbortController();
    request.current = operation;
    setExporting(true);
    setError(false);
    try {
      const data = await exportMemory(botId, mine, operation.signal);
      if (!operation.signal.aborted) downloadMemory(botName, data);
    } catch {
      if (!operation.signal.aborted) setError(true);
    } finally {
      request.current = null;
      if (!operation.signal.aborted) setExporting(false);
    }
  };

  return (
    <div>
      <button type="button" className="ui-button ui-button-sm" disabled={exporting} onClick={() => void run()}>
        <Download size={14} aria-hidden />
        {t(exporting ? "settings.diagnostics.exporting" : "memory.export")}
      </button>
      {error && <p className="mt-1 text-[13px] text-danger" role="alert">{t("memory.exportFailed")}</p>}
    </div>
  );
}
