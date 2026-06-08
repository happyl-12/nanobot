import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowUpCircle, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { fetchSettings } from "@/lib/api";
import type { UpdateAvailableInfo } from "@/lib/nanobot-client";
import { useClient } from "@/providers/ClientProvider";

/**
 * Floating version badge in the top-right corner.
 *
 * - Shows current version as a subtle chip.
 * - Pulses with "Update available" when a newer release is detected
 *   via the ``update.available`` WebSocket event.
 */
export function UpdateBanner() {
  const { t } = useTranslation();
  const { client, token } = useClient();
  const [updateInfo, setUpdateInfo] = useState<UpdateAvailableInfo | null>(null);
  const [currentVersion, setCurrentVersion] = useState<string | null>(null);

  // Fetch version from settings once connected.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetchSettings(token)
      .then((data) => {
        if (cancelled) return;
        if (data?.version?.current) {
          setCurrentVersion(data.version.current);
          if (data.version.latest && data.version.latest !== data.version.current) {
            setUpdateInfo({
              currentVersion: data.version.current,
              latestVersion: data.version.latest,
              pypiUrl: "https://pypi.org/project/nanobot-ai/",
            });
          }
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [token]);

  // Subscribe to real-time update events.
  useEffect(() => {
    if (!client.onUpdateAvailable) return undefined;
    return client.onUpdateAvailable((info) => {
      if (info) {
        setUpdateInfo(info);
        setCurrentVersion(info.currentVersion);
      }
    });
  }, [client]);

  const hasUpdate =
    updateInfo && updateInfo.latestVersion !== updateInfo.currentVersion;

  if (!currentVersion) return null;

  return (
    <button
      type="button"
      onClick={() => {
        if (hasUpdate) {
          window.open(
            updateInfo.pypiUrl || "https://pypi.org/project/nanobot-ai/",
            "_blank",
            "noopener,noreferrer",
          );
        }
      }}
      className={cn(
        "host-no-drag pointer-events-auto flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors",
        hasUpdate
          ? "bg-amber-500/15 text-amber-600 hover:bg-amber-500/25 dark:text-amber-400 animate-pulse"
          : "bg-muted/50 text-muted-foreground hover:bg-muted/80",
      )}
      title={
        hasUpdate
          ? t("update.available", {
              defaultValue: `Update available: v${updateInfo.latestVersion}`,
              version: updateInfo.latestVersion,
            })
          : t("update.upToDate", { defaultValue: "Up to date" })
      }
    >
      {hasUpdate ? (
        <ArrowUpCircle className="h-3 w-3" />
      ) : (
        <Info className="h-3 w-3" />
      )}
      <span>v{currentVersion}</span>
      {hasUpdate ? (
        <span className="ml-0.5 hidden sm:inline">
          {t("update.badge", {
            defaultValue: `v${updateInfo.latestVersion} available`,
            version: updateInfo.latestVersion,
          })}
        </span>
      ) : null}
    </button>
  );
}
