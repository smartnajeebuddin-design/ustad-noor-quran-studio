import React, { useEffect, useState } from "react";
import { Loader2, Lock, ShieldCheck, X } from "lucide-react";

interface AdminStatusResponse {
  authenticated: boolean;
  configured: boolean;
  claimed: boolean;
  handle: string;
}

interface AdminAuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string) => void;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  open,
  onClose,
  onAuthenticated,
}) => {
  const [handle, setHandle] = useState("@ustadnoor_admin");
  const [secret, setSecret] = useState("");
  const [status, setStatus] = useState<AdminStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSecret("");
    setLoadingStatus(true);
    fetch("/api/admin/status")
      .then((res) => res.json() as Promise<AdminStatusResponse>)
      .then((data) => setStatus(data))
      .catch(() => setError("Could not reach Admin authentication service."))
      .finally(() => setLoadingStatus(false));
  }, [open]);

  if (!open) return null;

  const isFirstRunSetup = Boolean(status && !status.configured && !status.claimed);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handle.trim() || !secret.trim() || submitting) return;

    setSubmitting(true);
    setError(null);
    try {
      const endpoint = isFirstRunSetup ? "/api/admin/setup" : "/api/admin/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          handle: handle.trim(),
          secret: secret.trim(),
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        throw new Error(data.error || "Admin verification failed.");
      }
      setSecret("");
      onAuthenticated(data.token);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not verify Admin Studio."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-auth-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#FAF8F4] text-[#141D1B] border border-[#141D1B]/15 shadow-xl overflow-hidden">
        <div className="px-6 py-4 bg-[#0F3D34] text-white flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#E7C678]" />
            <h2
              id="admin-auth-title"
              className="font-display text-lg font-semibold"
            >
              {isFirstRunSetup
                ? "Claim Admin Studio Access"
                : "Admin Studio Sign In"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin sign in"
            className="p-1.5 rounded-lg hover:bg-white/15 text-white/90 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 flex flex-col gap-4">
          {loadingStatus ? (
            <div className="flex items-center gap-2 text-xs text-[#5A6764] py-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Checking Admin Studio status...</span>
            </div>
          ) : (
            <p className="text-xs text-[#4A5754] leading-relaxed">
              {isFirstRunSetup
                ? "No ADMIN_STUDIO_SECRET is configured in environment secrets yet. Create a secret passcode (6+ characters) for @ustadnoor_admin to lock Broadcast Studio."
                : "Broadcast & MP4 Video Studio is restricted to the authorized owner handle (@ustadnoor_admin)."}
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="admin-handle-input"
              className="text-xs font-medium text-[#141D1B]"
            >
              Admin Handle
            </label>
            <input
              id="admin-handle-input"
              type="text"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="@ustadnoor_admin"
              autoComplete="username"
              className="rounded-xl bg-white border border-[#141D1B]/15 px-3.5 py-2.5 text-sm text-[#141D1B] focus:outline-none focus:border-[#0F3D34]"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="admin-secret-input"
              className="text-xs font-medium text-[#141D1B]"
            >
              {isFirstRunSetup ? "Create Owner Passcode" : "Admin Secret Passcode"}
            </label>
            <input
              id="admin-secret-input"
              type="password"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="Enter secret passcode"
              autoComplete={isFirstRunSetup ? "new-password" : "current-password"}
              className="rounded-xl bg-white border border-[#141D1B]/15 px-3.5 py-2.5 text-sm text-[#141D1B] focus:outline-none focus:border-[#0F3D34]"
            />
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-[#5A6764] hover:text-[#141D1B] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || loadingStatus || !secret.trim()}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0F3D34] hover:bg-[#0B2E27] disabled:opacity-45 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-[#E7C678]" />
              )}
              <span>
                {isFirstRunSetup ? "Set Passcode & Enter" : "Unlock Admin Studio"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
